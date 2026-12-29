import type { AppObjectName } from '@objectstack/spec/data';
import type { Side } from '../../objects/money.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { decimalsOf } from '../currencies.js';
import { dayText } from '../days.js';
import { taxOf } from '../money/amounts.js';
import { allOf, byId, compare, inChunks, rowsById } from '../records.js';
import type { AccountsOf } from './account-names.js';
import { SIDES, documentsOf, ofCompany, type Export, type Named } from './collecting.js';
import { accountsOfLines, accountsOfPayments } from './exported-accounts.js';
import { LONGEST, type ExportSheet } from './sheet-names.js';

/**
 * What the spreadsheets of an export say: rules 91 and 92 of docs/stages/03/design.md. Each is read in pieces, from a position on, because an export may hold thousands of documents. Everything that is read was posted and
 * does not change, except names: of customers and suppliers, of accounts, rates and terms. They are as they are when the file is written, but for the account of what takes back something exported (exported-accounts.ts).
 *
 * A credit has its amounts above zero, as on the paper, and says that it is a credit. A reversal has everything with a minus. A match is above zero, and a write-off has the sign of its open item: a minus on a credit, on a
 * deposit and on what was paid too much. The Undo of either has the opposite sign.
 */
type Values = Record<string, unknown>;
export interface Piece {
  rows: Values[];
  /** Where the next piece begins, or null when this was the last one. */
  next: number | null;
}
export interface Sheet {
  columns: string[];
  read(position: number): Promise<Piece>;
}
/** So many documents at a time, and of bills no more than have so many lines together: a body has 32 MB. */
const [SIZE, MOST_LINES] = [100, 5000];
const minus = (amount: unknown) => (amount == null ? null : 0 - Number(amount));
const day = (date: unknown) => (date ? dayText(date) : null);
const link = (side: Side) => SIDES[side].entry.slice('erp_'.length) as 'receivable_entry' | 'payable_entry';
const field = (object: string) => object.slice('erp_'.length);
const partyOf = (side: Side) => SIDES[side].party;

const PARTY = ['party_code', 'party_name'];
const BILL = ['document', 'kind', 'reverses', 'reference', 'date', 'due_date', 'terms', ...PARTY, 'currency', 'amount', 'tax', 'total', 'exchange_rate', 'company_amount'];
const LINE = ['document', 'line_number', 'kind', 'date', ...PARTY, 'credited_document', 'credited_is', 'item', 'category', 'description', 'quantity', 'unit', 'price', 'discount', 'account', 'currency', 'amount', 'tax_rate', 'tax_code'];
const TAX = ['document', 'kind', 'date', ...PARTY, 'tax_rate', 'tax_code', 'percentage', 'currency', 'amount', 'tax'];
const PAYMENT = ['document', 'kind', 'reverses', 'date', ...PARTY, 'money_account', 'account', 'method', 'reference', 'currency', 'amount', 'account_currency', 'account_amount', 'settled', 'settled_opening'];
const MATCH = ['date', 'kind', 'undo', 'side', ...PARTY, 'document', 'document_is', 'document_before', 'other_document', 'other_is', 'other_before', 'currency', 'amount', 'reason'];
const PARTIES = [...PARTY, 'tax_number', 'contact_person', 'phone', 'email', 'address', 'currency', 'terms'];

const LINE_FIELDS = ['line_number', 'credited_line', 'item', 'category', 'description', 'quantity', 'unit', 'price', 'discount', 'amount', 'tax_rate', 'tax'];

/** Every row whose `field` names one of these records. */
const naming = async (ctx: Ctx, object: string, field: string, ids: Iterable<string>, fields?: string[], where: Values = {}) => {
  const found: Row[] = [];
  for (const some of inChunks([...new Set(ids)], 100)) found.push(...((await allOf(ctx, object as AppObjectName, { [field]: { $in: some }, ...where } as never, fields as never)) as Row[]));
  return found;
};
/** The documents of an export from a position on, in the order of their numbers. */
const documentsFrom = async (ctx: Ctx, made: Export, object: string, number: string, where: Values, position: number, size = SIZE) => {
  const rows = (await rowsOf(ctx, object).find({ where: { accounting_export: made.id, ...where }, orderBy: [{ field: number, order: 'asc' }], limit: size, offset: position })) as Row[];
  return { rows, next: rows.length < size ? null : position + size };
};
const parties = async (ctx: Ctx, side: Side, ids: (string | null | undefined)[]) => {
  const found = await rowsById(ctx, `erp_${partyOf(side)}`, ids, ['code', 'name']);
  return (id: string) => ({ party_code: found.get(id)?.code ?? null, party_name: found.get(id)?.name ?? null });
};
const named = async (ctx: Ctx, object: string, ids: (string | null | undefined)[], name: string) => {
  const found = await rowsById(ctx, object, ids, [name]);
  return (id: string | null | undefined): string | null => (id && found.get(id)?.[name]) || null;
};
/** As many of them as a cell of a spreadsheet holds, and dots where some are left out: the sheet of matches has all. */
const inOneCell = (texts: string[]) => {
  let length = 0;
  const those = texts.filter((text) => (length += text.length + 2) < 32000);
  return [...those, ...(those.length < texts.length ? ['…'] : [])].join('; ') || null;
};
/** So much of a text as its column holds, with dots where something is left out, and no half of a character that takes two places. */
const cut = (text: string | null | undefined, most: number) => (text && text.length > most ? `${text.slice(0, most - 1).replace(/[\uD800-\uDBFF]$/, '')}…` : text || null);
/** The opposite amount on the reversal of a payment, whose own amount is that of the payment (rule 68). */
const signed = (document: Row, amount: unknown) => (amount == null ? null : document.reverses ? minus(amount) : Number(amount));

export const sheetsOf = (ctx: Ctx, made: Export, accounts: AccountsOf): Record<Exclude<ExportSheet, 'quickbooks_invoices' | 'cost_journal'>, Sheet> => {
  /** Lines and tax of these bills, and how much of the tax of each line is a cost: rule 91 puts that on the account of a supplier's line. */
  const partsOf = async (side: Side, bills: Row[]) => {
    const { bill } = SIDES[side];
    const ids = bills.map(({ id }) => id);
    const lines = ((await naming(ctx, `${bill}_line`, field(bill), ids, [field(bill), ...LINE_FIELDS])) as Row[]).sort((a, b) => Number(a.line_number) - Number(b.line_number));
    const taxes = ((await naming(ctx, `${bill}_tax`, field(bill), ids)) as Row[]).sort((a, b) => compare(a.id, b.id));
    const rates = await byId(ctx, 'erp_tax_rate', [...lines, ...taxes].map(({ tax_rate }) => tax_rate), ['name', 'accounting_code', 'counts_as_cost']);
    const isCost = (rate: string | null | undefined) => side === 'purchase' && Boolean(rates.get(rate!)?.counts_as_cost);
    const of = new Map(bills.map((document) => {
      const own = { lines: lines.filter((line) => line[field(bill)] === document.id), taxes: taxes.filter((tax) => tax[field(bill)] === document.id) };
      const costs = new Map<string, number>();
      if (own.taxes.some(({ tax_rate }) => isCost(tax_rate))) {
        // As the tax was shared when the original was posted, also on its reversal: the other sign would round otherwise.
        const sign = document.reverses ? -1 : 1;
        const taxed = own.lines.map(({ amount, tax_rate }) => ({ amount: sign * Number(amount), tax_rate: isCost(tax_rate) ? tax_rate : null }));
        const percentages = new Map(own.taxes.map(({ tax_rate, percentage }) => [tax_rate as string, Number(percentage)]));
        const typed = new Map(own.taxes.filter(({ tax_rate }) => isCost(tax_rate)).map(({ tax_rate, tax }) => [tax_rate as string, sign * Number(tax)]));
        const shares = taxOf(taxed, percentages, document.currency, typed).ofLines;
        // A line of a credit has the tax of the line that it credits (rule 57), unless somebody typed over the tax of its rate.
        const typedOver = new Set(own.taxes.filter(({ tax_typed }) => tax_typed).map(({ tax_rate }) => tax_rate));
        const credited = document.kind === 'credit' && own.lines.some((line) => line.credited_line);
        const others = credited ? taxOf(taxed.map((line, i) => (own.lines[i].credited_line ? { ...line, amount: 0 } : line)), percentages, document.currency).ofLines : shares;
        own.lines.forEach((line, i) => {
          if (!isCost(line.tax_rate)) return;
          costs.set(line.id, sign * (typedOver.has(line.tax_rate) || !credited ? shares[i] : line.credited_line ? sign * Number(line.tax ?? 0) : others[i]));
        });
      }
      return [document.id, { ...own, costs }] as const;
    }));
    return { of, rates, isCost };
  };
  const plus = (one: unknown, other: number, currency: string) => Number((Number(one) + other).toFixed(decimalsOf(currency)));

  const bills = async (side: Side, documents: Row[]): Promise<Values[]> => {
    const { bill } = SIDES[side];
    const partner = await parties(ctx, side, documents.map((one) => one[partyOf(side)]));
    const reversed = await named(ctx, bill, documents.map(({ reverses }) => reverses), 'bill_number');
    const terms = await named(ctx, 'erp_payment_terms', documents.map(({ payment_terms }) => payment_terms), 'name');
    const { of, isCost } = side === 'purchase' ? await partsOf(side, documents) : { of: null, isCost: () => false };
    return documents.map((one) => {
      const cost = (of?.get(one.id)?.taxes ?? []).filter(({ tax_rate }) => isCost(tax_rate)).reduce((sum, { tax }) => sum + Number(tax), 0);
      return {
        document: one.bill_number, kind: one.kind, reverses: reversed(one.reverses), reference: one.reference ?? one.supplier_bill_number ?? null, date: day(one.bill_date), due_date: day(one.due_date),
        terms: terms(one.payment_terms), ...partner(one[partyOf(side)]), currency: one.currency, amount: plus(one.net, cost, one.currency), tax: plus(one.tax, -cost, one.currency), total: Number(one.total),
        exchange_rate: one.exchange_rate, company_amount: one.company_amount,
      };
    });
  };
  const lines = async (side: Side, documents: Row[]): Promise<Values[]> => {
    const { bill } = SIDES[side];
    const partner = await parties(ctx, side, documents.map((one) => one[partyOf(side)]));
    const { of, rates, isCost } = await partsOf(side, documents);
    const all = [...of.values()].flatMap((parts) => parts.lines);
    const { items, categories } = await accounts(side, all);
    const booked = await accountsOfLines(ctx, made, accounts, side, all);
    const credited = await rowsById(ctx, `${bill}_line`, all.map(({ credited_line }) => credited_line), [field(bill)]);
    const creditedBills = await rowsById(ctx, bill, [...credited.values()].map((line) => line[field(bill)]), ['bill_number', 'kind']);
    return documents.flatMap((one) => of.get(one.id)!.lines.map((line) => {
      const corrects = creditedBills.get(credited.get(line.credited_line)?.[field(bill)]);
      const rate = isCost(line.tax_rate) ? undefined : rates.get(line.tax_rate);
      return {
        document: one.bill_number, line_number: line.line_number, kind: one.kind, date: day(one.bill_date), ...partner(one[partyOf(side)]), credited_document: corrects?.bill_number ?? null, credited_is: corrects?.kind ?? null,
        item: items.get(line.item)?.code ?? null, category: categories.get(line.category)?.name ?? null, description: line.description ?? null, quantity: signed(one, line.quantity), unit: line.unit ?? null,
        price: line.price ?? null, discount: line.discount || null, account: booked.get(line.id) ?? null, currency: one.currency, amount: plus(line.amount, of.get(one.id)!.costs.get(line.id) ?? 0, one.currency),
        tax_rate: rate?.name ?? null, tax_code: rate?.accounting_code ?? null,
      };
    }));
  };
  const taxes = async (side: Side, documents: Row[]): Promise<Values[]> => {
    const partner = await parties(ctx, side, documents.map((one) => one[partyOf(side)]));
    const { of, rates, isCost } = await partsOf(side, documents);
    return documents.flatMap((one) => of.get(one.id)!.taxes.filter(({ tax_rate }) => !isCost(tax_rate)).map((row) => ({
      document: one.bill_number, kind: one.kind, date: day(one.bill_date), ...partner(one[partyOf(side)]), tax_rate: rates.get(row.tax_rate)?.name ?? null, tax_code: rates.get(row.tax_rate)?.accounting_code ?? null,
      percentage: row.percentage, currency: one.currency, amount: row.taxed_amount, tax: row.tax,
    })));
  };

  /** The entries of the matches and write-offs that are in this export, of those given. */
  const inThis = async (side: Side, entries: Row[]) => {
    const exported = await naming(ctx, 'erp_export_match', link(side), entries.map(({ id }) => id), [link(side), 'accounting_export']);
    const ids = new Set(exported.filter(({ accounting_export }) => accounting_export === made.id).map((row) => row[link(side)]));
    return entries.filter(({ id }) => ids.has(id));
  };
  /** For matched entries: the other one of each. Another organization has the same numbers. */
  const otherSides = async (side: Side, entries: Row[]) => {
    const all = await naming(ctx, SIDES[side].entry, 'match_number', entries.map(({ match_number }) => match_number).filter(Boolean), undefined, ofCompany(made));
    return (entry: Row) => all.find((one) => one.match_number === entry.match_number && one.id !== entry.id && Boolean(one.reverses) === Boolean(entry.reverses));
  };
  const NUMBERS = ['kind', 'reference', 'supplier_bill_number'];
  /** The number that an opening item had before (rule 60). */
  const before = (one: Named | undefined): string | null => (one?.document.kind === 'opening' ? one.document.supplier_bill_number ?? one.document.reference ?? null : null);

  const payments = async (side: Side, documents: Row[]): Promise<Values[]> => {
    const { payment, item, entry } = SIDES[side];
    const partner = await parties(ctx, side, documents.map((one) => one[partyOf(side)]));
    const reversed = await named(ctx, payment, documents.map(({ reverses }) => reverses), 'payment_number');
    const moneyAccounts = await byId(ctx, 'erp_money_account', documents.map(({ money_account }) => money_account), ['name', 'account']);
    const items = new Map((await naming(ctx, `erp_${item}`, 'source_record', documents.map(({ id }) => id), ['source_object', 'source_record'])).filter(({ source_object }) => source_object === payment).map((one) => [one.id, one]));
    const settled = await inThis(side, ((await naming(ctx, entry, item, items.keys())) as Row[]).filter(({ kind }) => kind === 'matched'));
    const otherOf = await otherSides(side, settled);
    const others = await documentsOf(ctx, side, settled.map((one) => otherOf(one)![item]), NUMBERS);
    const texts = new Map<string, { settled: string[]; settled_opening: string[] }>(documents.map(({ id }) => [id, { settled: [], settled_opening: [] }]));
    for (const one of settled.sort((a, b) => compare(dayText(a.entry_date), dayText(b.entry_date)) || compare(a.match_number, b.match_number))) {
      const other = others.get(otherOf(one)![item])!;
      const earlier = before(other);
      const amount = (one.reverses ? -1 : 1) * Math.abs(Number(one.amount));
      const text = `${other.item.source_document_number}${earlier ? ` (${earlier})` : ''} ${amount.toFixed(decimalsOf(one.currency))}`;
      texts.get(items.get(one[item])!.source_record)![other.document.kind === 'opening' ? 'settled_opening' : 'settled'].push(text);
    }
    const accountOf = await accountsOfPayments(ctx, side, documents, (one) => moneyAccounts.get(one.money_account)?.account ?? null);
    return documents.map((one) => {
      const money = moneyAccounts.get(one.money_account);
      // As it was when the payment was posted: the account may have another currency since.
      const isOther = one.account_currency && one.account_currency !== one.currency;
      return {
        document: one.payment_number, kind: one.kind, reverses: reversed(one.reverses), date: day(one.payment_date), ...partner(one[partyOf(side)]), money_account: money?.name ?? null, account: accountOf(one), method: one.method,
        reference: one.reference ?? null, currency: one.currency, amount: signed(one, one.amount), account_currency: isOther ? one.account_currency : null, account_amount: isOther ? signed(one, one.account_amount) : null,
        ...Object.fromEntries(Object.entries(texts.get(one.id)!).map(([column, those]) => [column, inOneCell(those)])),
      };
    });
  };

  /** A match stands in one row, that of the item above zero. The entry of a write-off takes off what is open, so it has the other sign than its open item. */
  const matches = async (side: Side, position: number): Promise<Piece> => {
    const { item, entry } = SIDES[side];
    const [page, party] = [100, partyOf(side)];
    const found = await ctx.api.object('erp_export_match').find({
      where: { accounting_export: made.id, [link(side)]: { $ne: null } }, orderBy: [{ field: 'match_number', order: 'asc' }, { field: 'id', order: 'asc' }], limit: page, offset: position,
    });
    const entries = [...(await rowsById(ctx, entry, found.map((row) => row[link(side)]))).values()];
    const otherOf = await otherSides(side, entries);
    const documents = await documentsOf(ctx, side, entries.flatMap((one) => [one[item], otherOf(one)?.[item]]), NUMBERS);
    const partner = await parties(ctx, side, [...documents.values()].map((one) => one.item[party]));
    const rows = entries.filter((one) => one.kind === 'written_off' || Number(documents.get(one[item])!.item.amount) > 0).map((one) => {
      const own = documents.get(one[item])!;
      const other = one.kind === 'matched' ? documents.get(otherOf(one)![item])! : undefined;
      return {
        date: day(one.entry_date), kind: one.kind === 'matched' ? 'match' : 'write_off', undo: Boolean(one.reverses), side: party, ...partner(own.item[party]),
        document: own.item.source_document_number, document_is: own.item.kind, document_before: before(own), other_document: other?.item.source_document_number ?? null, other_is: other?.item.kind ?? null,
        other_before: before(other), currency: one.currency, amount: one.kind === 'written_off' ? minus(one.amount) : (one.reverses ? -1 : 1) * Math.abs(Number(one.amount)), reason: one.reason ?? null,
      };
    });
    return { rows, next: found.length < page ? null : position + page };
  };

  const partners = (side: Side): Sheet => ({
    columns: PARTIES,
    async read() {
      const party = partyOf(side);
      const ids = new Set<string>();
      for (const object of [SIDES[side].bill, SIDES[side].payment])
        for (const row of await rowsOf(ctx, object).aggregate({ where: { accounting_export: made.id }, groupBy: [party], aggregations: [{ function: 'count', alias: 'documents' }] })) ids.add(row[party]);
      const found = [...(await rowsById(ctx, `erp_${party}`, [...ids], ['code', 'name', 'tax_number', 'contact_person', 'phone', 'email', 'billing_address', 'currency', 'payment_terms'])).values()];
      const terms = await named(ctx, 'erp_payment_terms', found.map(({ payment_terms }) => payment_terms), 'name');
      const rows = found.sort((a, b) => compare(a.code, b.code)).map(({ code, name, tax_number, contact_person, phone, email, billing_address, currency, payment_terms }) => ({
        party_code: code, party_name: name, tax_number, contact_person,
        phone: cut(phone, LONGEST.phone), email: cut(email, LONGEST.email), address: cut(addressLines(billing_address).join('\n'), LONGEST.address), currency, terms: terms(payment_terms),
      }));
      return { rows, next: null };
    },
  });
  const ofBills = (side: Side, columns: string[], write: (side: Side, documents: Row[]) => Promise<Values[]>): Sheet => ({
    columns,
    async read(position) {
      const { rows, next } = await documentsFrom(ctx, made, SIDES[side].bill, 'bill_number', {}, position);
      let lines = 0;
      const more = rows.findIndex((one, i) => (lines += Number(one.last_line_number ?? 0)) > MOST_LINES && i > 0);
      return more < 0 ? { rows: await write(side, rows), next } : { rows: await write(side, rows.slice(0, more)), next: position + more };
    },
  });
  const ofPayments = (side: Side): Sheet => ({
    columns: PAYMENT,
    async read(position) {
      const { rows, next } = await documentsFrom(ctx, made, SIDES[side].payment, 'payment_number', {}, position);
      return { rows: await payments(side, rows), next };
    },
  });
  /** One after the other: the position says in which of them it is. ⛔ None of them is itself made of several. */
  const inTurn = (columns: string[], parts: ((position: number) => Promise<Piece>)[]): Sheet => ({
    columns,
    async read(position) {
      const at = Math.floor(position / 1e9);
      const { rows, next } = await parts[at](position % 1e9);
      return { rows, next: next !== null ? at * 1e9 + next : at + 1 < parts.length ? (at + 1) * 1e9 : null };
    },
  });
  const allMatches = (['sales', 'purchase'] as const).map((side) => (position: number) => matches(side, position));
  const sheets = {
    customers: partners('sales'),
    suppliers: partners('purchase'),
    sales_bills: ofBills('sales', BILL, bills),
    sales_bill_lines: ofBills('sales', LINE, lines),
    sales_bill_taxes: ofBills('sales', TAX, taxes),
    purchase_bills: ofBills('purchase', BILL, bills),
    purchase_bill_lines: ofBills('purchase', LINE, lines),
    purchase_bill_taxes: ofBills('purchase', TAX, taxes),
    customer_payments: ofPayments('sales'),
    supplier_payments: ofPayments('purchase'),
    matches: inTurn(MATCH, allMatches),
  };
  const withSide = (side: Side, read: Sheet['read']): Sheet['read'] => async (position: number) => {
    const { rows, next } = await read(position);
    // The amount of a bill is its total here.
    return { rows: rows.map((row) => ({ side: partyOf(side), ...row, amount: row.total ?? row.amount })), next };
  };
  /** Those bills to customers, credits and reversals that no file has. */
  const notImported: Sheet['read'] = async (position) => {
    const { rows, next } = await documentsFrom(ctx, made, 'erp_sales_bill', 'bill_number', {}, position);
    const below = await belowZero(ctx, rows);
    return { rows: await bills('sales', rows.filter((one) => !isImported(one, below))), next };
  };
  return {
    ...sheets,
    // Rule 92: what the import of QuickBooks Online does not take, and there is no file for.
    quickbooks_by_hand: inTurn([...new Set(['document', 'kind', 'reverses', 'reference', ...MATCH])], [
      withSide('sales', notImported), withSide('sales', sheets.customer_payments.read), withSide('purchase', sheets.purchase_bills.read), withSide('purchase', sheets.supplier_payments.read), ...allMatches,
    ]),
  };
};

/** The bills to customers of these that have a line below zero. */
const belowZero = async (ctx: Ctx, bills: Row[]) =>
  new Set((await naming(ctx, 'erp_sales_bill_line', 'sales_bill', bills.map(({ id }) => id), ['sales_bill'], { $or: [{ amount: { $lt: 0 } }, { quantity: { $lt: 0 } }] })).map((line) => line.sales_bill as string));
/** Rule 92: QuickBooks Online imports bills to customers, and no credit, no reversal, and no bill with a line below zero. */
const isImported = (bill: Row, below: Set<string>) => bill.kind === 'bill' && !bill.reverses && !below.has(bill.id);

const addressLines = (address: Record<string, string> | string | null | undefined): string[] => {
  const { street, city, state, postalCode, country, countryCode, formatted } = (typeof address === 'string' ? JSON.parse(address) : address ?? {}) as Record<string, string | undefined>;
  const town = [city, [state, postalCode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const lines = [street, town, country || countryCode].filter((line): line is string => Boolean(line));
  return lines.length || !formatted ? lines : [formatted];
};

/** Rule 92: at most 100 bills and fewer than 1,000 rows in a file. Answers the rows of the next file. */
export const invoicesFrom = async (ctx: Ctx, made: Export, position: number): Promise<Piece> => {
  const [MOST_BILLS, MOST_ROWS] = [100, 999];
  const { rows: found, next } = await documentsFrom(ctx, made, 'erp_sales_bill', 'bill_number', { kind: 'bill', reverses: null }, position, MOST_BILLS);
  const below = await belowZero(ctx, found);
  const counts = new Map(
    (await ctx.api.object('erp_sales_bill_line').aggregate({ where: { sales_bill: { $in: found.map(({ id }) => id) } }, groupBy: ['sales_bill'], aggregations: [{ function: 'count', alias: 'lines' }] }))
      .map(({ sales_bill, lines }) => [sales_bill as string, Number(lines)]),
  );
  let lines = 0;
  const more = found.findIndex((bill) => (lines += below.has(bill.id) ? 0 : counts.get(bill.id) ?? 0) > MOST_ROWS);
  const bills = (more < 0 ? found : found.slice(0, more)).filter((bill) => isImported(bill, below));
  const all = (await naming(ctx, 'erp_sales_bill_line', 'sales_bill', bills.map(({ id }) => id), ['sales_bill', ...LINE_FIELDS])).sort((a, b) => Number(a.line_number) - Number(b.line_number));
  const customers = await named(ctx, 'erp_customer', bills.map(({ customer }) => customer), 'name');
  const terms = await named(ctx, 'erp_payment_terms', bills.map(({ payment_terms }) => payment_terms), 'name');
  const items = await byId(ctx, 'erp_item', all.map(({ item }) => item), ['code', 'name']);
  const categories = await named(ctx, 'erp_bill_category', all.map(({ category }) => category), 'name');
  const codes = await named(ctx, 'erp_tax_rate', all.map(({ tax_rate }) => tax_rate), 'accounting_code');
  const rows = bills.flatMap((bill) => all.filter((line) => line.sales_bill === bill.id).map((line) => ({
    invoice_no: bill.bill_number, customer: customers(bill.customer), invoice_date: day(bill.bill_date), due_date: day(bill.due_date ?? bill.bill_date), terms: terms(bill.payment_terms), memo: bill.reference ?? null,
    item: items.get(line.item)?.code ?? categories(line.category), item_description: line.description || items.get(line.item)?.name || null, item_quantity: line.quantity,
    // What one costs after the discount.
    item_rate: line.price == null ? null : Number(((Number(line.price) * (100 - Number(line.discount ?? 0))) / 100).toFixed(5)), item_amount: line.amount, item_tax_code: codes(line.tax_rate), currency: bill.currency,
  })));
  return { rows, next: more < 0 ? next : position + more };
};
