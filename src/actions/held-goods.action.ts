import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { BEYOND_STOCK } from '../posting/beyond-stock.js';
import { MOVING } from '../posting/moving.js';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { refusals, type RefusalCode } from '../posting/refusals.js';
import { ASKED, PICTURES_ASKED } from '../quality/asked.js';
import { HELD } from '../quality/held.js';
import { HOLDING } from '../quality/holding.js';
import { INSPECTING } from '../quality/inspecting.js';
import { QUALITY_LOCKS } from '../quality/locks.js';
import { USABLE_AGAIN } from '../quality/usable-again.js';
import { DECIDE_ON_PIECES } from '../quality/workshop/decisions.js';
import { GOODS, POSTED_RETURNS } from './post-goods.action.js';

const heldAs = (field: 'reason' | 'what_is_wrong' | 'pictures') => ({ field, objectOverride: 'erp_hold' });

/**
 * These bodies have the system's rights, so each checks for its caller that they may see the record, which the platform read as the caller for `ctx.record`, that they may do this,
 * and every record that a parameter names.
 */
const mayPress = (capability: 'erp_hold_goods' | 'erp_decide_on_held_goods') => `
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!callerMay('${capability}')) throw { code: 'NOT_ALLOWED' };
const today = dayOf(new Date());
const pressedOn = async (object) => {
  const row = await ctx.api.object(object).findOne({ where: { id: ctx.recordId } });
  if (!row) throw { code: 'DOCUMENT_NOT_FOUND' };
  return row;
};
/** What changes on the row of on hand. The ledger gets a row only when goods leave. */
const rowOf = ({ item, warehouse, batch, unit }, change) => ({ item, warehouse, batch, unit, quantity: 0, date: today, reason: 'other', source: {}, ...change });
`;

const HOLD_GOODS = `${mayPress('erp_hold_goods')}
const goods = await pressedOn('erp_stock_balance');
const item = await ctx.api.object('erp_item').findOne({ where: { id: goods.item } });
const quantity = fromWhole(quantityAsked(input.quantity, item));
const pictures = await picturesAsked(input.pictures);
return ctx.api.transaction(async () => {
  let hold;
  await postRows({ today, date: null, rows: [rowOf(goods, { held: quantity })], check: async () => {
    hold = await makeHold({ goods, quantity, reason: input.reason, what_is_wrong: input.what_is_wrong, pictures });
  } });
  // Rule 212: nobody's reservation is cut, and the answer says so.
  const beyond = await beyondStock(today, { item: goods.item, warehouse: goods.warehouse });
  return { ...hold, ...(beyond.length ? { outcome: 'reserved_beyond_stock' } : {}) };
}, { require: true });
`;

/** Rule 212. Whoever hands out goods puts aside what is broken at once. */
export const HoldGoods = defineAction({
  name: 'erp_hold_goods',
  label: 'Hold Goods',
  objectName: 'erp_stock_balance',
  icon: 'octagon-pause',
  type: 'script',
  order: 1,
  locations: ['record', 'record_row'],
  requiredPermissions: ['erp_hold_goods'],
  description: 'Nobody can use them from now on until a quality manager has decided about them.',
  submitText: 'Hold',
  params: [
    { name: 'quantity', label: 'Quantity', type: 'number', required: true, helpText: 'In the base unit, and no more than is usable here.' },
    { ...heldAs('reason'), required: true },
    heldAs('what_is_wrong'),
    { ...heldAs('pictures'), helpText: 'Take some or choose some, if they help.' },
  ],
  successMessage: 'The goods are held as {{ result.hold_number }}.',
  outcomeMessages: {
    reserved_beyond_stock: 'The goods are held as {{ result.hold_number }}. More of this item is reserved in this warehouse now than can be used, so not every order can be delivered in full.',
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Puts goods aside that are not OK: nobody can use them until a quality manager has decided about them. It is called on a row of what is on hand, which is one item in one warehouse and batch, and takes no more than is usable there. When it answers `reserved_beyond_stock`, more is reserved for orders there now than can be used.',
  },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'QUANTITY_NOT_POSSIBLE', 'PICTURE_NOT_FOUND', 'HOLD_REASON_NOT_POSSIBLE', ...POSTING_REFUSALS),
  body: postingBody(ASKED + PICTURES_ASKED + HOLDING + BEYOND_STOCK + HOLD_GOODS),
});

/**
 * Rule 213, what every decision begins with. What the goods came with is taken first, so that nobody reverses it meanwhile, then what `before` takes, then the hold. ⛔ In this
 * order (`QUALITY_LOCKS`).
 */
const DECIDE = `${mayPress('erp_decide_on_held_goods')}
const seen = await pressedOn('erp_hold');
const item = await ctx.api.object('erp_item').findOne({ where: { id: seen.item } });
const asked = input.quantity == null || input.quantity === '' ? null : quantityAsked(input.quantity, item);
const note = (input.note || '').trim() || null;
const inWords = (count) => inDecimals(count, Number(item.decimals));
const takeGoods = async (before) => {
  const source = await takeSource(seen);
  if (seen.source_record && source?.status !== 'posted') throw { code: 'HOLD_CLOSED', reason: 'cancelled', params: { hold: seen.hold_number } };
  if (before) await before();
  const hold = await takeHold(seen.id);
  if (hold.status !== 'open') throw { code: 'HOLD_CLOSED', ...(hold.status === 'cancelled' ? { reason: 'cancelled' } : {}), params: { hold: hold.hold_number } };
  const left = whole(hold.left_quantity);
  if (asked > left) throw { code: 'HOLD_HAS_LESS', params: { hold: hold.hold_number, left: inWords(left), item: item.code } };
  return { hold, left, quantity: asked ?? left };
};
const decided = { decided_on: today, note, decided_by: ctx.user.id };
${DECIDE_ON_PIECES}`;
const DECIDE_REFUSALS = ['DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'QUANTITY_NOT_POSSIBLE', 'HOLD_CLOSED', 'HOLD_HAS_LESS', 'NOT_BUILT_YET', ...POSTING_REFUSALS] satisfies RefusalCode[];

/** The two that make the goods usable: rule 207 reserves them for the order they were bought for. */
const usableAgain = (decision: 'good_after_all' | 'use_as_is') => postingBody(`${MOVING}${QUALITY_LOCKS}${ASKED}${HELD}${USABLE_AGAIN}${DECIDE}
if (seen.operation) return decideOnPieces('${decision}');
const promised = await promisedTo(seen);
await createMissingBalances([], promised.locks);
return ctx.api.transaction(async () => {
${decision === 'good_after_all' ? `  let inspection;
  const { hold, quantity } = await takeGoods(async () => {
    await promised.take();
    if (seen.inspection) inspection = await takeInspection(seen.inspection);
  });
  // Rule 219: on the hold and on the inspection that made it.
  const notOk = (of) => ({ not_ok_quantity: fromWhole(whole(of.not_ok_quantity) - quantity) });
  if (inspection) await ctx.api.object('erp_inspection').update({ id: inspection.id, ...notOk(inspection) });
  await takeOff(hold, quantity, notOk(hold));` : `  const { hold, quantity } = await takeGoods(promised.take);
  await takeOff(hold, quantity);`}
  await postRows({ today, date: null, rows: [rowOf(hold, { held: -fromWhole(quantity) })], locks: promised.locks, check: async () => {
    await promised.reserve(fromWhole(quantity));
    await writeDecision(hold, { decision: '${decision}', quantity, ...decided });
  } });
}, { require: true });
`);

const INSPECT_AGAIN = `${DECIDE}
if (seen.operation) return decideOnPieces('inspect_again');
const first = seen.inspection && (await ctx.api.object('erp_inspection').findOne({ where: { id: seen.inspection } }));
const chosen = input.plan || first?.plan;
if (!chosen) throw { code: 'INSPECTION_PLAN_MISSING', params: { hold: seen.hold_number } };
return ctx.api.transaction(async () => {
  const { hold, quantity } = await takeGoods();
  const plan = await activePlan(chosen);
  if (plan.organization_id !== hold.organization_id) throw { code: 'DOCUMENT_NOT_FOUND' };
  await takeOff(hold, quantity);
  const some = fromWhole(quantity);
  await postRows({ today, date: null, rows: [rowOf(hold, { held: -some, waiting: some })], check: async () => {
    const [inspection] = await makeInspections([
      { goods: { ...hold, customer: first?.customer }, quantity: some, kind: first?.kind || 'in_stock', plan: plan.id, hold: hold.id },
    ]);
    await writeDecision(hold, { decision: 'inspect_again', quantity, inspection, ...decided });
  } });
}, { require: true });
`;

const SCRAP = `${DECIDE}
if (seen.operation) return decideOnPieces('scrap');
// Only the lock row of an item with batches may be missing.
if (seen.batch) await createMissingBalances([rowOf(seen, { quantity: -1 })]);
return ctx.api.transaction(async () => {
  const { hold, quantity } = await takeGoods();
  await takeOff(hold, quantity);
  const some = fromWhole(quantity);
  const row = rowOf(hold, { quantity: -some, held: -some, reason: 'scrap' });
  let issue;
  await postRows({ today, date: today, rows: [row], check: async () => {
    issue = await ctx.api.object('erp_stock_movement').insert({
      status: 'posted', movement_type: 'issue', reason: 'scrap', movement_date: today, from_warehouse: hold.warehouse, note, last_line_number: 1,
    });
    const line = await ctx.api.object('erp_stock_movement_line').insert({
      stock_movement: issue.id, line_number: 1, item: hold.item, batch: hold.batch, quantity: some, unit: hold.unit, base_units_per_unit: 1, base_quantity: some, hold: hold.id,
    });
    const document = { object: 'erp_stock_movement', record: issue.id, document_number: issue.movement_number };
    row.source = { ...document, line: line.id, line_number: 1 };
    await writeDecision(hold, { decision: 'scrap', quantity, ...decided, document_object: document.object, document_record: issue.id, document_number: issue.movement_number });
  } });
  return { id: issue.id, movement_number: issue.movement_number };
}, { require: true });
`;

/**
 * The draft holds nothing, and Post checks it again. What drafts for the hold have on them already is not offered once more, and two who press at once wait for each other at the hold.
 * The decision is written when the draft is posted (rule 214).
 *
 * The receipt line may have less left than the hold, as after the reversal of a *Scrap*. Then only that can go back, and the refusal says what else can be done.
 */
const RETURN = `${DECIDE}
if (seen.operation) throw { code: 'DECISION_NOT_FOR_PIECES', params: { hold: seen.hold_number } };
const DOC = ${JSON.stringify(GOODS.receipt)};
const Line = ctx.api.object(DOC.object + '_line');
${POSTED_RETURNS}
const received = seen.source_object === 'erp_purchase_receipt' && (await ctx.api.object('erp_purchase_receipt_line').findOne({ where: { id: seen.source_line } }));
const wanted = input.replacement === true;
if (wanted && !received) throw { code: 'REPLACEMENT_NOT_POSSIBLE', params: { hold: seen.hold_number } };
const supplier = !received && (input.supplier || seen.supplier);
if (!received) {
  if (!supplier) throw { code: 'SUPPLIER_MISSING', params: { hold: seen.hold_number } };
  const { organization_id } = (await ctx.api.object('erp_supplier').findOne({ where: { id: supplier } })) || {};
  if (organization_id !== seen.organization_id) throw { code: 'DOCUMENT_NOT_FOUND' };
}
/** What drafts have of this hold, by their number. A person may have changed the quantity of a line since. */
const onDrafts = async (hold) => {
  const drafted = new Map();
  for (const [object, field, number] of [['erp_purchase_receipt', 'purchase_receipt', 'receipt_number'], ['erp_stock_movement', 'stock_movement', 'movement_number']]) {
    const lines = await ctx.api.object(object + '_line').find({ where: { hold: hold.id }, limit: 5000 });
    const drafts = await byId(object, lines.map((line) => line[field]), [number, 'status']);
    for (const line of lines.filter((one) => drafts.get(one[field]).status === 'draft')) {
      const unit = line.unit === item.base_unit ? undefined : await ctx.api.object('erp_item_unit').findOne({ where: { item: item.id, unit: line.unit } });
      drafted.set(drafts.get(line[field])[number], whole(baseQuantity(line, item, unit).base_quantity || 0));
    }
  }
  return drafted;
};
return ctx.api.transaction(async () => {
  const { hold, left } = await takeGoods();
  const drafted = await onDrafts(hold);
  const sum = [...drafted.values()].reduce((all, one) => all + one, 0);
  const returns = received ? await postedReturnsOf([received.id]) : [];
  const returned = returns.reduce((all, { base_quantity }) => all + whole(base_quantity), 0);
  const lineLeft = received ? Math.max(0, whole(received.base_quantity) - returned) : left;
  const offered = Math.max(0, Math.min(left, lineLeft) - sum);
  if (lineLeft < left && (!offered || asked > offered)) throw { code: 'RECEIPT_LINE_HAS_LESS', ...(!lineLeft ? {} : { reason: sum ? 'drafts' : 'less' }), params: {
    hold: hold.hold_number, item: item.code, left: inWords(lineLeft), returned: inWords(returned), receipt_line: String(received.line_number), original: seen.source_document_number,
    returns: numbersOfReturns(returns), drafted: inWords(sum), drafts: [...drafted.keys()].join(', '),
  } };
  if (sum && (!offered || asked > offered)) throw { code: 'HOLD_HAS_LESS', reason: 'drafts', params: {
    hold: hold.hold_number, left: inWords(left), item: item.code, drafted: inWords(sum), drafts: [...drafted.keys()].join(', '),
  } };
  const quantity = fromWhole(asked ?? offered);
  const line = { line_number: 1, item: hold.item, batch: hold.batch, quantity, unit: hold.unit, base_units_per_unit: 1, base_quantity: quantity, hold: hold.id };
  if (!received) {
    const issue = await ctx.api.object('erp_stock_movement').insert({
      movement_type: 'issue', reason: 'returned_to_supplier', movement_date: today, from_warehouse: hold.warehouse, supplier, note, last_line_number: 1,
    });
    await ctx.api.object('erp_stock_movement_line').insert({ ...line, stock_movement: issue.id });
    return { object: 'erp_stock_movement', id: issue.id, document_number: issue.movement_number };
  }
  const order_line = wanted && (await ctx.api.object('erp_purchase_order_line').findOne({ where: { id: received.order_line } }));
  const order = order_line && (await ctx.api.object('erp_purchase_order').findOne({ where: { id: order_line.purchase_order } }));
  const replaced = wanted && order.status !== 'closed';
  const receipt = await ctx.api.object('erp_purchase_receipt').findOne({ where: { id: seen.source_record } });
  const back = await ctx.api.object('erp_purchase_receipt').insert({
    kind: 'return', supplier: receipt.supplier, warehouse: hold.warehouse, receipt_date: today, note, last_line_number: 1,
  });
  await ctx.api.object('erp_purchase_receipt_line').insert({
    ...line, purchase_receipt: back.id, order_line: received.order_line, base_unit: hold.unit, returned_line: received.id, replacement_wanted: replaced,
  });
  return {
    object: 'erp_purchase_receipt', id: back.id, document_number: back.receipt_number,
    ...(wanted && !replaced ? { outcome: 'without_replacement', order: order.order_number } : {}),
  };
}, { require: true });
`;

const quantity = { name: 'quantity', label: 'Quantity', type: 'number' as const, helpText: 'In the base unit. Leave empty for all that is left.' };
const note = { field: 'note', objectOverride: 'erp_hold_decision', label: 'Note' };

/** Rule 213: what all decisions have in common. ⛔ None is for an AI agent. */
const decision = {
  objectName: 'erp_hold',
  type: 'script' as const,
  locations: ['record' as const],
  requiredPermissions: ['erp_decide_on_held_goods'],
  visible: P`record.status == 'open'`,
  submitText: 'Decide',
  refreshAfter: true,
};

export const HeldGoodsGoodAfterAll = defineAction({
  name: 'erp_held_goods_good_after_all',
  label: 'Good after All',
  icon: 'thumbs-up',
  order: 1,
  description: 'The goods were right. They can be used from now on, and do not count against the supplier.',
  params: [quantity, note],
  successMessage: 'The decision is on {{ record.hold_number }}.',
  refusals: refusals(...DECIDE_REFUSALS),
  body: usableAgain('good_after_all'),
  ...decision,
});

export const HeldGoodsUseAsIs = defineAction({
  name: 'erp_held_goods_use_as_is',
  label: 'Use as Is',
  icon: 'check',
  order: 2,
  description: 'The goods are not right, and are accepted all the same. They can be used from now on.',
  params: [quantity, { ...note, label: 'Why', required: true }],
  successMessage: 'The decision is on {{ record.hold_number }}.',
  refusals: refusals(...DECIDE_REFUSALS),
  body: usableAgain('use_as_is'),
  ...decision,
});

export const HeldGoodsInspectAgain = defineAction({
  name: 'erp_held_goods_inspect_again',
  label: 'Inspect Again',
  icon: 'search-check',
  order: 3,
  description: 'For goods that were repaired or sorted. They wait for a new inspection.',
  params: [quantity, { field: 'plan', objectOverride: 'erp_inspection', required: false, helpText: 'Leave empty for the plan they were inspected by.' }, note],
  successMessage: 'The goods of {{ record.hold_number }} wait for a new inspection.',
  refusals: refusals(...DECIDE_REFUSALS, 'INSPECTION_PLAN_MISSING', 'INSPECTION_PLAN_INACTIVE'),
  body: postingBody(QUALITY_LOCKS + ASKED + HELD + INSPECTING + INSPECT_AGAIN),
  ...decision,
});

export const HeldGoodsScrap = defineAction({
  name: 'erp_held_goods_scrap',
  label: 'Scrap',
  icon: 'trash-2',
  order: 4,
  description: 'An issue with the reason Scrap is posted at once, dated today.',
  params: [quantity, note],
  successMessage: 'The goods of {{ record.hold_number }} are scrapped with {{ result.movement_number }}.',
  refusals: refusals(...DECIDE_REFUSALS),
  body: postingBody(QUALITY_LOCKS + ASKED + HELD + SCRAP),
  ...decision,
});

export const HeldGoodsReturnToSupplier = defineAction({
  name: 'erp_held_goods_return_to_supplier',
  label: 'Return to Supplier',
  icon: 'undo-2',
  order: 5,
  description: 'Makes a draft. The goods are held until it is posted.',
  params: [
    { ...quantity, helpText: 'In the base unit. Leave empty for all that is left and not on a draft yet.' },
    // A parameter cannot be shown or hidden by what the record says, so each says what it is for.
    {
      name: 'supplier', label: 'Supplier', type: 'lookup', reference: 'erp_supplier',
      helpText: 'Leave empty for the supplier they came from. Goods that came for a purchase order always go back to the supplier of the order.',
    },
    { name: 'replacement', label: 'A Replacement Is Wanted', type: 'boolean', defaultValue: false, helpText: 'Only for goods that came for a purchase order: they are open on the order again.' },
    note,
  ],
  successMessage: '{{ result.document_number }} is a draft.',
  outcomeMessages: { without_replacement: '{{ result.document_number }} is a draft without a replacement, because {{ result.order }} is closed.' },
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/${result.object}/record/${result.id}' },
  refusals: refusals(...DECIDE_REFUSALS, 'SUPPLIER_MISSING', 'REPLACEMENT_NOT_POSSIBLE', 'RECEIPT_LINE_HAS_LESS', 'DECISION_NOT_FOR_PIECES'),
  body: postingBody(QUALITY_LOCKS + ASKED + HELD + RETURN),
  ...decision,
  visible: P`record.status == 'open' && record.kind == 'goods'`,
});
