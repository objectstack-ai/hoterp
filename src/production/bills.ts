import { outsideOnBill } from '../outside/operations.js';
import { serviceNamed, TAKEN_BY_HAND } from '../outside/sending.js';
import { QUANTITIES } from '../posting/quantities.js';
import { UNIT_ENTERED } from '../posting/units-entered.js';
import { OPERATION_PLAN } from '../quality/workshop/plan-of-operation.js';

/**
 * Rules 101 to 103 of docs/stages/04/design.md: what the hooks of a bill of materials do besides rule 8, and what its two buttons share with them
 * (src/actions/bills-of-materials.action.ts). Source texts, because a body cannot import. The three `…AsSaved` go behind `draftOnly` and `lineOfDraft`
 * (src/posting/drafts.ts), and use what those leave. ⛔ Never copy them by hand.
 */

/**
 * Whoever gives a bill its version, or activates one, takes the item first, by a write that changes nothing (*Order of writes*). So two versions of one item
 * come one after the other.
 *
 * - `takeItem(id)` answers the item as it is once it is taken, and undefined when there is none.
 * - `nextVersion(item)`: the number after the highest that a bill of the item has.
 */
export const TAKE_ITEM = `
const takeItem = async (id) => {
  const Item = ctx.api.object('erp_item');
  for (let tries = 1; ; tries++) {
    const item = await Item.findOne({ where: { id } });
    if (!item) return undefined;
    // Read again: somebody may have changed something else of it while this one waited.
    if ((await Item.update({ code: item.code }, { multi: true, where: { id, code: item.code } })) === 1) return Item.findOne({ where: { id } });
    if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document: item.code } };
  }
};
const nextVersion = async (item) => {
  const [highest] = await ctx.api.object('erp_bill_of_materials').find({ where: { item, version: { $gt: 0 } }, orderBy: [{ field: 'version', order: 'desc' }], limit: 1 });
  return highest ? Number(highest.version) + 1 : 1;
};
`;

/**
 * Rule 101, for the hook as somebody saves and for the first Activate. Behind `QUANTITIES`. `madeRefusal(product, makes)`: why a bill cannot be for this, or
 * undefined.
 */
export const MADE_REFUSAL = `
const madeRefusal = (product, makes) => {
  if (product.kind === 'service') return { code: 'SERVICE_NOT_IN_STOCK', params: { item: product.code } };
  if (makes == null) return undefined; // the platform asks for it
  const decimals = Number(product.decimals);
  const params = { item: product.code, quantity: String(fromWhole(whole(makes))), decimals: String(decimals) };
  if (!(whole(makes) > 0)) return { code: 'MADE_QUANTITY_NOT_POSSIBLE', params };
  if (whole(makes) % 10 ** (5 - decimals) !== 0) return { code: 'MADE_QUANTITY_NOT_POSSIBLE', reason: decimals === 0 ? 'whole' : 'decimals', params };
  return undefined;
};
`;

/**
 * Rules 2 and 101, for the same two, behind `QUANTITIES`: `materialQuantity(line, item, unit)` answers as `baseQuantity` does, but a quantity that is not
 * whole gets the advice to write the bill for more pieces.
 */
export const MATERIAL_QUANTITY = `
const materialQuantity = (line, item, unit) => {
  const answer = baseQuantity(line, item, unit);
  const { code, reason, params } = answer.refusal ?? {};
  if (code !== 'NOT_WHOLE' && reason !== 'whole') return answer;
  return { refusal: { code: 'MATERIAL_NOT_WHOLE', params: { line: params.line, item: params.item, quantity: params.product ?? params.quantity } } };
};
`;

/**
 * Behind `draftOnly(BILL)`: the product's code and base unit on every save, and the version of a new bill. An action and the demo data bring a version.
 *
 * A draft that gets another product becomes the next version of that one. It does not take that item: it holds the bill already, and Activate takes them the
 * other way round. Should somebody make a version of the same item in that instant, the unique key refuses the second.
 */
export const billAsSaved = `${QUANTITIES}${MADE_REFUSAL}${TAKE_ITEM}
      // Activate and every line take the bill by a write of their own, which says nothing about the product.
      const saved = !before || (ctx.user && !ctx.session?.isSystem) || 'item' in ctx.input || 'makes' in ctx.input;
      if (ctx.event !== 'beforeDelete' && saved) {
        const bill = { ...before, ...ctx.input };
        const numbered = !before && bill.version == null;
        const product = bill.item && (numbered ? await takeItem(bill.item) : await ctx.api.object('erp_item').findOne({ where: { id: bill.item } }));
        if (product) { // the platform refuses an item that does not exist
          const refusal = madeRefusal(product, bill.makes);
          if (refusal) throw refusal;
          const other = before && bill.item !== before.item;
          const itself = other && (await ctx.api.object('erp_bill_of_materials_line').findOne({ where: { bill: id, item: bill.item } }));
          if (itself) throw { code: 'MATERIAL_IS_PRODUCT', params: { line: String(itself.line_number), item: product.code } };
          Object.assign(ctx.input, { item_code: product.code, base_unit: product.base_unit });
          if (numbered || other) ctx.input.version = await nextVersion(bill.item);
          if (!before && bill.status === 'active') ctx.input.active_key ??= bill.item; // the demo company has bills that are activated already
        }
      }
`;

/**
 * Behind `lineOfDraft(BILL)`: rule 101 with rules 1 and 2, the item's base unit, which is the unit of a line that names none, and how it is taken when the line
 * does not say. A unit that the item has lost stays on the line, and only the first Activate refuses it: until then nobody knows what it held. An item with
 * batches that is taken when reported is refused by Activate as well (rule 102).
 *
 * What the line comes to in the base unit is not kept before the first Activate, because until then a unit may hold something else.
 */
export const billLineAsSaved = `${QUANTITIES}${MATERIAL_QUANTITY}${UNIT_ENTERED}${TAKEN_BY_HAND}
      const item = ctx.event !== 'beforeDelete' && line.item ? await ctx.api.object('erp_item').findOne({ where: { id: line.item } }) : undefined;
      if (item) {
        const params = { line: String(line.line_number), item: item.code };
        if (item.kind === 'service') throw { code: 'SERVICE_NOT_IN_STOCK', reason: 'line', params };
        const bill = id && (await ctx.api.object('erp_bill_of_materials').findOne({ where: { id } }));
        if (bill && bill.item === item.id) throw { code: 'MATERIAL_IS_PRODUCT', params };
        line.unit ||= item.base_unit;
        await refuseUnitEntered(item);
        const unit = line.unit === item.base_unit ? undefined : await ctx.api.object('erp_item_unit').findOne({ where: { item: item.id, unit: line.unit } });
        if (line.quantity != null) { // the platform asks for it
          const { refusal } = materialQuantity(line, item, unit);
          if (refusal && refusal.code !== 'UNIT_NOT_OF_ITEM') throw refusal;
        }
        const byHand = !line.how_taken && (item.batch_tracked || (await takenByHand('erp_bill_of_materials_operation', line.operation)));
        Object.assign(ctx.input, { base_unit: item.base_unit, unit: line.unit, how_taken: line.how_taken || (byHand ? 'by_hand' : 'when_reported') });
      }
`;

/**
 * Behind `lineOfDraft(BILL_OPERATIONS)`: what makes one an outside operation (rule 271 of docs/stages/05/design.md), and that a plan which is set is an active one (rule 201 of
 * docs/stages/06-quality/design.md). What rule 101 says of one operation is on its fields, and what it says of all of them, such as two with one number and the mark of the last, is
 * for Activate. The platform refuses to delete one that a line names.
 */
export const billOperationAsSaved = OPERATION_PLAN + outsideOnBill + serviceNamed('erp_bill_of_materials_line');
