import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { goodAfterAll, holdGoods, inspectAgain, returnToSupplier, scrapHeld, useAsIs } from '../logic/quality/held-goods.js';
import { SCRAPPED_LATER_REFUSALS } from '../outside/receiving.js';
import { POSTING_REFUSALS } from '../posting/posting.js';
import { refusals, type RefusalCode } from '../posting/refusals.js';
import { WORK_ORDER_REFUSALS } from '../production/work-orders.js';

const heldAs = (field: 'reason' | 'what_is_wrong' | 'pictures') => ({ field, objectOverride: 'erp_hold' });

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
  handlerReads: {
    last_stocktake: 'The posting routine reads and keeps it. The answer names no count, because goods that are held do not move.',
  },
  handler: holdGoods,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
export const DECIDE_REFUSALS = ['DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'QUANTITY_NOT_POSSIBLE', 'HOLD_CLOSED', 'HOLD_HAS_LESS', ...POSTING_REFUSALS] satisfies RefusalCode[];
/** The four that are for pieces at an operation too, whose order has to be released (rule 211). */
const DECIDE_PIECES_REFUSALS = [...DECIDE_REFUSALS, ...WORK_ORDER_REFUSALS] satisfies RefusalCode[];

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
  description: 'The goods were right. They can be used from now on, and do not count against the supplier. Pieces go on to the next operation, or into stock.',
  params: [quantity, note],
  successMessage: 'The decision is on {{ record.hold_number }}.',
  refusals: refusals(...DECIDE_PIECES_REFUSALS),
  handler: goodAfterAll,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
  ...decision,
});

export const HeldGoodsUseAsIs = defineAction({
  name: 'erp_held_goods_use_as_is',
  label: 'Use as Is',
  icon: 'check',
  order: 2,
  description: 'The goods are not right, and are accepted all the same. They can be used from now on. Pieces go on to the next operation, or into stock.',
  params: [quantity, { ...note, label: 'Why', required: true }],
  successMessage: 'The decision is on {{ record.hold_number }}.',
  refusals: refusals(...DECIDE_PIECES_REFUSALS),
  handler: useAsIs,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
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
  refusals: refusals(...DECIDE_PIECES_REFUSALS, 'INSPECTION_PLAN_MISSING', 'INSPECTION_PLAN_INACTIVE'),
  handler: inspectAgain,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
  ...decision,
});

export const HeldGoodsScrap = defineAction({
  name: 'erp_held_goods_scrap',
  label: 'Scrap',
  icon: 'trash-2',
  order: 4,
  description: 'An issue with the reason Scrap is posted at once, dated today. Pieces at an operation are in no stock: they count as scrapped there, and can be made again.',
  params: [quantity, note],
  successMessage: 'The goods of {{ record.hold_number }} are scrapped with {{ result.movement_number }}.',
  outcomeMessages: { pieces: 'The pieces of {{ record.hold_number }} are scrapped, and can be made again.' },
  refusals: refusals(...DECIDE_PIECES_REFUSALS, ...SCRAPPED_LATER_REFUSALS),
  handler: scrapHeld,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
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
  handler: returnToSupplier,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
  ...decision,
  visible: P`record.status == 'open' && record.kind == 'goods'`,
});
