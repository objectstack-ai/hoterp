import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { RETURNED_PIECES, RETURNED_PIECES_REFUSALS } from '../outside/receiving.js';
import { ORDERS } from '../posting/orders.js';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';
import { LEFT_BEHIND } from '../quality/left-behind.js';
import { GOODS_DOCUMENT, type GoodsKind } from './post-goods.action.js';

/**
 * Makes the draft of a return: rule 38 of docs/stages/02/design.md. It has every line of a posted receipt or delivery of which something has not come
 * back yet, without the services. Of a receipt it leaves out what waits or is held: that goes back only from its hold (rule 213 of
 * docs/stages/06-quality/design.md). A person takes off what stays and lowers quantities. Whether a replacement is wanted is asked once for all lines, and
 * changed on the page of a single one. A line whose order is closed gets none, and the answer names it. Post checks all of it again, so this holds
 * nothing, and two people who press at once get two drafts.
 *
 * A quantity is written in the line's unit as rule 36 has it: when the unit still holds what it held, and the quantity comes out in it. The lines come
 * numbered and with their base quantity, so the line hook passes them by.
 *
 * The body has the system's rights, so it checks for the caller that they may see the document, which the platform read as the caller for
 * `ctx.record`, and that they may enter such documents.
 */
const makeReturn = (kind: GoodsKind, capability: string) => `${GOODS_DOCUMENT(kind)}
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!callerMay('${capability}')) throw { code: 'NOT_ALLOWED' };

return ctx.api.transaction(async () => {
  const original = await Document.findOne({ where: { id } });
  if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
  const document = original[DOC.number];
  if (original.status !== 'posted' || original.kind === 'return') throw { code: 'NOTHING_TO_RETURN', reason: 'not_posted', params: { document } };

  const lines = await Line.find({ where: { [DOC.field]: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 500 });
  const items = await byId('erp_item', lines.map((line) => line.item), ['code', 'kind']);
  const goods = lines.filter((line) => items.get(line.item).kind !== 'service');
  if (!goods.length) {${kind === 'receipt' ? `
    const named = await byId('erp_purchase_order_line', lines.map((line) => line.order_line));
    for (const line of lines) refusePiecesReturned(line, named.get(line.order_line), items.get(line.item));` : ''}
    throw { code: 'NOTHING_TO_RETURN', reason: 'services', params: { document } };
  }
  const back = new Map();
  for (const { returned_line, base_quantity } of await postedReturnsOf(goods.map((line) => line.id)))
    back.set(returned_line, (back.get(returned_line) || 0) + whole(base_quantity));
  let left = goods.map((line) => ({ line, quantity: whole(line.base_quantity) - (back.get(line.id) || 0) })).filter(({ quantity }) => quantity > 0);
  if (!left.length) throw { code: 'NOTHING_TO_RETURN', params: { document } };
${kind === 'receipt' ? `  const behind = await leftBehind(left.map(({ line }) => line));
  if (behind.size) {
    for (const one of left) {
      const { waiting = 0, held = 0 } = behind.get(one.line.id) || {};
      one.quantity -= waiting + held;
    }
    left = left.filter(({ quantity }) => quantity > 0);
    if (!left.length) {
      const { inspections, holds, ask } = await blockersOf({ warehouse: original.warehouse, source_record: id });
      throw { code: 'NOTHING_TO_RETURN', reason: waitsOrHeld({ waiting: inspections, held: holds }), params: { document, inspections, holds, ask } };
    }
  }
` : ''}
  const units = new Map();
  const inOtherUnits = left.filter(({ line }) => line.unit !== line.base_unit).map(({ line }) => line.item);
  for (const some of inChunks([...new Set(inOtherUnits)], 100))
    for (const unit of await ctx.api.object('erp_item_unit').find({ where: { item: { $in: some } }, limit: 5000 }))
      units.set(unit.item + '|' + unit.unit, whole(unit.base_units_per_unit));
  const written = ({ item, unit, base_unit, quantity, base_quantity, base_units_per_unit }, count) => {
    const holds = whole(base_units_per_unit);
    if (unit !== base_unit && units.get(item + '|' + unit) === holds) {
      if (count === whole(base_quantity)) return { quantity, unit, base_units_per_unit };
      // More than a number holds exactly, so it is counted in a BigInt.
      const product = BigInt(count) * 100000n;
      if (product % BigInt(holds) === 0n) return { quantity: fromWhole(Number(product / BigInt(holds))), unit, base_units_per_unit };
    }
    return { quantity: fromWhole(count), unit: base_unit, base_units_per_unit: 1 };
  };

  const wanted = ctx.input?.replacement_wanted === true;
  const ordered = wanted ? await byId(DOC.order + '_line', left.map(({ line }) => line.order_line), [DOC.order_field]) : new Map();
  const orders = await byId(DOC.order, [...ordered.values()].map((line) => line[DOC.order_field]), ['status']);
  const mayReplace = ({ order_line }) => wanted && orders.get(ordered.get(order_line)[DOC.order_field]).status !== 'closed';

  const kept = Object.fromEntries([DOC.party, 'warehouse'${kind === 'delivery' ? ", 'delivery_address'" : ''}].map((field) => [field, original[field]]));
  const made = await Document.insert({ ...kept, kind: 'return', last_line_number: left.length });
  const drafts = left.map(({ line, quantity }, i) => ({
    [DOC.field]: made.id, line_number: i + 1, order_line: line.order_line, item: line.item, batch: line.batch, base_unit: line.base_unit,
    ...written(line, quantity), base_quantity: fromWhole(quantity), returned_line: line.id, replacement_wanted: mayReplace(line),
  }));
  for (const some of inChunks(drafts, 100)) await Line.insert(some);
  const without = wanted ? drafts.filter((line) => !line.replacement_wanted).map((line) => line.line_number).join(', ') : '';
  return { id: made.id, [DOC.number]: made[DOC.number], ...(without ? { outcome: 'without_replacement', without } : {}) };
}, { require: true });
`;
const REPLACEMENT = [{
  name: 'replacement_wanted', label: 'Replacement Wanted', type: 'boolean' as const, defaultValue: false,
  helpText: 'The goods are open on the order again. This is for all lines. To change a single line, open it.',
}];
/**
 * Return itself refuses with DOCUMENT_NOT_FOUND, NOT_ALLOWED and NOTHING_TO_RETURN only. The platform asks for each code that is in the body, and the
 * texts it shares with Post have more.
 */
const returnOf = (kind: GoodsKind, capability: string) => ({
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'NOTHING_TO_RETURN', ...POSTING_REFUSALS, ...(kind === 'receipt' ? RETURNED_PIECES_REFUSALS : [])),
  body: postingBody(ORDERS + (kind === 'receipt' ? LEFT_BEHIND + RETURNED_PIECES : '') + makeReturn(kind, capability)),
});

export const ReturnDelivery = defineAction({
  name: 'erp_return_delivery',
  label: 'Return',
  objectName: 'erp_delivery',
  icon: 'corner-up-left',
  type: 'script',
  order: 4,
  locations: ['record'],
  requiredPermissions: ['erp_enter_deliveries'],
  visible: P`record.status == 'posted' && record.kind == 'delivery'`,
  description: 'Makes a draft return with everything that has not come back yet.',
  submitText: 'Return',
  params: REPLACEMENT,
  successMessage: '{{ result.delivery_number }} is a draft return.',
  outcomeMessages: {
    without_replacement: '{{ result.delivery_number }} is a draft return. These lines have no replacement, because their order is closed: {{ result.without }}.',
  },
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_delivery/record/${result.id}' },
  ...returnOf('delivery', 'erp_enter_deliveries'),
});

export const ReturnReceipt = defineAction({
  name: 'erp_return_receipt',
  label: 'Return',
  objectName: 'erp_purchase_receipt',
  icon: 'corner-up-left',
  type: 'script',
  order: 4,
  locations: ['record'],
  requiredPermissions: ['erp_enter_receipts'],
  visible: P`record.status == 'posted' && record.kind == 'receipt'`,
  description: 'Makes a draft return with everything that has not gone back yet, but for what waits for inspection or is held.',
  submitText: 'Return',
  params: REPLACEMENT,
  successMessage: '{{ result.receipt_number }} is a draft return.',
  outcomeMessages: {
    without_replacement: '{{ result.receipt_number }} is a draft return. These lines have no replacement, because their order is closed: {{ result.without }}.',
  },
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_purchase_receipt/record/${result.id}' },
  ...returnOf('receipt', 'erp_enter_receipts'),
});
