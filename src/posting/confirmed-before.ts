import { SALES_BILL_NAMES_LINE } from '../money/sales-bills.js';
import { PURCHASE_BILL_NAMES_LINE } from '../money/supplier-bills.js';
import type { PURCHASE_ORDER, SALES_ORDER } from './drafts.js';

/**
 * Rule 31 of docs/stages/02/design.md: what stays on an order that was confirmed before and is a draft again. Source texts for the hooks of orders and
 * their lines. What was there is in `before`. What Confirm checks of the rule is in its own body. An action changes none of this, and what it writes passes.
 */

/**
 * For the hook of an order, after `draftOnly`: customer or supplier and currency stay once it was confirmed (ORDER_KEEPS_PARTY). An order that was
 * confirmed once is not deleted: other documents may name it, and its number stands for something. That holds for people.
 */
export const keptOnOrder = ({ object, number }: typeof SALES_ORDER | typeof PURCHASE_ORDER) => {
  const [party, reason] = object === 'erp_sales_order' ? ['customer', ''] : ['supplier', " reason: 'supplier',"];
  return `
      if (ctx.event === 'beforeDelete' && ctx.user && !ctx.session?.isSystem && before.first_confirmed_at)
        throw { code: 'ORDER_WAS_CONFIRMED', params: { document: before.${number} } };
      if (ctx.event === 'beforeUpdate' && ctx.user && !ctx.session?.isSystem && before.first_confirmed_at)
        for (const field of ['${party}', 'currency'])
          if (field in ctx.input && (ctx.input[field] || null) !== (before[field] || null))
            throw { code: 'ORDER_KEEPS_PARTY',${reason} params: { document: before.${number} } };
`;
};

/**
 * For the hook of an order's line, after `itemOfLine`, so that an emptied warehouse is the order's by then: item and warehouse of a line that was
 * confirmed stay (LINE_KEEPS_ITEM), and a line that a receipt, a delivery or a bill names is not deleted (LINE_IS_NAMED). The lines of purchase orders and requests and the
 * work orders that were for a deleted sales order line lose the link, written here as the system: whoever deletes it may not change those
 * (docs/stages/02/trials.md).
 */
export const keptOnLine = ({ object, number, field }: typeof SALES_ORDER | typeof PURCHASE_ORDER) => {
  const moved = object === 'erp_sales_order'
    ? { document: 'erp_delivery', number: 'delivery_number', reason: '' }
    : { document: 'erp_purchase_receipt', number: 'receipt_number', reason: " reason: 'received'," };
  return `
      const paramsOfLine = async () => {
        const order = await ctx.api.object('${object}').findOne({ where: { id: line.${field} } });
        return { document: order.${number}, line: String(line.line_number) };
      };
      if (ctx.event === 'beforeUpdate' && before.confirmed && ['item', 'warehouse'].some((field) => (line[field] || null) !== (before[field] || null)))
        throw { code: 'LINE_KEEPS_ITEM', params: await paramsOfLine() };
      if (ctx.event === 'beforeDelete') {
        const naming = await ctx.api.object('${moved.document}_line').findOne({ where: { order_line: before.id } });
        if (naming) {
          const { ${moved.number}: other } = await ctx.api.object('${moved.document}').findOne({ where: { id: naming.${moved.document.slice(4)} } });
          throw { code: 'LINE_IS_NAMED',${moved.reason} params: { ...(await paramsOfLine()), other } };
        }${object === 'erp_sales_order' ? SALES_BILL_NAMES_LINE : PURCHASE_BILL_NAMES_LINE}${
          object === 'erp_sales_order' ? `
        // One by one, those of an order by their numbers as Confirm writes them, or the two wait for each other. Sorted here and not by the database.
        // Purchase order lines before request lines, and work orders last (*Order of writes*).
        for (const document of ['purchase_order', 'purchase_request']) {
          const Named = ctx.api.object('erp_' + document + '_line');
          for (let links; !links || links.length === 500; ) {
            links = await Named.find({ where: { sales_order_line: before.id }, fields: ['id', document, 'line_number'], limit: 500 });
            const inOrder = (a, b) => (a[document] === b[document] ? a.line_number - b.line_number : a[document] < b[document] ? -1 : 1);
            for (const { id } of links.sort(inOrder)) await Named.update({ id, sales_order_line: null });
          }
        }
        const WorkOrder = ctx.api.object('erp_work_order');
        for (let made; !made || made.length === 500; ) {
          made = await WorkOrder.find({ where: { sales_order_line: before.id }, fields: ['id'], limit: 500 });
          for (const { id } of made.sort((a, b) => (a.id < b.id ? -1 : 1))) await WorkOrder.update({ id, sales_order_line: null });
        }` : ''
        }
      }
`;
};
