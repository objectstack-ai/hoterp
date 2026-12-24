import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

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
  visible: P`record.on_hand > 0`,
  description: 'Nobody can use them from now on until a quality manager has decided about them.',
  submitText: 'Hold',
  params: [
    { name: 'quantity', label: 'Quantity', type: 'number', required: true, helpText: 'In the base unit, and no more than is usable here.' },
    heldAs('reason'),
    heldAs('what_is_wrong'),
    { ...heldAs('pictures'), helpText: 'Take some or choose some, if they help.' },
  ],
  successMessage: 'The goods are held.',
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Puts goods aside that are not OK: nobody can use them until a quality manager has decided about them. It is called on a row of what is on hand, which is one item in one warehouse and batch, and takes no more than is usable there.',
  },
  ...notBuiltYet(['erp_hold_goods']),
});

const quantity = { name: 'quantity', label: 'Quantity', type: 'number' as const, helpText: 'In the base unit. Leave empty for all that is left.' };
const note = { name: 'note', label: 'Note', type: 'textarea' as const };

/** Rule 213: what all decisions have in common. ⛔ None is for an AI agent. */
const decision = {
  objectName: 'erp_hold',
  type: 'script' as const,
  locations: ['record' as const],
  requiredPermissions: ['erp_decide_on_held_goods'],
  visible: P`record.status == 'open'`,
  submitText: 'Decide',
  refreshAfter: true,
  ...notBuiltYet(['erp_decide_on_held_goods']),
};

export const HeldGoodsGoodAfterAll = defineAction({
  name: 'erp_held_goods_good_after_all',
  label: 'Good after All',
  icon: 'thumbs-up',
  order: 1,
  description: 'The goods were right. They can be used from now on, and do not count against the supplier.',
  params: [quantity, note],
  successMessage: 'The decision is on {{ record.hold_number }}.',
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
  ...decision,
});

export const HeldGoodsScrap = defineAction({
  name: 'erp_held_goods_scrap',
  label: 'Scrap',
  icon: 'trash-2',
  order: 4,
  description: 'An issue with the reason Scrap is posted at once, dated today.',
  params: [quantity, note],
  successMessage: 'The goods of {{ record.hold_number }} are scrapped.',
  ...decision,
});

export const HeldGoodsReturnToSupplier = defineAction({
  name: 'erp_held_goods_return_to_supplier',
  label: 'Return to Supplier',
  icon: 'undo-2',
  order: 5,
  description: 'Makes a draft. The goods are held until it is posted.',
  params: [
    quantity,
    { name: 'supplier', label: 'Supplier', type: 'lookup', reference: 'erp_supplier', helpText: 'Leave empty for the supplier they came from.' },
    { name: 'replacement', label: 'A Replacement Is Wanted', type: 'boolean', defaultValue: false, helpText: 'Only for goods that came with a receipt for an order.' },
    note,
  ],
  successMessage: 'The draft is on {{ record.hold_number }}.',
  ...decision,
});
