import type { ObjectTranslationData } from '@objectstack/spec/system';
import { BillPurchaseLines, ChangePurchaseOrderDates, CreditPurchaseLines, ReceiveLines, SettlePurchaseLines } from '../../../actions/index.js';
import { CHANGE_DATES, document, EMPTY_DATE, pricedLineValidations, orderLine, orderLineSections, partyOfLine } from '../order-words.js';
import { takenFromBlanket } from '../blanket-words.js';
import { BILLS, ENTER_BILLS, ENTER_CREDITS, NOT_HERE, notHere, orderLineLists, orderLineMoney, SETTLE_BOUGHT } from '../money-words.js';
import { refusalsOf } from '../refusals.js';
import { forMaterial, namesOneOfThem } from '../making-words.js';
import { DELETE_TICKED } from '../words.js';

const bulkActions = { erp_receive_lines: { label: '收货' }, erp_change_purchase_dates: { label: '修改日期' } };
const toBill = orderLineLists('erp_bill_purchase_lines', 'erp_credit_purchase_lines', 'erp_settle_purchase_lines');

export const erp_purchase_order_line: ObjectTranslationData = {
  label: '采购订单明细',
  pluralLabel: '采购订单明细',
  description: '采购订单上的一种物料，以及已收和未收的数量。',
  fields: {
    purchase_order: document('订单'),
    supplier: partyOfLine('供应商'),
    ...orderLine({ moved: '已收', open: '未收', replace: '待补收', movedHelp: '到目前为止收到的数量，不扣除退货。新的价格或折扣也适用于其中还没有开账单的部分。' }),
    ...orderLineMoney,
    ...takenFromBlanket,
    ...notHere('供应商已开账单，而还没有收到或已退回的数量。'),
    supplier_code: { label: '供应商料号', help: '供应商对该物料的编码，即供应商物料中的“对方编码”。确认订单时取当时的编码。' },
    expected_on: { label: '预计到货日期', help: '供应商告知的到货日期。' },
    purchase_request_line: { label: '对应采购申请行', help: '为哪张采购申请订购。' },
    asks_request_anew: { label: '重新为申请订购' },
    sales_order_line: { label: '对应销售订单行', help: '为哪个销售订单行采购。收到的货物会为它预留。' },
    work_order_material: forMaterial('为哪张工单的哪种用料采购。收到的货物会为它预留。'),
    work_order_operation: { label: '对应工序', help: '由供应商完成的工单工序。' },
    outside_work: { label: '外协' },
    scrapped_is_paid: { label: '报废也付款', help: '与供应商约定：送回的报废件也算已收。' },
    work_to_do: { label: '加工内容', help: '工单、工序、产品和作业说明。确认订单时取当时的内容。会打印给供应商。' },
  },
  _actions: {
    erp_receive_lines: {
      label: '收货',
      description: '为勾选行的未收货物生成收货单草稿，每个供应商和仓库各一张。',
      resultDialog: {
        title: '收货单草稿',
        acknowledge: '关闭',
        fields: { drafts: '新草稿' },
        columns: { drafts: { number: '收货单', party: '供应商', warehouse: '仓库', lines: '行数' } },
      },
      texts: {
        not_confirmed: { message: '订单尚未确认。' },
        nothing_open: { message: '没有未收的货物。' },
        drafts: { message: '已在这些草稿中：{{ drafts }}。' },
        with_goods: { message: '服务随本订单的货物一起收，而货物还没有收完。' },
      },
      refusals: refusalsOf(ReceiveLines),
    },
    erp_change_purchase_dates: {
      ...CHANGE_DATES,
      submitText: '修改日期',
      params: { expected_on: { label: '预计到货日期', helpText: EMPTY_DATE } },
      refusals: refusalsOf(ChangePurchaseOrderDates),
    },
    erp_bill_purchase_lines: { ...ENTER_BILLS, label: '开账单', refusals: refusalsOf(BillPurchaseLines) },
    erp_settle_purchase_lines: { ...SETTLE_BOUGHT, refusals: refusalsOf(SettlePurchaseLines) },
    erp_credit_purchase_lines: { ...ENTER_CREDITS, refusals: refusalsOf(CreditPurchaseLines) },
  },
  _validations: { ...pricedLineValidations, erp_for_one_of_them: namesOneOfThem('第 {{ record.line_number }} 行') },
  _views: {
    default: { label: '全部明细', bulkActions: { ...bulkActions, ...toBill.to_bill.bulkActions, ...toBill.to_credit.bulkActions, ...DELETE_TICKED } },
    to_receive: { label: '待收货', bulkActions },
    ...toBill,
    not_here: NOT_HERE,
  },
  _sections: orderLineSections,
  _relatedLists: { erp_purchase_bill_line: BILLS, erp_purchase_order_cost: { label: '预计成本' } },
};
