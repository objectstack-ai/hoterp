import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { rowsOf } from '../context.js';
import { dayOf } from '../days.js';
import { takeReceived } from '../outside/scrapped-later.js';
import { pressedBy } from '../pressed.js';
import { baseQuantity, fromWhole, inDecimals, whole } from '../quantities.js';
import { GOODS, numbersOf, postedReturnsOf } from '../goods/documents.js';
import { rowsById } from '../records.js';
import { beyondStock } from '../stock/beyond-stock.js';
import { createMissingBalances, postRows, type PostingRow } from '../stock/posting.js';
import { picturesAsked, quantityAsked } from './asked.js';
import { refuseDecided, takeOff, writeDecision, type Hold } from './held.js';
import { makeHold } from './holding.js';
import { activePlan, makeInspections } from './inspecting.js';
import { takeHold, takeInspection, takeSource } from './locks.js';
import { promisedTo } from './usable-again.js';
import { decideOnPieces, type NewInspection } from './workshop/decisions.js';

/** The buttons of src/actions/held-goods.action.ts. */

/** What changes on the row of on hand. The ledger gets a row only when goods leave. */
const rowOf = ({ item, warehouse, batch, unit }: Pick<Hold, 'item' | 'warehouse' | 'batch' | 'unit'>, date: string, change: Partial<PostingRow>): PostingRow => ({
  item, warehouse: warehouse!, batch, unit: unit!, quantity: 0, date, reason: 'other', source: {} as PostingRow['source'], ...change,
});

interface ToHold {
  quantity: number;
  reason: string;
  what_is_wrong?: string | null;
  pictures?: string[] | null;
}
/** Rule 212. */
export const holdGoods = async (input: ToHold, ctx: ActionContext<'erp_stock_balance', ToHold>) => {
  pressedBy(ctx, 'erp_hold_goods');
  const today = dayOf(ctx, new Date());
  const goods = await ctx.api.object('erp_stock_balance').findOne({ where: { id: ctx.recordId } });
  if (!goods) throw { code: 'DOCUMENT_NOT_FOUND' };
  const item = (await ctx.api.object('erp_item').findOne({ where: { id: goods.item } }))!;
  const quantity = fromWhole(quantityAsked(input.quantity, item));
  const pictures = await picturesAsked(ctx, input.pictures);
  return ctx.api.transaction(async () => {
    let hold;
    await postRows(ctx, { today, date: null, rows: [rowOf(goods, today, { held: quantity })], check: async () => {
      hold = await makeHold(ctx, { goods, quantity, reason: input.reason, what_is_wrong: input.what_is_wrong, pictures });
    } });
    // Rule 212: nobody's reservation is cut, and the answer says so.
    const beyond = await beyondStock(ctx, today, { item: goods.item, warehouse: goods.warehouse });
    return { ...(hold as { id: string; hold_number: string | null } | undefined), ...(beyond.length ? { outcome: 'reserved_beyond_stock' } : {}) };
  }, { require: true });
};

interface Decision {
  quantity?: number | string | null;
  note?: string | null;
}
type OnHold<Input extends Decision = Decision> = ActionContext<'erp_hold', Input>;

/**
 * Rule 213, what every decision begins with. In a transaction, `takeGoods` takes what the goods came with first, so that nobody reverses it meanwhile, then what `before`
 * takes, then the hold. ⛔ In this order (locks.ts). `asked` and what `takeGoods` answers are whole numbers.
 */
const deciding = async (ctx: OnHold, input: Decision) => {
  pressedBy(ctx, 'erp_decide_on_held_goods');
  const today = dayOf(ctx, new Date());
  const seen = await ctx.api.object('erp_hold').findOne({ where: { id: ctx.recordId } });
  if (!seen) throw { code: 'DOCUMENT_NOT_FOUND' };
  // One that is decided says so, whatever has become of its order.
  refuseDecided(seen);
  const item = (await ctx.api.object('erp_item').findOne({ where: { id: seen.item } }))!;
  const asked = input.quantity == null || input.quantity === '' ? null : quantityAsked(input.quantity, item);
  const note = (input.note || '').trim() || null;
  const inWords = (count: number) => inDecimals(count, Number(item.decimals));
  const takeGoods = async (before?: () => Promise<unknown>) => {
    const source = await takeSource(ctx, seen);
    if (seen.source_record && source?.status !== 'posted') throw { code: 'HOLD_CLOSED', reason: 'cancelled', params: { hold: seen.hold_number } };
    if (before) await before();
    const hold = (await takeHold(ctx, seen.id))!;
    refuseDecided(hold);
    const left = whole(hold.left_quantity);
    if (asked !== null && asked > left) throw { code: 'HOLD_HAS_LESS', params: { hold: hold.hold_number, left: inWords(left), item: item.code } };
    return { hold, left, quantity: asked ?? left };
  };
  return { seen, item, asked, note, today, inWords, takeGoods, decided: { decided_on: today, note, decided_by: ctx.user.id } };
};

/** What a decision has read, and how it takes the goods. */
export type Deciding = Awaited<ReturnType<typeof deciding>>;

/** The two that make the goods usable: rule 207 reserves them for the order they were bought for. */
export const goodAfterAll = async (input: Decision, ctx: OnHold) => {
  const begun = await deciding(ctx, input);
  if (begun.seen.operation) return decideOnPieces(ctx, 'good_after_all', begun);
  const { seen, today, takeGoods, decided } = begun;
  const promised = await promisedTo(ctx, seen);
  await createMissingBalances(ctx, [], promised.locks);
  return ctx.api.transaction(async () => {
    let inspection: AppRecord<'erp_inspection'> | null = null;
    const { hold, quantity } = await takeGoods(async () => {
      await promised.take();
      if (seen.inspection) inspection = await takeInspection(ctx, seen.inspection);
    });
    // Rule 219: on the hold and on the inspection that made it.
    const notOk = (of: { not_ok_quantity: number | null }) => ({ not_ok_quantity: fromWhole(whole(of.not_ok_quantity) - quantity) });
    const found = inspection as AppRecord<'erp_inspection'> | null;
    if (found) await ctx.api.object('erp_inspection').update({ id: found.id, ...notOk(found) });
    await takeOff(ctx, hold, quantity, notOk(hold));
    await postRows(ctx, { today, date: null, rows: [rowOf(hold, today, { held: -fromWhole(quantity) })], locks: promised.locks, check: async () => {
      await promised.reserve(fromWhole(quantity));
      await writeDecision(ctx, hold, { decision: 'good_after_all', quantity, ...decided });
    } });
  }, { require: true });
};

export const useAsIs = async (input: Decision, ctx: OnHold) => {
  const begun = await deciding(ctx, input);
  if (begun.seen.operation) return decideOnPieces(ctx, 'use_as_is', begun);
  const { seen, today, takeGoods, decided } = begun;
  const promised = await promisedTo(ctx, seen);
  await createMissingBalances(ctx, [], promised.locks);
  return ctx.api.transaction(async () => {
    const { hold, quantity } = await takeGoods(promised.take);
    await takeOff(ctx, hold, quantity);
    await postRows(ctx, { today, date: null, rows: [rowOf(hold, today, { held: -fromWhole(quantity) })], locks: promised.locks, check: async () => {
      await promised.reserve(fromWhole(quantity));
      await writeDecision(ctx, hold, { decision: 'use_as_is', quantity, ...decided });
    } });
  }, { require: true });
};

type Again = Decision & { plan?: string | null };
export const inspectAgain = async (input: Again, ctx: OnHold<Again>) => {
  const begun = await deciding(ctx, input);
  const { seen, today, takeGoods, decided } = begun;
  const first = seen.inspection ? await ctx.api.object('erp_inspection').findOne({ where: { id: seen.inspection } }) : null;
  const chosen = input.plan || first?.plan;
  if (!chosen) throw { code: 'INSPECTION_PLAN_MISSING', params: { hold: seen.hold_number } };
  const next: NewInspection = {
    async takePlan(hold) {
      const plan = await activePlan(ctx, chosen);
      if (plan.organization_id !== hold.organization_id) throw { code: 'DOCUMENT_NOT_FOUND' };
    },
    async make(hold, quantity) {
      const goods = { ...hold, customer: first?.customer };
      return (await makeInspections(ctx, [{ goods, quantity: fromWhole(quantity), kind: first?.kind || 'in_stock', plan: chosen, hold: hold.id }]))[0];
    },
  };
  if (seen.operation) return decideOnPieces(ctx, 'inspect_again', begun, next);
  return ctx.api.transaction(async () => {
    const { hold, quantity } = await takeGoods();
    await next.takePlan(hold);
    await takeOff(ctx, hold, quantity);
    const some = fromWhole(quantity);
    await postRows(ctx, { today, date: null, rows: [rowOf(hold, today, { held: -some, waiting: some })], check: async () => {
      const inspection = await next.make(hold, quantity);
      await writeDecision(ctx, hold, { decision: 'inspect_again', quantity, inspection, ...decided });
    } });
  }, { require: true });
};

export const scrapHeld = async (input: Decision, ctx: OnHold) => {
  const begun = await deciding(ctx, input);
  if (begun.seen.operation) return decideOnPieces(ctx, 'scrap', begun, undefined, takeReceived);
  const { seen, note, today, takeGoods, decided } = begun;
  // Only the lock row of an item with batches may be missing.
  if (seen.batch) await createMissingBalances(ctx, [rowOf(seen, today, { quantity: -1 })]);
  return ctx.api.transaction(async () => {
    const { hold, quantity } = await takeGoods();
    await takeOff(ctx, hold, quantity);
    const some = fromWhole(quantity);
    const row = rowOf(hold, today, { quantity: -some, held: -some, reason: 'scrap' });
    let answer = {};
    await postRows(ctx, { today, date: today, rows: [row], check: async () => {
      const issue = await ctx.api.object('erp_stock_movement').insert({
        status: 'posted', movement_type: 'issue', reason: 'scrap', movement_date: today, from_warehouse: hold.warehouse, note, last_line_number: 1,
      });
      const line = await ctx.api.object('erp_stock_movement_line').insert({
        stock_movement: issue.id, line_number: 1, item: hold.item, batch: hold.batch, quantity: some, unit: hold.unit!, base_units_per_unit: 1, base_quantity: some, hold: hold.id,
      });
      row.source = { object: 'erp_stock_movement', record: issue.id, document_number: issue.movement_number!, line: line.id, line_number: 1 };
      await writeDecision(ctx, hold, {
        decision: 'scrap', quantity, ...decided, document_object: 'erp_stock_movement', document_record: issue.id, document_number: issue.movement_number,
      });
      answer = { id: issue.id, movement_number: issue.movement_number };
    } });
    return answer;
  }, { require: true });
};

type Return = Decision & { supplier?: string | null; replacement?: boolean | null };
/**
 * The draft holds nothing, and Post checks it again. What drafts for the hold have on them already is not offered once more, and two who press at once wait for each other at the hold.
 * The decision is written when the draft is posted (rule 214).
 *
 * The receipt line may have less left than the hold, as after the reversal of a *Scrap*. Then only that can go back, and the refusal says what else can be done.
 */
export const returnToSupplier = async (input: Return, ctx: OnHold<Return>) => {
  const { seen, item, asked, note, today, inWords, takeGoods } = await deciding(ctx, input);
  if (seen.operation) throw { code: 'DECISION_NOT_FOR_PIECES', params: { hold: seen.hold_number } };
  const received = seen.source_object === 'erp_purchase_receipt' ? await ctx.api.object('erp_purchase_receipt_line').findOne({ where: { id: seen.source_line! } }) : null;
  const wanted = input.replacement === true;
  if (wanted && !received) throw { code: 'REPLACEMENT_NOT_POSSIBLE', params: { hold: seen.hold_number } };
  const supplier = received ? null : input.supplier || seen.supplier;
  if (!received) {
    if (!supplier) throw { code: 'SUPPLIER_MISSING', params: { hold: seen.hold_number } };
    const found = await ctx.api.object('erp_supplier').findOne({ where: { id: supplier } });
    if (found?.organization_id !== seen.organization_id) throw { code: 'DOCUMENT_NOT_FOUND' };
  }
  /** What drafts have of this hold, by their number. A person may have changed the quantity of a line since. */
  const onDrafts = async (hold: Hold) => {
    const drafted = new Map<string, number>();
    for (const [object, field, number] of [['erp_purchase_receipt', 'purchase_receipt', 'receipt_number'], ['erp_stock_movement', 'stock_movement', 'movement_number']]) {
      const lines = await rowsOf(ctx, object + '_line').find({ where: { hold: hold.id }, limit: 5000 });
      const drafts = await rowsById(ctx, object, lines.map((line) => line[field]), [number, 'status']);
      for (const line of lines.filter((one) => drafts.get(one[field])!.status === 'draft')) {
        const unit = line.unit === item.base_unit ? undefined : await ctx.api.object('erp_item_unit').findOne({ where: { item: item.id, unit: line.unit } });
        drafted.set(drafts.get(line[field])![number], whole(baseQuantity(line as { line_number: number; quantity: number; unit: string }, item, unit).base_quantity || 0));
      }
    }
    return drafted;
  };
  return ctx.api.transaction(async () => {
    const { hold, left } = await takeGoods();
    const drafted = await onDrafts(hold);
    const sum = [...drafted.values()].reduce((all, one) => all + one, 0);
    const returns = received ? await postedReturnsOf(ctx, GOODS.receipt, [received.id]) : [];
    const returned = returns.reduce((all, { base_quantity }) => all + whole(base_quantity), 0);
    const lineLeft = received ? Math.max(0, whole(received.base_quantity) - returned) : left;
    const offered = Math.max(0, Math.min(left, lineLeft) - sum);
    if (received && lineLeft < left && (!offered || (asked !== null && asked > offered))) throw { code: 'RECEIPT_LINE_HAS_LESS', ...(!lineLeft ? {} : { reason: sum ? 'drafts' : 'less' }), params: {
      hold: hold.hold_number, item: item.code, left: inWords(lineLeft), returned: inWords(returned), receipt_line: String(received.line_number), original: seen.source_document_number,
      returns: numbersOf(returns), drafted: inWords(sum), drafts: [...drafted.keys()].join(', '),
    } };
    if (sum && (!offered || (asked !== null && asked > offered))) throw { code: 'HOLD_HAS_LESS', reason: 'drafts', params: {
      hold: hold.hold_number, left: inWords(left), item: item.code, drafted: inWords(sum), drafts: [...drafted.keys()].join(', '),
    } };
    const quantity = fromWhole(asked ?? offered);
    const line = { line_number: 1, item: hold.item, batch: hold.batch, quantity, unit: hold.unit!, base_units_per_unit: 1, base_quantity: quantity, hold: hold.id };
    if (!received) {
      const issue = await ctx.api.object('erp_stock_movement').insert({
        movement_type: 'issue', reason: 'returned_to_supplier', movement_date: today, from_warehouse: hold.warehouse, supplier, note, last_line_number: 1,
      });
      await ctx.api.object('erp_stock_movement_line').insert({ ...line, stock_movement: issue.id });
      return { object: 'erp_stock_movement', id: issue.id, document_number: issue.movement_number };
    }
    const order_line = wanted ? await ctx.api.object('erp_purchase_order_line').findOne({ where: { id: received.order_line! } }) : null;
    const order = order_line && (await ctx.api.object('erp_purchase_order').findOne({ where: { id: order_line.purchase_order } }));
    const replaced = wanted && order!.status !== 'closed';
    const receipt = (await ctx.api.object('erp_purchase_receipt').findOne({ where: { id: seen.source_record! } }))!;
    const back = await ctx.api.object('erp_purchase_receipt').insert({
      kind: 'return', supplier: receipt.supplier, warehouse: hold.warehouse!, receipt_date: today, note, last_line_number: 1,
    });
    await ctx.api.object('erp_purchase_receipt_line').insert({
      ...line, purchase_receipt: back.id, order_line: received.order_line, base_unit: hold.unit, returned_line: received.id, replacement_wanted: replaced,
    });
    return {
      object: 'erp_purchase_receipt', id: back.id, document_number: back.receipt_number,
      ...(wanted && !replaced ? { outcome: 'without_replacement', order: order!.order_number } : {}),
    };
  }, { require: true });
};
