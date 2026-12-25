import { P } from '@objectstack/spec';
import { UNIT_ENTERED } from './units-entered.js';

/**
 * Rule 8 of docs/stages/01/design.md for the documents of stages 2 and 4: an order, a receipt or a delivery, a bill of materials, a work order or an issue changes only while it is a draft, and
 * so do its lines. Source texts for the hooks, because a body cannot import. ⛔ Never copy them by hand.
 *
 * Every change writes to the document first, on condition that it is still a draft. That write waits for an action under way, and because
 * it is in one transaction with the change, the action waits for the change (docs/stages/02/design.md, *Order of writes*). ⛔ So whatever
 * a card adds to one of these hooks comes after this text, also what reads the other lines for the total of the order. How it was
 * measured: docs/stages/01/trials.md.
 *
 * What an action writes passes: it has taken the document by itself. The hook has to run as the system, because the status is read-only for a person.
 */
interface GuardedDocument {
  /** The object of the document, such as `erp_sales_order`, and the field with its number. */
  object: string;
  number: string;
  /** What is thrown when someone was faster: `JUST_POSTED`, or a refusal of its own for a document that is not posted. It names the `number`. */
  refusal: 'JUST_POSTED' | 'ORDER_JUST_CHANGED' | 'REQUEST_JUST_CHANGED' | 'BILL_JUST_ACTIVATED' | 'WORK_ORDER_JUST_CHANGED';
}
interface GuardedLines extends GuardedDocument {
  /** The field of the line for its document. */
  field: string;
  /** The reason of `LINE_STAYS` and `LINE_WITHOUT_DOCUMENT`: what the document is called. */
  called: 'order' | 'delivery' | 'receipt' | 'request' | 'bill' | 'work_order' | 'issue' | 'sales_bill' | 'payment';
  /** The object of the lines, where it is not `${object}_line`. */
  lines?: string;
  /** False for lines without a `line_number`, such as operations, whose number a person enters. */
  numbered?: boolean;
}

/**
 * For the hook of the document itself, before update and delete. Leaves `id`: the id of the document, or undefined for a new one. And `before`: the
 * document as it is now. ⛔ Whatever comes after this text takes that and not `ctx.previous`, which was read before the wait.
 */
export const draftOnly = ({ object, number, refusal }: GuardedDocument) => `
      const id = ctx.previous?.id;
      let before = ctx.previous;
      if (id && ctx.user && !ctx.session?.isSystem) {
        const drafts = await ctx.api.object('${object}').update({ status: 'draft' }, { multi: true, where: { id, status: 'draft' } });
        if (drafts !== 1) throw { code: '${refusal}', params: { document: ctx.previous.${number} } };
        before = (await ctx.api.object('${object}').findOne({ where: { id } })) || before;
      }
`;

/**
 * When the hook of an order runs: not for what a line writes to its order, because every start costs a sandbox, 10 to 20 ms for each line of a save. A line
 * writes the total, that with tax, the last line number or, to hold the order, `held_by_line` (`lineOfDraft`).
 *
 * ⛔ Only what a person cannot send tells the two apart. The four fields are read-only, and the platform takes them out of what a person writes before it
 * evaluates the condition. That nothing changes does not: a person saves a form as it was opened, and that write can land after somebody gave the order
 * another supplier and confirmed it.
 */
export const orderWrittenByHand = P`previous == null || (record.total == previous.total && record.total_with_tax == previous.total_with_tax && record.last_line_number == previous.last_line_number && record.held_by_line == previous.held_by_line)`;

/**
 * For the hook of the lines, before insert, update and delete. A line stays on its document: on another order it would keep what was ordered,
 * delivered and reserved on the first. A new line without a document is refused, before anything else that is missing on it. With one it gets the
 * number after the document's `last_line_number`, and keeps it. An action that inserts lines numbers them itself and writes `last_line_number`. Leaves `line`, the line as it will be, `byPerson`, and `before`: the line as it is
 * now, undefined for a new one. ⛔ Whatever comes after this text takes `before` and not `ctx.previous`, which was read before the wait: somebody
 * else may have given the line another item since.
 *
 * What an action writes to a line that is there writes nothing to the document, which may be a confirmed one: so rule 31 empties the link of a
 * purchase order line. The same holds when the platform empties a link because the record it names is deleted: then the hook does nothing
 * (`referentialFieldClear`), or its write to a confirmed order would refuse the delete for everybody (objectstack-ai/objectstack#44797).
 */
export const lineOfDraft = ({ object, number, refusal, field, called, lines = `${object}_line`, numbered = true }: GuardedLines) => `
      if (ctx.referentialFieldClear) return;
      const line = { ...ctx.previous, ...ctx.input };
      const byPerson = ctx.user && !ctx.session?.isSystem;
      const id = line.${field};
      if (ctx.previous && id !== ctx.previous.${field}) throw { code: 'LINE_STAYS', reason: '${called}' };
      const joins = !ctx.previous;
      if (joins && !id) throw { code: 'LINE_WITHOUT_DOCUMENT', reason: '${called}' };
      for (let tries = 1; joins || byPerson; tries++) {
        const found = await ctx.api.object('${object}').findOne({ where: { id } });
        if (!found) break; // the platform refuses a line of a document that does not exist
        const { status, last_line_number, ${number}: document } = found;
        if (byPerson && status !== 'draft') throw { code: '${refusal}', params: { document } };
        const last = (last_line_number || 0) + (${numbered ? 'joins ? 1 : 0' : '0'});
        const held = { last_line_number: last${called === 'order' ? ', ...(joins ? {} : { held_by_line: true })' : ''} };
        if ((await ctx.api.object('${object}').update(held, { multi: true, where: { id, status, last_line_number } })) === 1) {
          ${numbered ? 'if (joins) ctx.input.line_number = line.line_number = last;' : ''}
          break;
        }
        // Someone else was faster: they changed the status or added a line.
        if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document } };
      }
      let before = ctx.previous;
      if (before && byPerson) {
        before = (await ctx.api.object('${lines}').findOne({ where: { id: before.id } })) || before;
        Object.assign(line, before, ctx.input);
      }
`;

/**
 * After `lineOfDraft`, on the line of an order: the item's base unit, in which the quantities of the line are kept, and it is the unit of a line that
 * names none. A line of a stock item that is saved without a warehouse gets that of its order, because what is reserved, open and asked for is
 * looked up by the line's own; a service has none. An action that makes lines does the same itself. Leaves `item`, which is
 * undefined when the line is deleted. An item that is not there the platform refuses.
 */
export const itemOfLine = ({ object, field }: Pick<GuardedLines, 'object' | 'field'>) => `${UNIT_ENTERED}
      const item = ctx.event !== 'beforeDelete' && line.item ? await ctx.api.object('erp_item').findOne({ where: { id: line.item } }) : undefined;
      if (item) {
        line.unit ||= item.base_unit;
        await refuseUnitEntered(item);
        Object.assign(ctx.input, { base_unit: item.base_unit, unit: line.unit });
        if (!line.warehouse && item.kind !== 'service') {
          const order = await ctx.api.object('${object}').findOne({ where: { id: line.${field} } });
          if (order?.warehouse) ctx.input.warehouse = line.warehouse = order.warehouse;
        }
      }
`;
/**
 * After `itemOfLine`, on the line of an order: notes that a line that was confirmed got another unit, so that the next Confirm takes what the
 * unit holds then (rule 26). The note stays when the unit is changed back. Confirm removes it. It is on `line` too,
 * because the price of the line is looked up right after (`baseUnitsOf`).
 */
export const UNIT_CHANGED = `
      if (ctx.event === 'beforeUpdate' && before.confirmed && line.unit !== before.unit) ctx.input.unit_changed = line.unit_changed = true;
`;

/**
 * After `lineOfDraft`, on the line of a receipt or a delivery: its item is that of the order line, and its base unit too, which is the unit of a line
 * that names none. Leaves `named`, the order line.
 *
 * ⛔ It does not hold the order. Drafts that name the same orders the other way round would then block each other, and end a posting
 * (docs/stages/02/trials.md). So a draft can be left naming an order line that was deleted in the same instant, and so can a purchase
 * order line: whatever posts or confirms reads the named lines again and refuses it with ORDER_LINE_GONE.
 */
export const itemOfOrderLine = (order: 'erp_sales_order' | 'erp_purchase_order') => `${UNIT_ENTERED}
      const named = ctx.event !== 'beforeDelete' && line.order_line ? await ctx.api.object('${order}_line').findOne({ where: { id: line.order_line } }) : undefined;
      if (named) {
        Object.assign(line, { item: named.item, unit: line.unit || named.base_unit });
        if (line.unit !== named.base_unit) await refuseUnitEntered(await ctx.api.object('erp_item').findOne({ where: { id: named.item } }));
        Object.assign(ctx.input, { item: named.item, base_unit: named.base_unit, unit: line.unit });
      }
`;

/**
 * After `itemOfOrderLine`: Fill in Batches and Return write the base quantity of a line, and Post does. When a person changes the line in between, it
 * is no longer what the line says, so it goes until Post writes it again.
 */
export const BASE_QUANTITY_GONE = `
      if (before && byPerson && ctx.event === 'beforeUpdate' && before.base_quantity != null)
        Object.assign(ctx.input, { base_units_per_unit: null, base_quantity: null });
`;

/** One document type each. The hooks of a document and of its lines take the same. */
export const SALES_ORDER = { object: 'erp_sales_order', number: 'order_number', refusal: 'ORDER_JUST_CHANGED', field: 'sales_order', called: 'order' } as const;
export const PURCHASE_ORDER = { object: 'erp_purchase_order', number: 'order_number', refusal: 'ORDER_JUST_CHANGED', field: 'purchase_order', called: 'order' } as const;
export const DELIVERY = { object: 'erp_delivery', number: 'delivery_number', refusal: 'JUST_POSTED', field: 'delivery', called: 'delivery' } as const;
export const PURCHASE_RECEIPT = { object: 'erp_purchase_receipt', number: 'receipt_number', refusal: 'JUST_POSTED', field: 'purchase_receipt', called: 'receipt' } as const;
export const PURCHASE_REQUEST = { object: 'erp_purchase_request', number: 'request_number', refusal: 'REQUEST_JUST_CHANGED', field: 'purchase_request', called: 'request' } as const;
// Making (docs/stages/04/design.md). A bill and a work order have two kinds of lines each.
export const BILL = { object: 'erp_bill_of_materials', number: 'version', refusal: 'BILL_JUST_ACTIVATED', field: 'bill', called: 'bill' } as const;
export const BILL_OPERATIONS = { ...BILL, lines: 'erp_bill_of_materials_operation', numbered: false } as const;
export const WORK_ORDER = { object: 'erp_work_order', number: 'order_number', refusal: 'WORK_ORDER_JUST_CHANGED', field: 'work_order', called: 'work_order' } as const;
export const WORK_ORDER_MATERIALS = { ...WORK_ORDER, lines: 'erp_work_order_material' } as const;
export const WORK_ORDER_OPERATIONS = { ...WORK_ORDER, lines: 'erp_work_order_operation', numbered: false } as const;
export const MATERIAL_ISSUE = { object: 'erp_material_issue', number: 'issue_number', refusal: 'JUST_POSTED', field: 'material_issue', called: 'issue' } as const;
export const PRODUCTION_REPORT = { object: 'erp_production_report', number: 'report_number', refusal: 'JUST_POSTED' } as const;
// Bills and payments (docs/stages/03/design.md).
export const SALES_BILL = { object: 'erp_sales_bill', number: 'bill_number', refusal: 'JUST_POSTED', field: 'sales_bill', called: 'sales_bill' } as const;
export const PURCHASE_BILL = { object: 'erp_purchase_bill', number: 'bill_number', refusal: 'JUST_POSTED', field: 'purchase_bill', called: 'sales_bill' } as const;
export const PURCHASE_BILL_TAXES = { ...PURCHASE_BILL, lines: 'erp_purchase_bill_tax', numbered: false } as const;
export const CUSTOMER_PAYMENT = { object: 'erp_customer_payment', number: 'payment_number', refusal: 'JUST_POSTED', field: 'customer_payment', called: 'payment' } as const;
export const SUPPLIER_PAYMENT = { object: 'erp_supplier_payment', number: 'payment_number', refusal: 'JUST_POSTED', field: 'supplier_payment', called: 'payment' } as const;

/**
 * When the hook of an order's line runs. An action that changes one of the quantities of the line, or inserts a numbered line, passes it
 * by, which saves a sandbox of 30 ms for each. A person cannot: these fields are read-only, and the platform takes them out of what a
 * person writes before it evaluates the condition.
 *
 * ⚠️ An action that writes a line and leaves these quantities as they are still runs the hook, at about 30 ms for each line: Change dates, or a
 * Confirm that writes a line of which nothing changed. So write only the lines that change.
 */
export const orderLineWrittenByHand = (...quantities: string[]) =>
  `previous == null ? record.line_number == null : (${quantities.map((field) => `record.${field} == previous.${field}`).join(' && ')})`;
/** What Confirm keeps of a line for its bills (src/money/to-bill.ts). After a change of the price alone it writes nothing else. */
export const KEPT_AT_CONFIRM = ['confirmed_quantity', 'confirmed_unit', 'confirmed_price', 'confirmed_discount', 'confirmed_tax_rate'];
/** The same for the line of a receipt, a delivery or an issue, of which an action writes the base quantity. */
export const MOVED_LINE_WRITTEN_BY_HAND =
  'previous == null ? record.line_number == null : (record.base_units_per_unit == previous.base_units_per_unit && record.base_quantity == previous.base_quantity)';
