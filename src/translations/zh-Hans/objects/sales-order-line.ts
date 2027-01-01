import type { ObjectTranslationData } from '@objectstack/spec/system';
import { BillSalesLines, SettleSalesLines, ChangeSalesOrderDates, CreditSalesLines, DeliverLines, ReleaseLines, ReservedBeyondStock } from '../../../actions/index.js';
import { CHANGE_DATES, document, EMPTY_DATE, pricedLineValidations, orderLine, orderLineSections, partyOfLine, RESERVED_BEYOND_STOCK } from '../order-words.js';
import { takenFromBlanket } from '../blanket-words.js';
import { BILLS, MAKE_BILLS, MAKE_CREDITS, orderLineLists, orderLineMoney, SETTLE } from '../money-words.js';
import { refusalsOf } from '../refusals.js';
import { DELETE_TICKED } from '../words.js';

const release = { label: '释放预留' };
const bulkActions = { erp_deliver_lines: { label: '发货' }, erp_change_sales_dates: { label: '修改日期' }, erp_release_lines: release };
const toBill = orderLineLists('erp_bill_sales_lines', 'erp_credit_sales_lines', 'erp_settle_sales_lines');

export const erp_sales_order_line: ObjectTranslationData = {
  label: '销售订单明细',
  pluralLabel: '销售订单明细',
  description: '销售订单上的一种物料，以及已发、已预留和未发的数量。',
  fields: {
    sales_order: document('订单'),
    customer: partyOfLine('客户'),
    ...orderLine({ moved: '已发', open: '未发', replace: '待补发', movedHelp: '到目前为止发出的数量，不扣除退货。新的价格或折扣也适用于其中还没有开账单的部分。' }),
    ...orderLineMoney,
    ...takenFromBlanket,
    wanted_on: { label: '客户要求日期', help: '客户希望收到货物的日期。' },
    promised_on: { label: '承诺日期', help: '答应客户的到货日期。空出来的库存先给承诺日期最早的行。' },
    reserved_quantity: { label: '已预留数量', help: '未发数量中，已在本行仓库留出库存的部分。' },
    reserves_from: { label: '开始预留日期', help: '交货日期还远，从这一天起才为本行预留库存。留空表示已经可以预留。' },
  },
  _actions: {
    erp_deliver_lines: {
      label: '发货',
      description: '为勾选行现在可以发的货物生成发货单草稿，每个客户、地址和仓库各一张。',
      resultDialog: {
        title: '发货单草稿',
        acknowledge: '关闭',
        fields: { drafts: '新草稿', aside: '目前不能使用' },
        columns: { drafts: { number: '发货单', party: '客户', warehouse: '仓库', lines: '行数' }, aside: { item: '物料', by: '原因单据或批次', waiting: '待检', held: '已扣留', blocked: '已冻结批次', warehouse: '仓库' } },
      },
      texts: {
        not_confirmed: { message: '订单尚未确认。' },
        nothing_open: { message: '没有未发的货物。' },
        drafts: { message: '已在这些草稿中：{{ drafts }}。' },
        with_goods: { message: '服务随本订单的货物一起发出，而货物还没有发完。' },
        not_on_hand: { message: '没有库存。' },
        aside: { message: '待检、已扣留或批次已冻结：{{ by }}。' },
        changed: { message: '库存刚刚有变动，请再试一次。' },
        reserved: { message: '已为 {{ holders }} 预留。' },
        drafts_and_reserved: { message: '已在这些草稿中：{{ drafts }}。其余已为 {{ holders }} 预留。' },
      },
      refusals: refusalsOf(DeliverLines),
    },
    erp_change_sales_dates: {
      ...CHANGE_DATES,
      submitText: '修改日期',
      params: { promised_on: { label: '承诺日期', helpText: EMPTY_DATE } },
      refusals: refusalsOf(ChangeSalesOrderDates),
    },
    erp_release_lines: {
      ...release,
      description: '释放为勾选行预留的库存。',
      successMessage: '为这些行预留的库存已释放。',
      refusals: refusalsOf(ReleaseLines),
    },
    erp_bill_sales_lines: { ...MAKE_BILLS, label: '开账单', description: '为已发货而还没有开账单的内容生成账单草稿，每个客户、币种和付款条件各一张。', refusals: refusalsOf(BillSalesLines) },
    erp_settle_sales_lines: { ...SETTLE, refusals: refusalsOf(SettleSalesLines) },
    erp_credit_sales_lines: { ...MAKE_CREDITS, description: '为已开账单而已退回的内容生成贷项单草稿，最新的账单在前。', refusals: refusalsOf(CreditSalesLines) },
    erp_reserved_beyond_stock: { ...RESERVED_BEYOND_STOCK, refusals: refusalsOf(ReservedBeyondStock) },
  },
  _validations: pricedLineValidations,
  _views: {
    default: { label: '全部明细', bulkActions: { ...bulkActions, ...toBill.to_bill.bulkActions, ...toBill.to_credit.bulkActions, ...DELETE_TICKED } },
    to_deliver: {
      label: '待发货',
      bulkActions,
    },
    ...toBill,
    reserved: { label: '已预留', bulkActions: { erp_release_lines: release } },
  },
  _sections: orderLineSections,
  _relatedLists: { erp_purchase_request_line: { label: '为它申请' }, erp_purchase_order_line: { label: '为它采购' }, erp_work_order: { label: '为它生产' }, erp_sales_bill_line: BILLS },
};
