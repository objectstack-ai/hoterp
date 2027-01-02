import { definePage } from '@objectstack/spec/ui';
import { BLANKET_COLUMNS } from '../objects/blanket.js';
import { BlanketPurchaseOrder } from '../objects/blanket-purchase-order.object.js';
import { BlanketSalesOrder } from '../objects/blanket-sales-order.object.js';
import { linesToRead } from './lines.js';
import { companyHeader, details, heading, linesOf, onPaper, remark } from './on-paper.js';
import { documentPage } from './trade-documents.page.js';

/** The pages of blanket orders, laid out as those of orders, and their prints (docs/stages/07/design.md, part 7B, *Screens*). */
const page = (object: typeof BlanketSalesOrder | typeof BlanketPurchaseOrder) => documentPage({
  name: object.name,
  label: object.label!,
  object,
  first: 'order',
  lines: [linesToRead({ objectName: `${object.name}_line`, relationshipField: object.name.slice('erp_'.length), columns: BLANKET_COLUMNS })],
  last: ['more'],
});
export const BlanketSalesOrderPage = page(BlanketSalesOrder);
export const BlanketPurchaseOrderPage = page(BlanketPurchaseOrder);

const LIVE = "record.status in ['confirmed', 'closed']";
const NEVER = "record.status == 'draft' && isBlank(record.first_confirmed_at)";
const CHANGED = "record.status == 'draft' && !isBlank(record.first_confirmed_at)";
const ITEM = ['line_number', 'item_code', 'item', 'description', 'quantity', 'unit'];
/** What the two prints have in common. `offer` is only for a customer: a draft for a supplier is no paper that goes to them. */
const print = (object: 'erp_blanket_sales_order' | 'erp_blanket_purchase_order', party: 'customer' | 'supplier', capability: string, offer: boolean) => {
  // The lines have no column that the reader may not see: the platform prints it empty, under the raw name of the field.
  const sees = `current_user.hasCapability('${capability}')`;
  const lines = (id: string, columns: string[], visibleWhen: string) => linesOf(id, `${object}_line`, object.slice('erp_'.length), columns, visibleWhen);
  return definePage({
    name: `${object}_print`,
    label: 'Blanket Order',
    type: 'record',
    object,
    ...onPaper,
    regions: [
      {
        name: 'header',
        components: [
          companyHeader,
          ...(offer ? [heading({ en: 'Offer for a Blanket Order ${record.order_number}', 'zh-Hans': '框架订单报价 ${record.order_number}' }, NEVER)] : []),
          heading({ en: 'Blanket Order ${record.order_number}', 'zh-Hans': '框架订单 ${record.order_number}' }, `${LIVE} && record.revision < 2`),
          heading({ en: 'Blanket Order ${record.order_number}, Revision ${record.revision}', 'zh-Hans': '框架订单 ${record.order_number}（第 ${record.revision} 版）' }, `${LIVE} && record.revision >= 2`),
          // No button leads here. A print that is not in force must not pass for one that is.
          heading({ en: 'Draft Blanket Order ${record.order_number}', 'zh-Hans': '框架订单草稿 ${record.order_number}' }, offer ? CHANGED : "record.status == 'draft'"),
          heading({ en: 'Cancelled Blanket Order ${record.order_number}', 'zh-Hans': '已取消的框架订单 ${record.order_number}' }, "record.status == 'cancelled'"),
        ],
      },
      {
        name: 'main',
        components: [
          details([party, 'their_number', 'currency', 'valid_from', 'valid_through']),
          remark({
            en: 'These quantities and prices hold for orders dated in this period. This is no order for goods: they are ordered in parts, each with an order of its own.',
            'zh-Hans': '以上数量和价格适用于订单日期在此期间内的订单。本单不是订货单：货物分批订购，每批另下订单。',
          }),
          lines('erp_lines', [...ITEM, 'price', 'discount', 'amount'], sees),
          lines('erp_lines_plain', ITEM, `!${sees}`),
          details(['total'], sees),
        ],
      },
    ],
  });
};
export const BlanketSalesOrderPrint = print('erp_blanket_sales_order', 'customer', 'erp_see_sales_prices', true);
export const BlanketPurchaseOrderPrint = print('erp_blanket_purchase_order', 'supplier', 'erp_see_costs', false);
