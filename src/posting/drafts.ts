import { UNIT_ENTERED } from './units-entered.js';

/**
 * Rule 8 of docs/stages/01/design.md for the documents of stage 2: an order, a receipt or a delivery changes only while it is a draft, and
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
  /** What is thrown when someone was faster: `JUST_POSTED`, or `ORDER_JUST_CHANGED` for an order. */
  refusal: 'JUST_POSTED' | 'ORDER_JUST_CHANGED';
}

/** For the hook of the document itself, before update and delete. Leaves `id`: the id of the document, or undefined for a new one. */
export const draftOnly = ({ object, number, refusal }: GuardedDocument) => `
      const id = ctx.previous?.id;
      if (id && ctx.user && !ctx.session?.isSystem) {
        const drafts = await ctx.api.object('${object}').update({ status: 'draft' }, { multi: true, where: { id, status: 'draft' } });
        if (drafts !== 1) throw { code: '${refusal}', params: { document: ctx.previous.${number} } };
      }
`;

/**
 * For the hook of the lines, before insert, update and delete. It also numbers a line that joins a document: it gets the number after the
 * document's `last_line_number`, and keeps it. An action that inserts lines numbers them itself and writes `last_line_number`.
 * `field` is the line's field for its document. Leaves `line`, the line as it will be, and `byPerson`.
 */
export const lineOfDraft = ({ object, number, refusal, field }: GuardedDocument & { field: string }) => `
      const line = { ...ctx.previous, ...ctx.input };
      const byPerson = ctx.user && !ctx.session?.isSystem;
      // In one order, or lines that move both ways between two drafts would block each other.
      for (const id of [...new Set([line.${field}, ctx.previous?.${field}].filter(Boolean))].sort()) {
        const joins = ctx.event !== 'beforeDelete' && id !== ctx.previous?.${field};
        if (!joins && !byPerson) continue;
        for (let tries = 1; ; tries++) {
          const found = await ctx.api.object('${object}').findOne({ where: { id } });
          if (!found) break; // the platform refuses a line of a document that does not exist
          const { status, last_line_number, ${number}: document } = found;
          if (byPerson && status !== 'draft') throw { code: '${refusal}', params: { document } };
          const last = (last_line_number || 0) + (joins ? 1 : 0);
          if ((await ctx.api.object('${object}').update({ last_line_number: last }, { multi: true, where: { id, status, last_line_number } })) === 1) {
            if (joins) ctx.input.line_number = line.line_number = last;
            break;
          }
          // Someone else was faster: they changed the status or added a line.
          if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document } };
        }
      }
`;

/**
 * After `lineOfDraft`: the item's base unit, in which the quantities of the line are kept, and it is the unit of a line that names none. An
 * item that is not there the platform refuses.
 */
export const BASE_UNIT_OF_ITEM = `${UNIT_ENTERED}
      if (ctx.event !== 'beforeDelete' && line.item) {
        const item = await ctx.api.object('erp_item').findOne({ where: { id: line.item } });
        if (item) {
          line.unit ||= item.base_unit;
          await refuseUnitEntered(item);
          Object.assign(ctx.input, { base_unit: item.base_unit, unit: line.unit });
        }
      }
`;
/**
 * After `BASE_UNIT_OF_ITEM`, on the line of an order: notes that a line that was confirmed got another unit, so that the next Confirm takes what the
 * unit holds then (rule 26). The note stays when the unit is changed back. Confirm removes it.
 */
export const UNIT_CHANGED = `
      if (ctx.event === 'beforeUpdate' && ctx.previous.confirmed && line.unit !== ctx.previous.unit) ctx.input.unit_changed = true;
`;

/**
 * Before a line that names an order line is saved: holds that line's order until the change is, and leaves `named`, the order line as it is
 * then, or undefined. The platform looks for lines that name an order line before it deletes one, and holds nothing meanwhile, so without this
 * the two could pass each other and leave a line that names nothing (docs/stages/02/trials.md). Whoever deletes an order line has written to its
 * order first. `field` is the field of the line, `object` the order.
 */
const orderLineNamed = (field: string, object: 'erp_sales_order' | 'erp_purchase_order') => `
      const findNamed = () => ctx.api.object('${object}_line').findOne({ where: { id: line.${field} } });
      let named = ctx.event !== 'beforeDelete' && line.${field} ? await findNamed() : undefined;
      if (named && line.${field} !== ctx.previous?.${field}) {
        const id = named.${object.slice(4)};
        for (let tries = 1; ; tries++) {
          const order = await ctx.api.object('${object}').findOne({ where: { id } });
          if (!order) break;
          const { status } = order;
          if ((await ctx.api.object('${object}').update({ status }, { multi: true, where: { id, status } })) === 1) break;
          // Someone else was faster and changed its status.
          if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document: order.order_number } };
        }
        named = await findNamed();
        if (!named) throw { code: 'ORDER_LINE_GONE' };
      }
`;
/** For the line of a purchase order, which may name the sales order line that it is for. */
export const SALES_ORDER_LINE_NAMED = orderLineNamed('sales_order_line', 'erp_sales_order');
/** For the line of a receipt or a delivery: its item is that of the order line, and its base unit too, which is the unit of a line that names none. */
export const itemOfOrderLine = (order: 'erp_sales_order' | 'erp_purchase_order') => `${orderLineNamed('order_line', order)}${UNIT_ENTERED}
      if (named) {
        Object.assign(line, { item: named.item, unit: line.unit || named.base_unit });
        if (line.unit !== named.base_unit) await refuseUnitEntered(await ctx.api.object('erp_item').findOne({ where: { id: named.item } }));
        Object.assign(ctx.input, { item: named.item, base_unit: named.base_unit, unit: line.unit });
      }
`;

/** One document type each. The hooks of a document and of its lines take the same. */
export const SALES_ORDER = { object: 'erp_sales_order', number: 'order_number', refusal: 'ORDER_JUST_CHANGED', field: 'sales_order' } as const;
export const PURCHASE_ORDER = { object: 'erp_purchase_order', number: 'order_number', refusal: 'ORDER_JUST_CHANGED', field: 'purchase_order' } as const;
export const DELIVERY = { object: 'erp_delivery', number: 'delivery_number', refusal: 'JUST_POSTED', field: 'delivery' } as const;
export const PURCHASE_RECEIPT = { object: 'erp_purchase_receipt', number: 'receipt_number', refusal: 'JUST_POSTED', field: 'purchase_receipt' } as const;

/**
 * When the hook of an order's line runs. An action that changes one of the quantities of the line, or inserts a numbered line, passes it
 * by, which saves a sandbox of 30 ms for each. A person cannot: these fields are read-only, and the platform takes them out of what a
 * person writes before it evaluates the condition.
 */
export const orderLineWrittenByHand = (...quantities: string[]) =>
  `previous == null ? record.line_number == null : (${quantities.map((field) => `record.${field} == previous.${field}`).join(' && ')})`;
/** The same for the line of a receipt or a delivery, of which an action writes the base quantity. */
export const MOVED_LINE_WRITTEN_BY_HAND =
  'previous == null ? record.line_number == null : (record.base_units_per_unit == previous.base_units_per_unit && record.base_quantity == previous.base_quantity)';
