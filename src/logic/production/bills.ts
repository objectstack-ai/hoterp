import type { AppRecord, HookContext } from '@objectstack/spec/data';
import { asEntered, asSavedAgain, isByPerson, type Ctx } from '../context.js';
import { BILL, BILL_OPERATIONS, draftOnly, lineOfDraft, operationOfDraft } from '../drafts.js';
import { outsideOnBill } from '../outside/operations.js';
import { serviceNamedOnBill, takenByHand } from '../outside/sending.js';
import { baseQuantity, fromWhole, whole, type LineRefusal } from '../quantities.js';
import { getsPlan } from '../quality/workshop/plan-of-operation.js';
import { refuseUnitEntered } from '../units-entered.js';

type Item = AppRecord<'erp_item'>;

/**
 * Whoever gives a bill its version, or activates one, takes the item first, by a write that changes nothing (*Order of writes*). So two versions of one item
 * come one after the other. Answers the item as it is once it is taken, and undefined when there is none.
 */
export const takeItem = async (ctx: Ctx, id: string): Promise<Item | undefined> => {
  const Item = ctx.api.object('erp_item');
  for (let tries = 1; ; tries++) {
    const item = await Item.findOne({ where: { id } });
    if (!item) return undefined;
    // Read again: somebody may have changed something else of it while this one waited.
    if ((await Item.update({ code: item.code }, { multi: true, where: { id, code: item.code } })) === 1) return (await Item.findOne({ where: { id } }))!;
    if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document: item.code } };
  }
};

/** The number after the highest that a bill of the item has. */
export const nextVersion = async (ctx: Ctx, item: string) => {
  const [highest] = await ctx.api.object('erp_bill_of_materials').find({ where: { item, version: { $gt: 0 } }, orderBy: [{ field: 'version', order: 'desc' }], limit: 1 });
  return highest ? Number(highest.version) + 1 : 1;
};

/** Rule 101, for the hook as somebody saves and for the first Activate: why a bill cannot be for this, or undefined. */
export const madeRefusal = (product: Pick<Item, 'kind' | 'code' | 'decimals'>, makes: unknown): LineRefusal | undefined => {
  if (product.kind === 'service') return { code: 'SERVICE_NOT_IN_STOCK', params: { item: product.code } };
  if (makes == null) return undefined; // the platform asks for it
  const decimals = Number(product.decimals);
  const params = { item: product.code, quantity: String(fromWhole(whole(makes))), decimals: String(decimals) };
  if (!(whole(makes) > 0)) return { code: 'MADE_QUANTITY_NOT_POSSIBLE', params };
  if (whole(makes) % 10 ** (5 - decimals) !== 0) return { code: 'MADE_QUANTITY_NOT_POSSIBLE', reason: decimals === 0 ? 'whole' : 'decimals', params };
  return undefined;
};

/** Rules 2 and 101, for the same two: answers as `baseQuantity` does, but a quantity that is not whole gets the advice to write the bill for more pieces. */
export const materialQuantity = (...[line, item, unit]: Parameters<typeof baseQuantity>): ReturnType<typeof baseQuantity> => {
  const answer = baseQuantity(line, item, unit);
  if (!answer.refusal || (answer.refusal.code !== 'NOT_WHOLE' && answer.refusal.reason !== 'whole')) return answer;
  const { params } = answer.refusal;
  return { refusal: { code: 'MATERIAL_NOT_WHOLE', params: { line: params.line, item: params.item, quantity: params.product ?? params.quantity } } };
};

/**
 * A bill changes only while it is a draft. The product's code and base unit on every save, and the version of a new bill. An action and the demo data bring a version.
 *
 * A draft that gets another product becomes the next version of that one. It does not take that item: it holds the bill already, and Activate takes them the
 * other way round. Should somebody make a version of the same item in that instant, the unique key refuses the second.
 */
export const billSaved = async (ctx: HookContext<'erp_bill_of_materials', 'beforeInsert' | 'beforeUpdate' | 'beforeDelete'>) => {
  const { id, before } = await draftOnly(ctx, BILL);
  if (ctx.event === 'beforeDelete') return;
  const { input } = ctx;
  // Activate and every line take the bill by a write of their own, which says nothing about the product.
  if (before && !isByPerson(ctx) && !('item' in input) && !('makes' in input)) return;
  const bill = { ...before, ...input };
  const numbered = !before && bill.version == null;
  const product = bill.item && (numbered ? await takeItem(ctx, bill.item) : await ctx.api.object('erp_item').findOne({ where: { id: bill.item } }));
  if (!product) return; // the platform refuses an item that does not exist
  const refusal = madeRefusal(product, bill.makes);
  if (refusal) throw refusal;
  const other = before && bill.item !== before.item;
  const itself = other && (await ctx.api.object('erp_bill_of_materials_line').findOne({ where: { bill: id, item: bill.item } }));
  if (itself) throw { code: 'MATERIAL_IS_PRODUCT', params: { line: String(itself.line_number), item: product.code } };
  Object.assign(input, { item_code: product.code, base_unit: product.base_unit });
  if (numbered || other) input.version = await nextVersion(ctx, bill.item);
  if (!before && bill.status === 'active') input.active_key ??= bill.item; // the demo company has bills that are activated already
};

/**
 * A line changes only while its bill is a draft. Rule 101 with rules 1 and 2, the item's base unit, which is the unit of a line that names none, and how it is taken when the line
 * does not say. A unit that the item has lost stays on the line, and only the first Activate refuses it: until then nobody knows what it held. An item with
 * batches that is taken when reported is refused by Activate as well (rule 102).
 *
 * What the line comes to in the base unit is not kept before the first Activate, because until then a unit may hold something else.
 */
export const billLineSaved = async (ctx: HookContext<'erp_bill_of_materials_line', 'beforeInsert' | 'beforeUpdate' | 'beforeDelete'>) => {
  const taken = await lineOfDraft(ctx, BILL);
  if (!taken) return;
  const { line, id } = taken;
  const item = ctx.event !== 'beforeDelete' && line.item ? await ctx.api.object('erp_item').findOne({ where: { id: line.item } }) : undefined;
  if (!item) return;
  const params = { line: String(line.line_number), item: item.code };
  if (item.kind === 'service') throw { code: 'SERVICE_NOT_IN_STOCK', reason: 'line', params };
  const bill = id && (await ctx.api.object('erp_bill_of_materials').findOne({ where: { id } }));
  if (bill && bill.item === item.id) throw { code: 'MATERIAL_IS_PRODUCT', params };
  line.unit ||= item.base_unit;
  await refuseUnitEntered(ctx, line, item);
  const unit = line.unit === item.base_unit ? undefined : await ctx.api.object('erp_item_unit').findOne({ where: { item: item.id, unit: line.unit } });
  if (line.quantity != null) { // the platform asks for it
    const { refusal } = materialQuantity(line, item, unit);
    if (refusal && refusal.code !== 'UNIT_NOT_OF_ITEM') throw refusal;
  }
  const byHand = !line.how_taken && (item.batch_tracked || (await takenByHand(ctx, 'erp_bill_of_materials_operation', line.operation, id)));
  Object.assign(ctx.input, { base_unit: item.base_unit, unit: line.unit, how_taken: line.how_taken || (byHand ? 'by_hand' : 'when_reported') });
};

/**
 * An operation changes only while its bill is a draft, and what makes one an outside operation (rule 271 of docs/stages/05/design.md). A plan that is set is an active one (rule 201 of docs/stages/06-quality/design.md). What rule 101 says of one operation is
 * on its fields, and what it says of all of them, such as two with one number and the mark of the last, is for Activate. The platform refuses to delete one that a
 * line names.
 */
export const billOperationSaved = async (ctx: HookContext<'erp_bill_of_materials_operation', 'beforeInsert' | 'beforeUpdate' | 'beforeDelete'>) => {
  const taken = await operationOfDraft(ctx, BILL_OPERATIONS);
  if (!taken) return;
  await getsPlan(ctx, taken);
  outsideOnBill(ctx, taken.line);
  await serviceNamedOnBill(ctx, taken);
};

/** Rule 25a of docs/stages/01/design.md for a draft, a line and an operation that come back from the recycle bin: refused as if they were entered now, and then with the code and the base unit that the item has by now. */
export const billRefused = (ctx: HookContext<'erp_bill_of_materials', 'beforeRestore'>) => billSaved(asEntered(ctx));
export const billRestored = (ctx: HookContext<'erp_bill_of_materials', 'afterRestore'>) => asSavedAgain(ctx, billSaved);
export const billLineRestored = (ctx: HookContext<'erp_bill_of_materials_line', 'afterRestore'>) => asSavedAgain(ctx, billLineSaved);
export const billOperationRefused = (ctx: HookContext<'erp_bill_of_materials_operation', 'beforeRestore'>) => billOperationSaved(asEntered(ctx));
