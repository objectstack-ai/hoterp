import { expect, vi } from 'vitest';
import { CloseAccounts } from '../../src/actions/close-accounts.action';
import { PostCostEntry, ReverseCostEntry } from '../../src/actions/cost-entries.action';
import type { MonthInFigures } from '../../src/logic/accounts/month-in-figures';
import type { Role } from '../fixtures/stock-company';
import type { CostKind, CostWho } from '../oracle/cost-story';
import { brokenCosts, changedWhenClosed, summed, type CostBooks } from '../oracle/cost-holds';
import type { Model, ValueRow } from '../oracle/model';
import { billLine, namesOfBills } from '../money/storyteller';
import { namesOfDocuments, refusedWith, type Acts, type Costs, type Stage, type Trade } from '../movements/storyteller';
import { openCosting, type Costingroom } from './costing-room';
import { inApp, inModel } from './months';

const roomOf = ({ room }: Stage) => room as unknown as Costingroom;
const day = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);
const ROLES: Record<CostWho, Role> = { clerk: 'clerk', manager: 'manager', accounts: 'accounts', 'accounts manager': 'accountsManager' };
const GOODS = [['erp_purchase_receipt_line', 'purchase_receipt', 'receipt_line'], ['erp_stock_movement_line', 'stock_movement', 'movement_line'], ['erp_stock_count_line', 'stocktake', 'count_line']] as const;
const codes = (action: { refusals?: object }) => [...Object.keys(action.refusals!), 'PERMISSION_DENIED', 'FORBIDDEN'];

/** The cost entries of the story that is told now, in the app. */
export const entries = new Map<string, string>();
/** *Delivered, not billed, at price* of every closing of that story in the second calculation, worked out when it was made: later, orders are confirmed with other prices. */
const atPrices: number[] = [];
/** What costs were when they were last looked at. */
let before: CostBooks | undefined;

/** The steps of a random story that are about what goods cost. */
export const costActs: Acts = {
  async 'close accounts'({ through, by }, stage) {
    return refusedWith(await stage.room.call(ROLES[by as CostWho], 'POST', '/actions/erp_accounts_closing/erp_close_accounts', { params: { closed_through: through } }), codes(CloseAccounts));
  },
  async 'save exchange rate'({ rate: { currency, from, buys }, by }, stage) {
    const [old] = (await stage.room.rows('sys_exchange_rate', { currency })).filter((row) => day(row.effective_date) === from);
    return old
      ? stage.room.call(ROLES[by], 'PATCH', `/data/sys_exchange_rate/${old.id}`, { rate: Number(buys) })
      : stage.room.call(ROLES[by], 'POST', '/data/sys_exchange_rate', { currency, effective_date: from, rate: Number(buys) });
  },
  /** Somebody enters it and posts it. What is refused is not kept. */
  async 'cost entry'({ entry, by }, stage) {
    const { room, documents } = stage;
    const role = ROLES[by];
    const lines: Record<string, unknown>[] = [];
    for (const line of entry.lines) {
      const document = documents.get(line.document)?.id;
      const found = await Promise.all(GOODS.map(async ([object, field, names]) => (await room.rows(object, { [field]: document, line_number: line.line })).map(({ id }) => ({ [names]: id }))));
      if (!document || !found.flat().length) return { ok: false, message: `There is no line ${line.line} of ${line.document}` };
      lines.push({ ...found.flat()[0], ...('cost' in line ? { unit_cost: Number(line.cost) } : {}) });
    }
    // The line of a supplier's bill says how much it is, unless somebody types it.
    const head = entry.kind === 'set cost' ? { kind: 'set_cost' } : {
      kind: 'added_cost', spread: entry.spread.replace(' ', '_'), ...(entry.amount === undefined ? {} : { amount: Number(entry.amount) }), ...(entry.bill ? { purchase_bill_line: await billLine(stage, entry.bill) } : {}),
    };
    const draft = await room.call(role, 'POST', '/data/erp_cost_entry', { ...head, entry_date: entry.date });
    if (!draft.ok) return draft;
    const { id } = draft.data.record ?? draft.data;
    const gone = async (answer: typeof draft) => {
      await room.stack.kernel.getService<any>('objectql').delete('erp_cost_entry_line', { where: { cost_entry: id }, multi: true, context: { isSystem: true } });
      expect(await room.call(role, 'DELETE', `/data/erp_cost_entry/${id}`)).toMatchObject({ ok: true });
      return answer;
    };
    for (const line of lines) {
      const saved = await room.call(role, 'POST', '/data/erp_cost_entry_line', { cost_entry: id, ...line });
      if (!saved.ok) return gone(saved);
    }
    const posted = await room.call(role, 'POST', `/actions/erp_cost_entry/erp_post_cost_entry/${id}`, { params: {} });
    if (posted.ok) entries.set(entry.id, id);
    else await gone(posted);
    return refusedWith(posted, codes(PostCostEntry));
  },
  async 'reverse cost entry'({ entry, date, by }, { room }) {
    const id = entries.get(entry);
    if (!id) return { ok: false, message: `${entry} was not posted` };
    return refusedWith(await room.call(ROLES[by], 'POST', `/actions/erp_cost_entry/erp_reverse_cost_entry/${id}`, { params: { entry_date: date } }), codes(ReverseCostEntry));
  },
  /** Three minutes after the step before it, because what was posted in the last two still counts as new, and accounts are not closed over it. The second calculation has no such minutes. */
  async value(_step, stage) {
    vi.setSystemTime(Date.now() + 3 * 60_000);
    const before = Date.now();
    expect(await roomOf(stage).run()).toBeUndefined();
    // What reports are valued at is written by the job itself and counts as new for its next run, so a closing waits for that one. It finds nothing left to do.
    const written = await stage.room.rows('erp_value_ledger');
    if (written.some(({ kind, posted_at }) => ['material', 'work', 'outside'].includes(kind) && Number(new Date(posted_at)) >= before)) {
      vi.setSystemTime(Date.now() + 3 * 60_000);
      expect(await roomOf(stage).run()).toBeUndefined();
      expect((await stage.room.rows('erp_value_ledger')).length).toBe(written.length);
    }
    return { ok: true };
  },
};

/** What each ledger row of the app is in the second calculation, by the place it has there. */
const places = async ({ room, documents }: Stage, model: Model) => {
  const names = await namesOfDocuments(room, documents);
  const inModel = new Map(model.ledger().map((row) => [[row.document, row.line, row.item, row.batch, row.warehouse].join(' '), row]));
  return new Map((await room.ledger()).map((row) => {
    const key = [names.get(row.source_record), row.source_line_number, row.item, row.batch, row.warehouse].join(' ');
    return [row.id as string, inModel.get(key) ?? expect.fail(`The second calculation has no ledger row ${key}`)];
  }));
};
/** The books of the app, with the names that the second calculation has for them. */
const booksOf = async (stage: Stage, model: Model): Promise<CostBooks> => {
  const { room } = stage;
  const at = await places(stage, model);
  const [closing] = (await room.rows('erp_accounts_closing')).sort((a, b) => Number(new Date(b.created_at)) - Number(new Date(a.created_at)));
  return {
    ledger: [...at.values()],
    values: (await room.rows('erp_value_ledger')).map(({ value_date, stock_ledger, kind, expected, amount }) => ({ date: day(value_date), row: at.get(stock_ledger)!.row, kind: kind.replace('_', ' '), expected: Boolean(expected), amount: String(amount) }) as ValueRow),
    closedThrough: closing ? day(closing.closed_through) : '',
  };
};

/** What Accounts sees of the items: which of them have a cost missing, and the average of each; and the entries that added to goods that are gone. */
const expectSameLists = async ({ room, documents }: Stage, model: Model) => {
  const items = (await room.rows('erp_item_cost')).map(({ item, ...cost }) => ({ ...cost, item: room.codeOf(item)! }) as Record<string, any> & { item: string });
  expect(items.filter(({ cost_missing }) => cost_missing).map(({ item }) => item).sort()).toEqual([...new Set(model.costs.missing().map(({ item }) => item))].sort());
  // On the page of such an item: the goods that a cost is missing of.
  const ofDocument = new Map([...documents].map(([name, { id }]) => [id, name]));
  const goods = (list: { item: string; document: string; line: number }[]) => list.map(({ item, document, line }) => `${item} ${document} ${line}`).sort();
  expect(goods((await room.rows('erp_goods_without_cost')).map((row) => ({ item: room.codeOf(row.item)!, document: ofDocument.get(row.source_record)!, line: row.source_line_number })))).toEqual([...new Set(goods(model.costs.missing()))]);
  const names = new Map([...entries].map(([name, id]) => [id, name]));
  const gone = (await room.rows('erp_cost_entry_line', { goods_gone: true })).map(({ cost_entry }) => names.get(cost_entry));
  expect([...new Set(gone)].sort()).toEqual([...new Set(model.costs.addedToGone())].sort());
  for (const { item, value, quantity, last_value, last_quantity } of items) {
    const [left, average] = [model.costs.onDay(item), model.costs.average(item)];
    expect([item, Number(value), Number(quantity)]).toEqual([item, Number(left.value), Number(left.quantity)]);
    // An average of nothing is the same whatever the quantity it is for.
    const ratio = (value: unknown, quantity: unknown) => (Number(value) ? [Number(value), Number(quantity)] : 0);
    expect([item, average && ratio(average.value, average.quantity)]).toEqual([item, last_quantity == null ? null : ratio(last_value, last_quantity)]);
  }
};
/** *Received, not billed*, *billed, not here* and *delivered, not billed* on the first and the last day on which something counts, and on some in between, and the value of each item in each warehouse. */
const expectSameDays = async (stage: Stage, model: Model, dates: string[]) => {
  const { room } = stage;
  const days = [...new Set(dates)].sort();
  for (const on of new Set([0, 0.4, 0.7, 1].map((part) => days[Math.round(part * (days.length - 1))]).filter(Boolean))) {
    const { receivedNotBilled, billedNotHere, deliveredNotBilledAtCost, cameBackStillBilledAtCost } = model.costs.figures(null, on);
    const total = async (action: string, field = 'total') => {
      const answer = await room.call('accounts', 'POST', `/actions/erp_value_ledger/${action}`, { params: { day: on } });
      expect(answer.ok, answer.message).toBe(true);
      return Number.parseFloat(answer.data[field]);
    };
    expect([on, await total('erp_received_not_billed_on'), await total('erp_billed_not_here_on')]).toEqual([on, Number(receivedNotBilled), Number(billedNotHere)]);
    const delivered = 'erp_delivered_not_billed_on';
    expect([on, await total(delivered), await total(delivered, 'came_back')]).toEqual([on, Number(deliveredNotBilledAtCost), Number(cameBackStillBilledAtCost)]);
  }
  for (const { id, item } of await room.rows('erp_item_cost')) {
    const code = room.codeOf(item)!;
    const answer = await roomOf(stage).press('erp_item_cost', 'erp_what_it_costs', id, 'accounts');
    expect(answer.ok, answer.message).toBe(true);
    const inWords = (list: { warehouse: string; quantity: unknown; value: unknown }[]) => list.map(({ warehouse, quantity, value }) => [warehouse, Number(quantity), Number(value)]).filter(([, quantity]) => quantity);
    expect([code, inWords(answer.data.warehouses)]).toEqual([code, inWords(model.costs.byWarehouse(code))]);
  }
};
/** The lines of suppliers' bills of which all goods were credited, and not all of the cost. */
const expectSameCreditedShort = async ({ room }: Stage, model: Model) => {
  const names = namesOfBills();
  const inApp = (await room.rows('erp_purchase_bill_line')).filter(({ credited_short }) => Number(credited_short ?? 0) !== 0).map((line) => `${names.get(line.purchase_bill)} ${line.line_number}: ${Number(line.credited_short)}`);
  expect(inApp.sort()).toEqual(model.costs.creditedShort().map(({ bill, line, amount }) => `${bill} ${line}: ${Number(amount)}`).sort());
};
/** What was earned on each line that customers were billed. A line of goods whose cost is missing has none in either. */
const expectSameMargins = async ({ room }: Stage, model: Model) => {
  const [lines, bills, names] = [new Map((await room.rows('erp_sales_bill_line')).map((line) => [line.id, line])), new Map((await room.rows('erp_sales_bill')).map((bill) => [bill.id, bill])), namesOfBills()];
  const amount = (value: unknown) => (value == null ? null : Number(value));
  const inOrder = (rows: Record<string, unknown>[]) => rows.map((row) => JSON.stringify(row)).sort();
  const inApp = (await room.rows('erp_sales_margin')).map((row) => {
    const { sales_bill, line_number } = lines.get(row.sales_bill_line)!;
    // One that is missing says so, and one that is there does not.
    expect(row.cost == null, `${names.get(sales_bill)} ${line_number}`).toBe(Boolean(row.cost_missing));
    expect(day(row.margin_date)).toBe(day(bills.get(sales_bill)!.bill_date));
    return { bill: names.get(sales_bill), line: line_number, date: day(row.margin_date), customer: room.codeOf(row.customer), item: room.codeOf(row.item), quantity: Number(row.quantity ?? 0), amount: Number(row.amount), cost: amount(row.cost), margin: amount(row.margin) };
  });
  expect(inOrder(inApp)).toEqual(inOrder(model.costs.margins()!.map(({ bill, line, date, customer, item, quantity, amount: net, cost, margin }) => ({
    bill, line, date, customer, item, quantity: Number(quantity), amount: Number(net), cost: amount(cost), margin: amount(margin),
  }))));
};
/** Every value row is the same in both, by ledger row, day, kind and whether it is expected: so is what everything is worth at the end of every day. And so are the lists for Accounts and the average of every item. */
export const expectSameCosts = async (stage: Stage, model: Model) => {
  const books = await booksOf(stage, model);
  // In words, so that a difference says of which goods it is.
  const inWords = (rows: ValueRow[]) => rows.map(({ row, date, kind, expected, amount }) => {
    const moved = model.ledger()[row - 1];
    return `${moved.item} ${date} row ${row}: ${moved.document} line ${moved.line} of ${moved.date} (${moved.reason}, ${moved.quantity}) ${kind}${expected ? ', expected' : ''} ${amount}`;
  });
  // What a conversion brought that was reversed since is worth an average: here it has that kind, and in the second calculation still *converted*.
  const reversed = new Set(model.ledger().filter(({ reason, reverses }) => reason === 'converted' && reverses !== null).map(({ reverses }) => reverses));
  const alike = (rows: ValueRow[]) => (reversed.size ? summed(rows.map((row) => (row.kind === 'converted' && reversed.has(row.row) ? { ...row, kind: 'average' as const } : row))) : rows);
  const inOrder = (rows: ValueRow[]) => inWords(alike(rows).map((row) => ({ ...row, kind: row.kind.replace('_', ' ') as typeof row.kind }))).sort();
  const [inApp, inModel] = [inOrder(summed(books.values)), inOrder(model.costs.valueRows())];
  expect(inApp).toEqual(inModel);
  expect(brokenCosts(books)).toEqual([]);
  if (before) expect(changedWhenClosed(before, books)).toEqual([]);
  before = books;
  await expectSameLists(stage, model);
  await expectSameDays(stage, model, books.values.map(({ date }) => date));
  await expectSameMonths(stage, model);
};

/** The figures of every closing are the same in both, and those since the last one through today. */
const expectSameMonths = async ({ room }: Stage, model: Model) => {
  const name = (id: string) => room.codeOf(id)!;
  const kept = (await room.rows('erp_accounts_closing', { reopens: false })).sort((a, b) => Number(new Date(a.created_at)) - Number(new Date(b.created_at)));
  const months = model.costs.closings();
  expect(kept.map(({ closed_through }) => day(closed_through))).toEqual(months.map(({ through }) => through));
  for (const [i, { figures }] of kept.entries()) {
    const stored = inApp(figures, name);
    const { deliveredNotBilled: { atCost, cameBack }, ...month } = inModel(model, months[i].from, months[i].through, months[i]);
    expect(stored).toEqual({ ...month, deliveredNotBilled: { atCost, cameBack, atPrice: atPrices[i] } });
  }
  const running = await room.call('accounts', 'POST', '/actions/erp_accounts_closing/erp_running_month', { params: {} });
  expect(running).toMatchObject({ ok: true });
  const { figures } = running.data as { figures: MonthInFigures };
  expect(inApp(figures, name)).toEqual(inModel(model, figures.from, figures.through));
};

const KINDS = { 'closed accounts': true, exports: false };
/** For `tellStories`: a story of what goods cost, with what `switches` leaves on. Exports are card 15. With `billed`, it has bills too, and the story of these has made the rates and taxes. */
export const costs = (switches: Partial<Record<CostKind, boolean>> = {}, billed = false): Costs => ({
  switches: { ...KINDS, ...switches },
  open: async () => {
    const room = await openCosting();
    await room.currency('USD');
    return { ...room, addLine: room.addMovementLine };
  },
  async prepare(room, { rates, market, items }) {
    entries.clear();
    atPrices.length = 0;
    before = undefined;
    if (billed) return;
    const costing = room as unknown as Costingroom;
    for (const row of await room.rows('erp_item')) if (row.tax_rate) await costing.write('erp_item', { id: row.id, tax_rate: null });
    for (const object of ['sys_exchange_rate', 'erp_tax_rate']) await costing.remove(object);
    for (const { currency, from, buys } of rates!.exchange) await costing.exchange(currency, Number(buys), from);
    for (const { code, percent, isCost = false } of rates!.tax) room.know(code, (await room.create('accountsManager', 'erp_tax_rate', { name: code, percentage: Number(percent), counts_as_cost: isCost })).id);
    const taxed = async (object: string, all: { code: string; taxRate?: string }[]) => {
      for (const { code, taxRate } of all) if (taxRate) expect(await room.call('masterData', 'PATCH', `/data/${object}/${room.idOf(code)}`, { tax_rate: room.idOf(taxRate) })).toMatchObject({ ok: true });
    };
    await taxed('erp_item', items);
    await taxed('erp_customer', market!.customers);
    await taxed('erp_supplier', market!.suppliers);
  },
  closed(_stage, model) {
    const last = model.costs.closings().at(-1);
    // A step that opens accounts again adds none.
    if (last && model.costs.closings().length > atPrices.length) atPrices.push(inModel(model, last.from, last.through, last).deliveredNotBilled.atPrice);
  },
  async valued(stage, model) {
    await expectSameCosts(stage, model);
    if (!billed) return;
    await expectSameMargins(stage, model);
    await expectSameCreditedShort(stage, model);
  },
});

/**
 * The same for a company that has moved goods for a while when the version with costs comes: at the end of the story nothing is written about costs, only what the documents say. The second calculation keeps none until
 * then. The job values the documents and the items in its first run.
 */
export const upgraded = (billed = false): Costs => ({
  ...costs({ 'set costs': false, 'added costs': false, 'closed accounts': false }, billed),
  async upgrade(stage) {
    for (const object of ['erp_value_ledger', 'erp_item_cost', 'erp_purchase_order_cost']) await roomOf(stage).remove(object);
  },
});

/** A story of bills in the room of costs: what is worked out from bills, and what names their lines, goes before the bills do. */
export const inCosts = (bills: Trade): Trade => ({
  ...bills,
  async empty(room) {
    for (const object of ['erp_sales_margin', 'erp_cost_entry_line', 'erp_cost_entry']) await (room as unknown as Costingroom).remove(object);
    await bills.empty!(room);
  },
});
