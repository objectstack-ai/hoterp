import type { ObjectTranslationData } from '@objectstack/spec/system';
import {
  BillPurchaseOrders, CancelPurchaseOrder, ClosePurchaseOrder, ConfirmPurchaseOrder, ConfirmPurchaseOrders, CopyPurchaseOrder, CreditPurchaseOrders,
  Receive, ReopenPurchaseOrder,
} from '../../../actions/index.js';
import { CONFIRM, CONFIRM_TICKED, COPY, orderFields } from '../order-words.js';
import { ENTER_BILLS, ENTER_CREDITS, orderMoney, documentsOfOrder, paidInAdvance } from '../money-words.js';
import { approvalFields, approvalSection, approvalViews, approvedByPressing, asked, askedAlthough, wentOnField } from '../approval-words.js';
import { refusalsOf } from '../refusals.js';

const BILL = { erp_bill_purchase_orders: { label: '开账单' }, erp_credit_purchase_orders: { label: ENTER_CREDITS.label } };
const bulkActions = { erp_confirm_purchase_orders: { label: CONFIRM.label, confirmText: '要确认这 {{ count }} 张订单吗？确认后如需修改，要先重新打开。' } };

export const erp_purchase_order: ObjectTranslationData = {
  label: '采购订单',
  pluralLabel: '采购订单',
  description: '向供应商订购的货物和服务，以及已经收到多少。',
  fields: {
    ...approvalFields,
    ...askedAlthough,
    ...wentOnField,
    ...orderFields,
    ...orderMoney,
    delivered: { label: '收货进度', help: '待补收的数量不计算在内。', options: { nothing: '未收', partly: '部分收货', all: '全部收货' } },
    supplier: { label: '供应商', help: '更换草稿的供应商时，明细行上的价格保持不变（从框架订单取货的行除外），税率重新选取。' },
    currency: { label: '币种', help: '供应商的币种；供应商没有币种时，使用公司的币种。订单有明细行后不能再修改。' },
    payment_terms: { label: '付款条件', help: '留空时，账单使用供应商的付款条件。要求当天付款的，请选 0 天的付款条件。' },
    warehouse: { label: '仓库', help: '明细行没有另选仓库时，货物收到这里。已有的行保持原来的仓库。' },
    deliver_to: { label: '送货至', help: '各明细行的仓库及其地址，以订单确认时为准。' },
    confirmed_anyway_by: { label: '仍然确认的人', help: '别的订单已经为同一张采购申请订购，此人仍然确认了这张订单。下次确认时重新记录。' },
    confirmed_anyway_at: { label: '仍然确认的时间' },
    ordered_already: { label: '当时已订购', help: '按这张订单的行列出：为同一采购申请行订购的行号和物料，以及当时别的订单已为它订购的数量，以物料的基本单位计。是哪张采购申请，见该行的“对应采购申请行”。' },
    drafts_asking_too: { label: '当时也要订购的草稿', help: '按这张订单的行列出：为同一采购申请行订购的行号和物料，以及当时别的草稿要为它订购的数量，以物料的基本单位计。是哪张采购申请，见该行的“对应采购申请行”。' },
    has_outside_work: { label: '有外协加工', help: '确认订单时，其中有为工单订购的外协加工。' },
  },
  _actions: {
    erp_confirm_purchase_order: {
      ...CONFIRM,
      params: { ...CONFIRM.params, confirm_anyway: { label: '仍然确认', helpText: '即使别的订单已经为同一张采购申请订购，而这张订单要订的超过它们剩下的数量。' } },
      outcomeMessages: {
        ...asked('order_number', '确认'), ...approvedByPressing,
        approved_without_price: '你已批准 {{ record.order_number }}，订单已确认。以下各行没有价格：{{ result.lines }}。不算这些行，含税合计 {{ result.total }}。',
      },
      refusals: refusalsOf(ConfirmPurchaseOrder),
    },
    erp_confirm_purchase_orders: {
      ...CONFIRM_TICKED,
      description: '确认勾选的草稿。',
      refusals: refusalsOf(ConfirmPurchaseOrders),
    },
    erp_receive: {
      label: '收货',
      description: '为未收的货物生成收货单草稿，每个仓库一张。',
      successMessage: '已生成收货单草稿 {{ result.drafts }}，包含未收的货物。',
      outcomeMessages: {
        several: '已生成收货单草稿 {{ result.drafts }}，包含未收的货物，每个仓库一张。',
        held: '已生成收货单草稿 {{ result.drafts }}，包含未收的货物。未包含：{{ result.left_out }}，已在这些草稿中：{{ result.held_by }}。',
      },
      refusals: refusalsOf(Receive),
    },
    erp_reopen_purchase_order: {
      label: '重新打开',
      confirmText: '确定重新打开 {{ record.order_number }} 进行修改？重新确认之前不能为它收货。',
      successMessage: '现在可以修改 {{ record.order_number }}，改好后请确认。',
      refusals: refusalsOf(ReopenPurchaseOrder),
    },
    erp_close_purchase_order: {
      label: '关闭',
      confirmText: '确定关闭 {{ record.order_number }}？未收的货物将不再收货。',
      successMessage: '{{ record.order_number }} 已关闭。',
      refusals: refusalsOf(ClosePurchaseOrder),
    },
    erp_cancel_purchase_order: {
      label: '取消订单',
      confirmText: '确定取消 {{ record.order_number }}？取消后不能恢复。已有收货的订单请改为关闭。',
      successMessage: '{{ record.order_number }} 已取消。',
      refusals: refusalsOf(CancelPurchaseOrder),
    },
    erp_copy_purchase_order: {
      ...COPY,
      outcomeMessages: { without_outside_work: '已新建草稿 {{ result.order_number }}，不含外协行：{{ result.left_out }}。请在工单上使用“订购外协”。' },
      refusals: refusalsOf(CopyPurchaseOrder),
    },
    erp_bill_purchase_orders: { ...ENTER_BILLS, label: '开账单', refusals: refusalsOf(BillPurchaseOrders) },
    erp_credit_purchase_orders: { ...ENTER_CREDITS, refusals: refusalsOf(CreditPurchaseOrders) },
    erp_print_purchase_order: { label: '打印订单', description: '给供应商的订单。' },
  },
  _views: { ...approvalViews, default: { label: '全部采购订单', bulkActions: { ...bulkActions, ...BILL } }, confirmed: { label: '已确认', bulkActions: BILL }, drafts: { label: '草稿', bulkActions } },
  _sections: { ...approvalSection, order: { label: '订单' }, lines: { label: '明细' }, more: { label: '其他' }, anyway: { label: '仍然确认' } },
  _relatedLists: { erp_purchase_order_line: { label: '明细' }, ...documentsOfOrder('purchase'), ...paidInAdvance('purchase') },
};
