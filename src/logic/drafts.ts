import type { CAN_WAIT } from './approvals/waiting.js';
import { isByPerson, rowsOf, type LineHook } from './context.js';
import { refuseUnitEntered } from './units-entered.js';

/**
 * Rule 8 of docs/stages/01/design.md for the documents of stages 2 to 4: an order, a receipt or a delivery, a bill, a payment, a bill of materials, a work order or an issue changes only while it is
 * a draft, and so do its lines. For the hooks.
 *
 * Every change writes to the document first, on condition that it is still a draft. That write waits for an action under way, and because
 * it is in one transaction with the change, the action waits for the change (docs/stages/02/design.md, *Order of writes*). ⛔ So whatever
 * a card adds to one of these hooks comes after `draftOnly` or `lineOfDraft`, also what reads the other lines for the total of the order. How it was
 * measured: docs/stages/01/trials.md.
 *
 * What an action writes passes: it has taken the document by itself. The hook has to run as the system, because the status is read-only for a person.
 */
interface GuardedDocument {
  /** The object of the document, such as `erp_sales_order`, and the field with its number. */
  object: string;
  number: string;
  /** What is thrown when someone was faster: `JUST_POSTED`, or a refusal of its own for a document that is not posted. It names the `number`. */
  refusal: 'JUST_POSTED' | 'ORDER_JUST_CHANGED' | 'REQUEST_JUST_CHANGED' | 'BILL_JUST_ACTIVATED' | 'WORK_ORDER_JUST_CHANGED' | 'BLANKET_JUST_CHANGED';
}
interface GuardedLines extends GuardedDocument {
  /** The field of the line for its document. */
  field: string;
  /** The reason of `LINE_STAYS` and `LINE_WITHOUT_DOCUMENT`: what the document is called. */
  called: 'order' | 'delivery' | 'receipt' | 'request' | 'bill' | 'work_order' | 'issue' | 'sales_bill' | 'payment' | 'cost_entry' | 'blanket_order' | 'conversion';
  /** The object of the lines, where it is not `${object}_line`. */
  lines?: string;
}

/** `CAN_WAIT` for a document that can wait for an approval (docs/stages/07/design.md, part 7C). The hooks of the others would have to declare its refusal. */
type Waits = typeof CAN_WAIT;

/**
 * For the hook of the document itself, before update and delete. Answers `id`: the id of the document, or undefined for a new one. And `before`: the
 * document as it is now. ⛔ Whatever comes after this takes that and not `ctx.previous`, which was read before the wait.
 */
export const draftOnly = async (ctx: LineHook, { object, number, refusal }: GuardedDocument, waits?: Waits): Promise<{ id?: string; before: any }> => {
  const id = ctx.previous?.id;
  if (!id || !isByPerson(ctx)) return { id, before: ctx.previous };
  const drafts = await rowsOf(ctx, object).update({ status: 'draft' }, { multi: true, where: { id, status: 'draft' } });
  if (drafts !== 1) throw { code: refusal, params: { document: ctx.previous[number] } };
  const before = (await rowsOf(ctx, object).findOne({ where: { id } })) || ctx.previous;
  if (waits && ctx.event !== 'beforeDelete') {
    await waits.refuse(ctx, object, before, number);
    Object.assign(ctx.input, waits.changedBy(ctx, before));
  }
  return { id, before };
};

/** What `lineOfDraft` answers. */
export interface LineOfDraft {
  /** The line as it will be. */
  line: any;
  byPerson: boolean;
  /** Its document. */
  id: string;
  /** The line as it is now, undefined for a new one. ⛔ Take it and not `ctx.previous`, which was read before the wait: somebody else may have given the line another item since. */
  before: any;
}

/** What `lineOfDraft` does. `giveNumber` gets the number of a new line. Without it the line has none. */
const takeLine = async (
  ctx: LineHook, { object, number, refusal, field, called, lines = `${object}_line` }: GuardedLines, giveNumber?: (line: any, last: number) => void, waits?: Waits,
): Promise<LineOfDraft | undefined> => {
  if (ctx.referentialFieldClear) return undefined;
  const line = { ...ctx.previous, ...ctx.input };
  const byPerson = isByPerson(ctx);
  const id = line[field];
  if (ctx.previous && id !== ctx.previous[field]) throw { code: 'LINE_STAYS', reason: called };
  const joins = !ctx.previous;
  if (joins && !id) throw { code: 'LINE_WITHOUT_DOCUMENT', reason: called };
  let note: ((before: any) => Promise<void>) | undefined;
  for (let tries = 1; joins || byPerson; tries++) {
    const found = await rowsOf(ctx, object).findOne({ where: { id } });
    // The platform refuses a new line of a document that does not exist. One that comes back by itself had its document when the platform looked, and somebody has deleted it since.
    if (!found && ctx.restored) throw { code: 'LINE_WITHOUT_DOCUMENT', reason: 'deleted' };
    if (!found) break;
    const { status, last_line_number, [number]: document } = found;
    // The lines of a draft go with it, whether it waits or not.
    const canWait = byPerson && !ctx.referentialCascadeDelete ? waits : undefined;
    if (canWait) await canWait.refuse(ctx, object, found, number);
    if (byPerson && status !== 'draft') throw { code: refusal, params: { document } };
    const last = (last_line_number || 0) + (giveNumber && joins ? 1 : 0);
    const held = { last_line_number: last, ...((called === 'order' || called === 'blanket_order') && !joins ? { held_by_line: true } : {}) };
    if ((await rowsOf(ctx, object).update(held, { multi: true, where: { id, status, last_line_number, ...(canWait ? { approval: found.approval ?? null } : {}) } })) === 1) {
      if (canWait) note = (before) => canWait.noteChangedBy(ctx, object, found, before);
      if (joins) giveNumber?.(line, last);
      break;
    }
    // Someone else was faster: they changed the status or added a line.
    if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document } };
  }
  let before = ctx.previous;
  if (before && byPerson) {
    before = (await rowsOf(ctx, lines).findOne({ where: { id: before.id } })) || before;
    Object.assign(line, before, ctx.input);
  }
  await note?.(before); // whether it changes anything is seen on the line as it is now
  return { line, byPerson, id, before };
};

/**
 * For the hook of the lines, before insert, update and delete. A line stays on its document: on another order it would keep what was ordered,
 * delivered and reserved on the first. A new line without a document is refused, before anything else that is missing on it. With one it gets the
 * number after the document's `last_line_number`, and keeps it. An action that inserts lines numbers them itself and writes `last_line_number`.
 *
 * What an action writes to a line that is there writes nothing to the document, which may be a confirmed one: so rule 31 empties the link of a
 * purchase order line. The same holds when the platform empties a link because the record it names is deleted: then the hook does nothing, and this answers
 * undefined (`referentialFieldClear`), or its write to a confirmed order would refuse the delete for everybody (objectstack-ai/objectstack#44797).
 */
export const lineOfDraft = (ctx: LineHook, document: GuardedLines, waits?: Waits) => takeLine(ctx, document, (line, last) => { ctx.input.line_number = line.line_number = last; }, waits);
/** The same for lines without a `line_number`: operations, whose number a person enters, and the rows of a tax. */
export const operationOfDraft = (ctx: LineHook, document: GuardedLines) => takeLine(ctx, document);

/** What `itemOfLine` does for a line without a warehouse, as that of a blanket order: the base unit, and the unit of a line that names none. */
export const itemAndUnitOfLine = async (ctx: LineHook, line: any) => {
  const item = ctx.event !== 'beforeDelete' && line.item ? await ctx.api.object('erp_item').findOne({ where: { id: line.item } }) : undefined;
  if (item) {
    line.unit ||= item.base_unit;
    await refuseUnitEntered(ctx, line, item);
    Object.assign(ctx.input, { base_unit: item.base_unit, unit: line.unit });
  }
  return item;
};

/**
 * After `lineOfDraft`, on the line of an order: the item's base unit, in which the quantities of the line are kept, and it is the unit of a line that
 * names none. A line of a stock item that is saved without a warehouse gets that of its order, because what is reserved, open and asked for is
 * looked up by the line's own; a service has none. An action that makes lines does the same itself. Answers the item, which is
 * undefined when the line is deleted. An item that is not there the platform refuses.
 */
export const itemOfLine = async (ctx: LineHook, line: any, { object, field }: Pick<GuardedLines, 'object' | 'field'>) => {
  const item = await itemAndUnitOfLine(ctx, line);
  if (item && !line.warehouse && item.kind !== 'service') {
    const order = await rowsOf(ctx, object).findOne({ where: { id: line[field] } });
    if (order?.warehouse) ctx.input.warehouse = line.warehouse = order.warehouse;
  }
  return item;
};

/**
 * After `lineOfDraft`, on the line of a receipt or a delivery: its item and its order are those of the order line, and its base unit too, which is the unit of a line
 * that names none. Answers the order line.
 *
 * ⛔ It does not hold the order. Drafts that name the same orders the other way round would then block each other, and end a posting
 * (docs/stages/02/trials.md). So a draft can be left naming an order line that was deleted in the same instant, and so can a purchase
 * order line: whatever posts or confirms reads the named lines again and refuses it with ORDER_LINE_GONE.
 */
export const itemOfOrderLine = async (ctx: LineHook, line: any, order: 'erp_sales_order' | 'erp_purchase_order') => {
  const named = ctx.event !== 'beforeDelete' && line.order_line ? await rowsOf(ctx, order + '_line').findOne({ where: { id: line.order_line } }) : undefined;
  if (named) {
    Object.assign(line, { item: named.item, unit: line.unit || named.base_unit });
    if (line.unit !== named.base_unit) await refuseUnitEntered(ctx, line, (await ctx.api.object('erp_item').findOne({ where: { id: named.item } }))!);
    const of = order === 'erp_sales_order' ? 'sales_order' : 'purchase_order';
    Object.assign(ctx.input, { [of]: named[of], item: named.item, base_unit: named.base_unit, unit: line.unit });
  }
  return named;
};

/**
 * After `itemOfOrderLine`: Fill in Batches and Return write the base quantity of a line, and Post does. When a person changes the line in between, it
 * is no longer what the line says, so it goes until Post writes it again.
 */
export const baseQuantityGone = (ctx: LineHook, { before, byPerson }: LineOfDraft) => {
  if (before && byPerson && ctx.event === 'beforeUpdate' && before.base_quantity != null) Object.assign(ctx.input, { base_units_per_unit: null, base_quantity: null });
};

/** One document type each. The hooks of a document and of its lines take the same. ⛔ Written out: one that spreads another stays in every script that imports anything of this file. */
export const SALES_ORDER = { object: 'erp_sales_order', number: 'order_number', refusal: 'ORDER_JUST_CHANGED', field: 'sales_order', called: 'order' } as const;
export const PURCHASE_ORDER = { object: 'erp_purchase_order', number: 'order_number', refusal: 'ORDER_JUST_CHANGED', field: 'purchase_order', called: 'order' } as const;
export const DELIVERY = { object: 'erp_delivery', number: 'delivery_number', refusal: 'JUST_POSTED', field: 'delivery', called: 'delivery' } as const;
export const PURCHASE_RECEIPT = { object: 'erp_purchase_receipt', number: 'receipt_number', refusal: 'JUST_POSTED', field: 'purchase_receipt', called: 'receipt' } as const;
export const PURCHASE_REQUEST = { object: 'erp_purchase_request', number: 'request_number', refusal: 'REQUEST_JUST_CHANGED', field: 'purchase_request', called: 'request' } as const;
// Converting items (docs/stages/07/design.md, part 7D)
export const CONVERSION = { object: 'erp_conversion', number: 'conversion_number', refusal: 'JUST_POSTED', field: 'conversion', called: 'conversion' } as const;
// Making (docs/stages/04/design.md). A bill and a work order have two kinds of lines each.
export const BILL = { object: 'erp_bill_of_materials', number: 'version', refusal: 'BILL_JUST_ACTIVATED', field: 'bill', called: 'bill' } as const;
/** A document with lines of another name. ⛔ With the mark of a call that does nothing else: what a button does not use is then left out of it. */
const linesIn = <Document extends object, Lines extends string>(document: Document, lines: Lines) => ({ ...document, lines });
export const BILL_OPERATIONS = /* @__PURE__ */ linesIn(BILL, 'erp_bill_of_materials_operation');
export const WORK_ORDER = { object: 'erp_work_order', number: 'order_number', refusal: 'WORK_ORDER_JUST_CHANGED', field: 'work_order', called: 'work_order' } as const;
export const WORK_ORDER_MATERIALS = /* @__PURE__ */ linesIn(WORK_ORDER, 'erp_work_order_material');
export const WORK_ORDER_OPERATIONS = /* @__PURE__ */ linesIn(WORK_ORDER, 'erp_work_order_operation');
export const MATERIAL_ISSUE = { object: 'erp_material_issue', number: 'issue_number', refusal: 'JUST_POSTED', field: 'material_issue', called: 'issue' } as const;
export const PRODUCTION_REPORT = { object: 'erp_production_report', number: 'report_number', refusal: 'JUST_POSTED' } as const;
// Bills and payments (docs/stages/03/design.md).
export const SALES_BILL = { object: 'erp_sales_bill', number: 'bill_number', refusal: 'JUST_POSTED', field: 'sales_bill', called: 'sales_bill' } as const;
export const PURCHASE_BILL = { object: 'erp_purchase_bill', number: 'bill_number', refusal: 'JUST_POSTED', field: 'purchase_bill', called: 'sales_bill' } as const;
export const PURCHASE_BILL_TAXES = /* @__PURE__ */ linesIn(PURCHASE_BILL, 'erp_purchase_bill_tax');
export const CUSTOMER_PAYMENT = { object: 'erp_customer_payment', number: 'payment_number', refusal: 'JUST_POSTED', field: 'customer_payment', called: 'payment' } as const;
export const SUPPLIER_PAYMENT = { object: 'erp_supplier_payment', number: 'payment_number', refusal: 'JUST_POSTED', field: 'supplier_payment', called: 'payment' } as const;
// Costs (docs/stages/03/design.md)
export const COST_ENTRY = { object: 'erp_cost_entry', number: 'entry_number', refusal: 'JUST_POSTED', field: 'cost_entry', called: 'cost_entry' } as const;
// Blanket orders (docs/stages/07/design.md, part 7B)
export const BLANKET_SALES_ORDER = { object: 'erp_blanket_sales_order', number: 'order_number', refusal: 'BLANKET_JUST_CHANGED', field: 'blanket_sales_order', called: 'blanket_order' } as const;
export const BLANKET_PURCHASE_ORDER = { object: 'erp_blanket_purchase_order', number: 'order_number', refusal: 'BLANKET_JUST_CHANGED', field: 'blanket_purchase_order', called: 'blanket_order' } as const;
