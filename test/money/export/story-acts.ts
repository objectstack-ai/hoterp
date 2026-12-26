import { expect } from 'vitest';
import { MakeAccountingExport, TakeExportBack } from '../../../src/actions/accounting-export.action';
import { costs } from '../../costs/story-acts';
import type { Role } from '../../fixtures/stock-company';
import { refusedWith, type Acts, type Costs, type Stage, type Trade } from '../../movements/storyteller';
import type { Model } from '../../oracle/model';
import type { CostWho } from '../../oracle/cost-story';
import type { MoneyWho } from '../../oracle/money-story';
import { NOT_THEIRS } from '../../orders/storyteller';
import { documentsTold } from '../storyteller';
import { ACCOUNTS, exportsGone, journalsIn } from './journal-acts';
import { exporting } from './acts';

const EXPORT_RECORDS = ['erp_export_row', 'erp_export_invoice_row', 'erp_export_file', 'erp_export_match', 'erp_accounting_export'];
const roleOf = (by: MoneyWho): Role => (by === 'accounts manager' ? 'accountsManager' : by);
const officeOf = ({ room }: Stage) => ({
  ...exporting({ call: room.call, rows: room.rows, press: (object, action, id, by, params = {}) => room.call(by, 'POST', `/actions/${object}/${action}/${id}`, { params }) }), rows: room.rows,
});

/** The exports of the story that is told now, by the names it gives them. */
const exports = new Map<string, string>();
/** What was compared last, because most steps change no export. */
let compared = '';

export const exportActs: Acts = {
  async 'make export'({ as, through, by }, stage) {
    const answer = await officeOf(stage).make(through, roleOf(by));
    if (answer.ok) {
      expect(answer.data.status).toBe('made');
      exports.set(as, answer.data.id);
    }
    return refusedWith(answer, [...Object.keys(MakeAccountingExport.refusals!), ...NOT_THEIRS]);
  },
  async 'take back money export'({ export: name, by }, stage) {
    return refusedWith(await officeOf(stage).takeBack(exports.get(name)!, roleOf(by)), [...Object.keys(TakeExportBack.refusals!), ...NOT_THEIRS]);
  },
};

const number = (value: unknown) => Number(value ?? 0) + 0;
const day = (value: unknown) => (value == null ? null : String(value).slice(0, 10));
const sorted = <Row>(rows: Row[]) => [...rows].sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));

/** The spreadsheets of an export, and what it has for QuickBooks Online, are those of the second calculation. */
const sameExport = async (name: string, stage: Stage, model: Model) => {
  const { rows, sheet, column, filesOf } = officeOf(stage);
  const { money } = model;
  const id = exports.get(name)!;
  const there = money.exported(name);
  const nameOf = new Map([...documentsTold()].map(([known, record]) => [record, known]));
  /** By the number a document has in the app. A story also writes its own names over the numbers of open items. */
  const byNumber = new Map([...nameOf.values()].map((known) => [known, known]));
  for (const [object, field] of [['erp_sales_bill', 'bill_number'], ['erp_purchase_bill', 'bill_number'], ['erp_customer_payment', 'payment_number'], ['erp_supplier_payment', 'payment_number']])
    for (const row of await rows(object)) if (nameOf.has(row.id)) byNumber.set(row[field], nameOf.get(row.id)!);
  const told = (document: unknown) => (document == null ? null : byNumber.get(document as string));
  const documentOf = (item: string) => item.split('/')[0];
  const isBill = new Set(money.bills());
  const kindOf = (document: string) => (isBill.has(document) ? money.showBill(document).kind : 'payment');
  // In the files a credit has its amounts above zero.
  const sign = (kind: string, amount: unknown) => number(kind === 'credit' ? -Number(amount) : amount);

  expect((await column(id, 'customers', 'party_code')).sort()).toEqual([...there.customers].sort());
  expect((await column(id, 'suppliers', 'party_code')).sort()).toEqual([...there.suppliers].sort());

  const bills = [...(await sheet(id, 'sales_bills')), ...(await sheet(id, 'purchase_bills'))];
  expect(sorted(bills.map((row) => ({
    id: told(row.document), kind: row.kind, partner: row.party_code, date: day(row.date), due: day(row.due_date), currency: row.currency, total: sign(row.kind, row.total), company: sign(row.kind, row.company_amount), reverses: told(row.reverses),
  })))).toEqual(sorted(there.bills.map((bill) => ({
    id: bill.id, kind: bill.kind, partner: bill.partner, date: bill.date, due: bill.due, currency: bill.currency, total: number(bill.total), company: number(bill.company), reverses: bill.reverses,
  }))));
  for (const row of bills) expect(number(row.amount) + number(row.tax), JSON.stringify(row)).toBeCloseTo(number(row.total), 5);

  const lines = [...(await sheet(id, 'sales_bill_lines')), ...(await sheet(id, 'purchase_bill_lines'))];
  expect(sorted(lines.map((row) => ({
    bill: told(row.document), line: number(row.line_number), account: row.account ?? null, amount: sign(row.kind, row.amount), credits: row.credited_is === 'settled_outside' ? 'settled outside' : told(row.credited_document),
  })))).toEqual(sorted(there.lines.map((line) => ({
    bill: line.bill, line: line.line, account: line.account, amount: number(line.amount), credits: typeof line.credits === 'object' ? (line.credits?.bill ?? null) : line.credits,
  }))));

  const taxes = [...(await sheet(id, 'sales_bill_taxes')), ...(await sheet(id, 'purchase_bill_taxes'))];
  expect(sorted(taxes.map((row) => ({ bill: told(row.document), rate: row.tax_rate, taxed: sign(row.kind, row.amount), tax: sign(row.kind, row.tax) }))))
    .toEqual(sorted(there.taxes.map(({ bill, rate, taxed, tax }) => ({ bill, rate, taxed: number(taxed), tax: number(tax) }))));

  const payments = [...(await sheet(id, 'customer_payments')), ...(await sheet(id, 'supplier_payments'))];
  const settledIn = (text: string | undefined) => sorted((text ?? '').split('; ').filter(Boolean).map((one) => {
    const [document] = one.split(' ');
    return { document: told(document), amount: Number(one.split(' ').at(-1)) };
  }));
  expect(sorted(payments.map((row) => ({
    id: told(row.document), kind: String(row.kind).replace('_', ' '), partner: row.party_code, date: day(row.date), account: row.money_account, currency: row.currency, amount: number(row.amount),
    inAccount: row.account_amount == null ? null : number(row.account_amount), reverses: told(row.reverses), settled: settledIn(row.settled as string),
  })))).toEqual(sorted(there.payments.map((one) => ({
    id: one.id, kind: one.kind, partner: one.partner, date: one.date, account: one.account, currency: one.currency, amount: number(one.amount), inAccount: one.inAccount === null ? null : number(one.inAccount), reverses: one.reverses,
    settled: sorted(one.settled.map(({ item, amount }) => ({ document: documentOf(item), amount: number(amount) }))),
  }))));

  // The app saves the number of a supplier's bill in capitals, and a customer's as it was typed.
  const former = (reference: string | null | undefined) => reference?.trim().toUpperCase();
  const both = (documents: (string | null | undefined)[]) => documents.filter((one) => one != null).sort();
  const matchesHere = (found: Record<string, any>[]) => sorted(found.map((row) => ({
    documents: both([told(row.document), told(row.other_document)]), amount: number(row.amount), date: day(row.date), reason: row.reason?.replaceAll('_', ' ') ?? null, isUndo: Boolean(row.undo),
    opening: both([row.document_is === 'opening' ? former(row.document_before) : null, row.other_is === 'opening' ? former(row.other_before) : null]),
  })));
  const matchesThere = sorted(there.matches.map((match) => ({
    documents: both(match.items.map(documentOf)), amount: number(match.amount) * (match.isUndo && Number(match.amount) > 0 ? -1 : 1), date: match.date, reason: match.reason, isUndo: match.isUndo,
    opening: both(match.opening.map(({ reference }) => former(reference))),
  })));
  expect(matchesHere(await sheet(id, 'matches'))).toEqual(matchesThere);

  const quick = money.quickBooks(name);
  const files = (await filesOf(id)).filter((file) => file.sheet === 'quickbooks_invoices');
  const inFiles = [];
  for (const file of files) {
    const found = await rows('erp_export_invoice_row', { export_file: file.id });
    inFiles.push({ bills: [...new Set(found.map(({ invoice_no }) => told(invoice_no)))].sort(), rows: found.length });
  }
  // The second calculation has its own names, and so another order: which bills go into a file, and how full it is, is for the examples.
  expect({ bills: inFiles.flatMap((file) => file.bills).sort(), rows: inFiles.reduce((sum, file) => sum + file.rows, 0) })
    .toEqual({ bills: quick.files.flatMap((file) => file.bills).sort(), rows: quick.files.reduce((sum, file) => sum + file.rows, 0) });
  const byHand = await sheet(id, 'quickbooks_by_hand');
  const isMatch = (row: Record<string, any>) => ['match', 'write_off'].includes(row.kind);
  expect(byHand.filter((row) => !isMatch(row)).map((row) => told(row.document)).sort()).toEqual([...quick.byHand].sort());
  expect(matchesHere(byHand.filter(isMatch))).toEqual(matchesThere);
  expect(quick.matches.length).toBe(matchesThere.length);
  expect(both([...isBill].filter((bill) => ['opening', 'settled outside'].includes(kindOf(bill))).filter((bill) => bills.some((row) => told(row.document) === bill)))).toEqual([]);
};

/** A story of bills and payments with exports, which are compared whenever one was made or taken back. */
export const withExports = (trade: Trade): Trade => ({
  ...trade,
  async empty(room) {
    exports.clear();
    compared = '';
    const engine = room.stack.kernel.getService<any>('objectql');
    for (const object of EXPORT_RECORDS.slice(0, -1)) await engine.delete(object, { where: { id: { $ne: '' } }, multi: true, context: { isSystem: true } });
    await trade.empty!(room);
    await engine.delete('erp_accounting_export', { where: { id: { $ne: '' } }, multi: true, context: { isSystem: true } });
  },
  async prepare(room, places, unitOf) {
    await trade.prepare(room, places, unitOf);
    // What the second calculation calls the account for goods.
    const [settings] = await room.rows('erp_settings');
    if (settings) await room.stack.kernel.getService<any>('objectql').update('erp_settings', { id: settings.id, cost_of_goods_account: 'cost of goods' }, { context: { isSystem: true } });
    else await room.stack.seed('erp_settings', [{ key: 'settings', cost_of_goods_account: 'cost of goods' }]);
    for (const { code, account } of places.office!.categories) expect(await room.call('accountsManager', 'PATCH', `/data/erp_bill_category/${room.idOf(code)}`, { account })).toMatchObject({ ok: true });
  },
  async same(stage, model) {
    await trade.same(stage, model);
    const made = model.money.exports();
    if (JSON.stringify(made) === compared) return;
    compared = JSON.stringify(made);
    const here = new Map((await stage.room.rows('erp_accounting_export')).map((row) => [row.id, row]));
    expect(made.map(({ id }) => ({ through: day(here.get(exports.get(id)!)!.through), status: here.get(exports.get(id)!)!.status.replace('_', ' ') }))).toEqual(made.map(({ through, status }) => ({ through, status })));
    for (const { id, status } of made) if (status === 'made') await sameExport(id, stage, model);
  },
});

/** What the second calculation calls those lines that have no account. */
const WITHOUT_ACCOUNT: Record<string, string> = {
  other: 'cost of goods: other, and costs added without a bill', sent_back: 'cost of goods: sent back and reversed', exchange_rates: "cost of goods: exchange rate of a credit and its bill's",
};
/** What the second calculation answered for the journals of the last export, and which export of the app that is. */
let journals: { through: string; lines: Record<string, string> }[] | undefined;
let latest: string[] = [];
const watched = new WeakSet<Model>();

/** In a story of what goods cost an export is about its cost journals, and names no day. */
export const journalActs: Acts = {
  async export({ by }, stage) {
    const answer = await officeOf(stage).make(undefined, WHO[by]);
    if (answer.ok) {
      expect(answer.data.status).toBe('made');
      latest.push(answer.data.id);
    }
    return refusedWith(answer, [...Object.keys(MakeAccountingExport.refusals!), ...NOT_THEIRS]);
  },
  async 'take back export'({ by }, stage) {
    const id = latest.at(-1);
    if (!id) return { ok: false, message: 'There is no export' };
    const answer = await officeOf(stage).takeBack(id, WHO[by]);
    if (answer.ok) latest.pop();
    return refusedWith(answer, [...Object.keys(TakeExportBack.refusals!), ...NOT_THEIRS]);
  },
};
const WHO: Record<CostWho, Role> = { clerk: 'clerk', manager: 'manager', accounts: 'accounts', 'accounts manager': 'accountsManager' };

/** A story of bills, payments and what goods cost, where the journals of every export are compared. */
export const withJournals = (trade: Trade): Trade => ({
  ...trade,
  async empty(room) {
    journals = undefined;
    latest = [];
    await exportsGone(room as never, () => trade.empty!(room));
  },
  async prepare(room, places, unitOf) {
    await trade.prepare(room, places, unitOf);
    const engine = room.stack.kernel.getService<any>('objectql');
    const [settings] = await room.rows('erp_settings');
    const accounts = Object.fromEntries(Object.entries({ ...ACCOUNTS, brought_back: 'brought back' }).map(([field, name]) => [`${field}_account`, name]));
    if (settings) await engine.update('erp_settings', { id: settings.id, ...accounts }, { context: { isSystem: true } });
    else await room.stack.seed('erp_settings', [{ key: 'settings', ...accounts }]);
    for (const { code, account } of places.office!.categories) expect(await room.call('accountsManager', 'PATCH', `/data/erp_bill_category/${room.idOf(code)}`, { account })).toMatchObject({ ok: true });
  },
  async same(stage, model) {
    if (!watched.has(model)) {
      watched.add(model);
      const { export: made } = model.costs;
      model.costs.export = (...by) => {
        const answer = made(...by);
        if (Array.isArray(answer)) journals = answer;
        return answer;
      };
    }
    await trade.same(stage, model);
    if (!journals) return;
    const inApp = journalsIn((await officeOf(stage).sheet(latest.at(-1)!, 'cost_journal')).map((row) => ({ ...row, booked_for: WITHOUT_ACCOUNT[row.booked_for] ?? row.booked_for })));
    const inModel = journals.map(({ through, lines }) => ({ day: through, lines: Object.fromEntries(Object.entries(lines).map(([name, amount]) => [name, Number(amount)]).filter(([, amount]) => amount)) })).filter(({ lines }) => Object.keys(lines).length);
    journals = undefined;
    expect(inApp).toEqual(inModel);
    for (const { lines } of inApp) expect(Object.values(lines).reduce((sum, amount) => sum + amount, 0)).toBeCloseTo(0, 5);
  },
});
/** The costs of that story. What bills and costs both prepare is there once: the rates of the costs. */
export const journalCosts = (): Costs => {
  const own = costs({ exports: true });
  return {
    ...own,
    async prepare(room, places) {
      const engine = room.stack.kernel.getService<any>('objectql');
      for (const object of ['erp_customer', 'erp_supplier']) await engine.update(object, { tax_rate: null }, { where: { tax_rate: { $ne: null } }, multi: true, context: { isSystem: true } });
      await own.prepare(room, places);
    },
    /** A story closes seldom, and early. So at its end all of its days are closed one part after another, reopened to the middle and closed again. */
    async more(tell) {
      const today = Date.now();
      const daysAgo = (days: number) => new Date(today - days * 86_400_000).toISOString().slice(0, 10);
      const closed = async (...parts: number[]) => {
        for (const days of parts) await tell({ do: 'close accounts', through: daysAgo(days), by: 'accounts manager' });
        await tell({ do: 'export', by: 'accounts' });
      };
      await tell({ do: 'value' });
      await tell({ do: 'close', through: daysAgo(1), by: 'manager' });
      await closed(12);
      await closed(7, 4);
      await closed(1);
      await tell({ do: 'take back export', by: 'accounts manager' });
      await closed(5, 1);
    },
  };
};
