import { fromCoins, inCoins, sum } from '../amounts.js';
import type { Ctx } from '../context.js';
import { billedLines, FOR_GOODS_SENT_BACK, leftOf, type BilledGoods } from '../costs/billed.js';
import { NAMES, type Goods } from '../costs/cost-entries.js';
import { keeps, type CameIn } from '../costs/receipt-costs.js';
import { rowsBy } from '../costs/reading.js';
import { billedNotHere, boughtWithoutCost, outsideWorkNotBilled, receivedNotBilledInAll } from '../costs/on-a-day.js';
import { cameWith } from '../costs/value-rows.js';
import { dayOf } from '../days.js';
import { companyCurrency } from '../exchange-rates.js';
import { allOf, byId, compare, inChunks, pagesOf, rowsById } from '../records.js';
import type { AccountsOf } from './account-names.js';
import { closingsOf } from './closing.js';
import { takeTurn } from './taking-turns.js';
import { ofCompany, type Export, type Step } from './collecting.js';
import { exportedAccounts } from './exported-accounts.js';
import { JOURNAL_LINES, type JournalLine } from './journal-names.js';
import { changesOfStock, outsideWorkSettledOutside, settledOutside } from './month-in-figures.js';
import { converted, costOfOpen, openGoods, type OnDay } from './not-billed.js';
import { EXPORT_SHEETS } from './sheet-names.js';

/**
 * The cost journal: rule 91 of docs/stages/03/design.md. An export has one for every closing of the accounts through its day or an earlier one that still stands and that no export before
 * it has, the earliest day first.
 *
 * A journal is what the books say from the beginning through the day that was closed, less what the journals that there are already book on that day or an earlier one. So nothing but the day is needed of a closing: a month
 * that was closed again after a reopening adds what changed, and its journal is empty where nothing did.
 *
 * A day in between, that had no journal while a later day had one, gets a second entry: the later journal has booked already what the new one holds, so the opposite is booked on that later day. Rule 87 has the days with
 * a journal closed in their order, so that no change is booked on two of them.
 */
const SHEET = 'cost_journal';
const COLUMNS = ['document', 'line_number', 'date', 'closed_through', 'account', 'booked_for', 'category', 'item', 'debit', 'credit', 'currency'];

/** An amount of the journal, in coins of the company's currency: above zero is debit. An added cost goes to the account that its line of a bill was exported with. `about` is the category or the service of that line. */
interface Line {
  booked_for: JournalLine;
  about: string | null;
  account?: string | null;
  amount: bigint;
}
/** What a line takes off of the journals before it: what they booked for the same, whatever account that was, and only of added costs what they booked on its own account. */
const nameOf = ({ booked_for, about, account }: Omit<Line, 'amount'>) => JSON.stringify([booked_for, about, booked_for === 'added_cost' ? account || null : null]);

/** Whether a bill is posted by the end of the day, and not reversed. */
const isIn = (bill: BilledGoods, day: string) => bill.day <= day && !(bill.reversed && bill.reversed <= day);

// ---- From the beginning through a day ----

/** Rule 76: what the cost entries that name a line of a supplier's bill have added to goods that are still here on the day, by the category or the service of that line and the account that it was exported with, or has now where it is in no export. */
const addedFromBills = async (ctx: Ctx, on: OnDay, made: Export, accounts: AccountsOf) => {
  const own = on.organization ? { organization_id: on.organization } : {};
  const added = new Map<string, Line>();
  for await (const page of pagesOf(ctx, 'erp_cost_entry', { ...own, kind: 'added_cost', status: { $in: ['posted', 'reversed'] }, entry_date: { $lte: on.day }, purchase_bill_line: { $ne: null } }, ['purchase_bill_line'])) for (const some of inChunks(page, 200)) {
    const gone = new Set((await rowsBy(ctx, 'erp_cost_entry', 'reverses', some.map(({ id }) => id), ['reverses'], { entry_date: { $lte: on.day } })).map(({ reverses }) => reverses));
    const entries = new Map(some.filter(({ id }) => !gone.has(id)).map((entry) => [entry.id, entry.purchase_bill_line!]));
    const billed = await rowsById(ctx, 'erp_purchase_bill_line', [...entries.values()], ['purchase_bill', 'line_number', 'credited_line', 'category', 'item']);
    const [{ accountOf }, exported] = [await accounts('purchase', [...billed.values()]), await exportedAccounts(ctx, made, accounts, 'purchase', [...billed.values()])];
    const lines = await rowsBy(ctx, 'erp_cost_entry_line', 'cost_entry', entries.keys(), ['cost_entry', 'share', ...Object.values(NAMES)]);
    const goods = new Map<string, CameIn>();
    for (const [object, field] of Object.entries(NAMES)) for (const [id, came] of await cameWith(ctx, object as Goods, lines.flatMap((line) => line[field] ?? []), on.currency)) goods.set(id, came);
    for (const line of lines) {
      const came = goods.get(Object.values(NAMES).map((field) => line[field]).find(Boolean)!);
      if (!came || keeps(came, on.day) === 0n) continue;
      const of = billed.get(entries.get(line.cost_entry)!)!;
      const own = { booked_for: 'added_cost' as const, about: (of.category ?? of.item)!, account: exported.has(of.id) ? exported.get(of.id)! : accountOf(of) };
      added.set(nameOf(own), { ...own, amount: (added.get(nameOf(own))?.amount ?? 0n) - inCoins(line.share ?? 0, on.currency) });
    }
  }
  return [...added.values()];
};

/** Of the lines for goods of suppliers' bills that something was credited on: what the credits are more at the rate of the bill than at their own, and what is left where nothing is billed any more (rule 74). */
const ofCredits = async (ctx: Ctx, on: OnDay) => {
  const own = on.organization ? { organization_id: on.organization } : {};
  const credited = new Set<string>();
  const credits = { purchase_bill: { kind: 'credit' as const, status: { $in: ['posted' as const, 'reversed' as const] }, bill_date: { $lte: on.day } }, $or: [{ for_goods_sent_back: { $ne: true } }, { price_only: { $ne: true } }] };
  for await (const page of pagesOf(ctx, 'erp_purchase_bill_line', { ...own, ...credits, credited_line: { $ne: null }, item: { kind: { $ne: 'service' } } }, ['credited_line'])) for (const line of page) credited.add(line.credited_line!);

  const answer = { exchange_rates: 0n, credited_short: 0n };
  for (const some of inChunks([...credited], 1000)) {
    const theirs = await atTheirRate(ctx, on, await rowsBy(ctx, 'erp_purchase_bill_line', 'credited_line', some, ['purchase_bill', 'credited_line', 'company_amount', 'tax', 'exchange_rate'], credits));
    for (const [id, [bill]] of await billedLines(ctx, 'id', some, on.currency)) {
      if (!isIn(bill, on.day)) continue;
      const { quantity, cost } = leftOf(bill, on.day);
      const { amount, tax } = theirs.get(id) ?? { amount: 0n, tax: 0n };
      // Its tax is among the parts of the bill line when that counts as cost.
      answer.exchange_rates += sum(bill.parts) - cost - amount - (bill.parts[1] ? tax : 0n);
      if (quantity === 0n) answer.credited_short += cost;
    }
  }
  return answer;
};
/** What these lines of credits took off by the end of the day, each at the exchange rate of its own credit, by the line that they credit. */
const atTheirRate = async (ctx: Ctx, on: OnDay, lines: { purchase_bill: string; credited_line?: string | null; company_amount?: number | null; tax?: number | null; exchange_rate?: number | null }[]) => {
  const documents = await byId(ctx, 'erp_purchase_bill', lines.map((line) => line.purchase_bill), ['currency']);
  const reversed = new Set((await rowsBy(ctx, 'erp_purchase_bill', 'reverses', documents.keys(), ['reverses'], { bill_date: { $lte: on.day } })).map(({ reverses }) => reverses));
  const theirs = new Map<string, { amount: bigint; tax: bigint }>();
  for (const line of lines) {
    if (reversed.has(line.purchase_bill)) continue;
    const of = theirs.get(line.credited_line!) ?? { amount: 0n, tax: 0n };
    of.amount += inCoins(line.company_amount ?? 0, on.currency);
    of.tax += converted(Number(line.tax ?? 0), documents.get(line.purchase_bill)!.currency!, line.exchange_rate ?? 1, on.currency);
    theirs.set(line.credited_line!, of);
  }
  return theirs;
};

/** What suppliers credited for goods that went back without naming their receipt (rule 72), with the tax that counts as cost. */
const creditedForSentBack = async (ctx: Ctx, on: OnDay) => {
  const where = { ...(on.organization ? { organization_id: on.organization } : {}), ...FOR_GOODS_SENT_BACK, purchase_bill: { kind: 'credit', status: { $ne: 'draft' }, bill_date: { $lte: on.day } } };
  const Lines = ctx.api.object('erp_purchase_bill_line');
  const [row] = await Lines.aggregate({ where: where as never, aggregations: [{ function: 'sum', field: 'company_amount', alias: 'total' }] });
  let credited = inCoins(row?.total ?? 0, on.currency);
  const taxed = { ...where, tax: { $ne: 0 }, tax_rate: { counts_as_cost: true } };
  for await (const page of pagesOf(ctx, 'erp_purchase_bill_line', taxed as never, ['purchase_bill', 'tax', 'exchange_rate'])) {
    const documents = await byId(ctx, 'erp_purchase_bill', page.map((line) => line.purchase_bill), ['currency']);
    credited += sum(page.map((line) => converted(Number(line.tax ?? 0), documents.get(line.purchase_bill)!.currency!, line.exchange_rate ?? 1, on.currency)));
  }
  return credited;
};

/** Those of these lines of movements whose movement names no supplier: nobody will ever bill them (rule 75). */
const withoutSupplier = async (ctx: Ctx, movementLines: string[]) => {
  const lines = await byId(ctx, 'erp_stock_movement_line', movementLines, ['stock_movement']);
  const movements = await byId(ctx, 'erp_stock_movement', [...lines.values()].map((line) => line.stock_movement), ['supplier']);
  return new Set([...lines.values()].filter((line) => !movements.get(line.stock_movement)!.supplier).map(({ id }) => id));
};

/** What the journals through a day come to together. They balance, because cost of goods takes what is left. */
const throughDay = async (ctx: Ctx, on: OnDay, made: Export, accounts: AccountsOf): Promise<Line[]> => {
  const during = { $lte: on.day };
  const { all, changes } = await changesOfStock(ctx, on, during);
  const added = await addedFromBills(ctx, on, made, accounts);
  const settled = await settledOutside(ctx, on, during, async (lines) => {
    const without = await withoutSupplier(ctx, lines.flatMap(({ movement_line }) => movement_line ?? []));
    return lines.filter(({ movement_line }) => !without.has(movement_line!));
  });
  const [bought] = await ctx.api.object('erp_value_ledger').aggregate({
    where: { ...(on.organization ? { organization_id: on.organization } : {}), value_date: during, kind: 'average', stock_ledger: { reason: 'purchase' } } as never, aggregations: [{ function: 'sum', field: 'amount', alias: 'total' }],
  });
  const kept = sum((await boughtWithoutCost(ctx, on.day, on.organization)).map(({ amount }) => amount));
  const notHere = sum((await billedNotHere(ctx, on.day, on.organization)).map(({ amount }) => amount));
  const { exchange_rates, credited_short } = await ofCredits(ctx, on);
  const { at_cost, came_back } = costOfOpen(await openGoods(ctx, on));
  // Rule 293 of docs/stages/05/design.md: outside work stands against the account of production until its bill comes to that account, and what was settled outside does for good.
  const [outside_not_billed, outside_settled] = [await outsideWorkNotBilled(ctx, on.day, on.organization), await outsideWorkSettledOutside(ctx, on, during)];
  const lines: Partial<Record<JournalLine, bigint>> = {
    stock: all, received_not_billed: -(await receivedNotBilledInAll(ctx, on.day, on.organization)) - outside_not_billed, billed_not_here: notHere, delivered_not_billed: at_cost - came_back, own_use: -changes.own_use, samples: -changes.samples, scrap: -changes.scrap, count_differences: -changes.counts,
    brought_back: -changes.brought_back, opening_stock: -changes.opening_stock - settled - outside_settled, production: -changes.production + outside_not_billed + outside_settled,
    other: -changes.other - (changes.added_cost + sum(added.map(({ amount }) => amount))),
    // What went back left at what it had come in at (rule 77), so this is nothing but in the two cases of that rule, or where no receipt is named.
    sent_back: -changes.sent_back - (inCoins(bought?.total ?? 0, on.currency) - kept) - (await creditedForSentBack(ctx, on)),
    exchange_rates, credited_short,
  };
  const others: Line[] = [...Object.entries(lines).map(([booked_for, amount]) => ({ booked_for: booked_for as JournalLine, about: null, amount })), ...added];
  return [...others, { booked_for: 'cost_of_goods', about: null, amount: -sum(others.map(({ amount }) => amount)) }];
};

// ---- In an export ----

/**
 * The closings through the day of the export that still count and that no export has yet, in the order in which their journals are made, and the days that a journal was made for. A journal is one also without a row, and when
 * its closing counts no more, until its export is taken back.
 */
const closingsLeft = async (ctx: Ctx, made: Export) => {
  const closings = await closingsOf(ctx, made.organization_id);
  const exports = await allOf(ctx, 'erp_accounting_export', { ...ofCompany(made), status: { $ne: 'taken_back' } }, ['closings', 'closing_turn']);
  const taken = new Set(exports.flatMap(({ closings: theirs }) => (theirs as string[] | null) ?? []));
  // One that stopped may go on much later. A closing that was made after everything was collected waits for the next export, as documents do.
  const last = exports.find(({ id }) => id === made.id)!.closing_turn ?? 0;
  const left = closings.filter(({ id, day, turn, opened }) => opened == null && day <= made.through && turn <= last && !taken.has(id));
  return { left: left.sort((a, b) => compare(a.day, b.day)), days: new Set(closings.filter(({ id }) => taken.has(id)).map(({ day }) => day)) };
};
/** What the journals say that there are, those of this export too, for closings through a day. An export that was taken back has none, also while its files are still being deleted. */
const madeThrough = async (ctx: Ctx, made: Export, on: OnDay) => {
  const files = await allOf(ctx, 'erp_export_file', { ...ofCompany(made), sheet: SHEET, accounting_export: { status: { $ne: 'taken_back' } } } as never, []);
  const rows = files.length ? await rowsBy(ctx, 'erp_export_row', 'export_file', files.map(({ id }) => id), ['booked_for', 'about', 'account', 'debit', 'credit'], { date: { $lte: on.day } }) : [];
  const booked = new Map<string, Line>();
  for (const { booked_for, about, account, debit, credit } of rows) {
    const line = { booked_for: booked_for as JournalLine, about: about || null, account: account || null };
    const before = booked.get(nameOf(line))?.amount ?? 0n;
    booked.set(nameOf(line), { ...line, amount: before + inCoins(debit ?? 0, on.currency) - inCoins(credit ?? 0, on.currency) });
  }
  return booked;
};

/** Makes the journals of an export, each in a step of its own. Answers false when the time is over before all are made. */
export const makeJournals = async (ctx: Ctx, made: Export, accounts: AccountsOf, step: Step, isTime: () => boolean): Promise<boolean> => {
  for (let isDone = false; !isDone;) {
    if (!isTime()) return false;
    const goesOn = await step(async () => {
      // Nobody closes or reopens the accounts meanwhile.
      await takeTurn(ctx, made.organization_id);
      const { left: [closing], days } = await closingsLeft(ctx, made);
      isDone = !closing;
      if (closing) await makeJournal(ctx, made, accounts, closing, days);
    });
    if (!goesOn) return false;
  }
  return true;
};
/** Above zero is debit. */
const sideOf = (amount: bigint, currency: string) => (amount > 0n ? { debit: fromCoins(amount, currency) } : { credit: fromCoins(-amount, currency) });
const makeJournal = async (ctx: Ctx, made: Export, accounts: AccountsOf, closing: { id: string; day: string }, days: Set<string>) => {
  // Accounts are closed only when the company has a currency.
  const on: OnDay = { day: closing.day, today: dayOf(ctx, Date.now()), currency: (await companyCurrency(ctx, made.organization_id))!, organization: made.organization_id };
  const before = await madeThrough(ctx, made, on);
  const lines: Line[] = [];
  for (const line of await throughDay(ctx, on, made, accounts)) {
    lines.push({ ...line, amount: line.amount - (before.get(nameOf(line))?.amount ?? 0n) });
    before.delete(nameOf(line));
  }
  // An added cost that is there no more.
  for (const line of before.values()) lines.push({ ...line, amount: -line.amount });

  const Exports = ctx.api.object('erp_accounting_export');
  const { export_number, closings } = (await Exports.findOne({ where: { id: made.id }, fields: ['export_number', 'closings'] }))!;
  await Exports.update({ id: made.id, closings: [...((closings as string[] | null) ?? []), closing.id] });
  const booked = lines.filter(({ amount }) => amount);
  if (!booked.length) return;

  const { items, categories, inSettings } = await accounts('purchase', await namedBy(ctx, booked));
  const rows = booked.map(({ booked_for, about, account, amount }) => ({
    booked_for, about, account: booked_for === 'added_cost' ? account ?? null : inSettings(booked_for), item: items.get(about!)?.code ?? null, category: categories.get(about!)?.name ?? null, date: closing.day,
    closed_through: closing.day, document: export_number, currency: on.currency, amount,
  }));
  const order: readonly string[] = JOURNAL_LINES;
  rows.sort((a, b) => order.indexOf(a.booked_for) - order.indexOf(b.booked_for) || compare(a.category ?? a.item ?? '', b.category ?? b.item ?? '') || compare(a.account ?? '', b.account ?? ''));
  const [later] = days.has(closing.day) ? [] : [...days].filter((day) => day > closing.day).sort();
  const entries = [rows, ...(later ? [rows.map((row) => ({ ...row, date: later, amount: -row.amount }))] : [])]
    .flatMap((entry) => entry.map(({ amount, ...row }, i) => ({ ...row, ...sideOf(amount, on.currency), line_number: i + 1 })));
  const Files = ctx.api.object('erp_export_file');
  const file = (await Files.findOne({ where: { accounting_export: made.id, sheet: SHEET } }))
    ?? (await Files.insert({ ...ofCompany(made), accounting_export: made.id, sheet: SHEET, part: 1, rows: 0, position: EXPORT_SHEETS.indexOf(SHEET) * 10_000 + 1, columns: COLUMNS.join(',') }));
  const written = Number(file.rows);
  await ctx.api.object('erp_export_row').insert(entries.map((row, i) => ({ ...ofCompany(made), export_file: file.id, row_number: written + i + 1, ...row })));
  await Files.update({ id: file.id, rows: written + entries.length });
};
/** The categories and the services that these lines are about, as lines of a bill name them. */
const namedBy = async (ctx: Ctx, lines: Line[]) => {
  const ids = lines.flatMap(({ about }) => about ?? []);
  const services = await byId(ctx, 'erp_item', ids, []);
  return ids.map((id) => (services.has(id) ? { item: id } : { category: id }));
};
