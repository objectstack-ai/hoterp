import type { ObjectTranslationData } from '@objectstack/spec/system';
import {
  ApproveCredit, AskForDepositAgain, BillSalesOrders, CancelSalesOrder, CloseSalesOrder, ConfirmSalesOrder, ConfirmSalesOrders, CopySalesOrder, CreditSalesOrders,
  Deliver, DeliverWithoutDeposit, MakeMissing, ReleaseStock, ReopenSalesOrder, RequestMissing, ReserveStock, TakeApprovalBack,
} from '../../../actions/index.js';
import { withLate } from '../../../posting/late.js';
import { requestOutcomes } from '../../../actions/make-request.action.js';
import { CONFIRM, CONFIRM_TICKED, COPY, LATE_WORDS, orderFields, RESERVE_DAYS_AHEAD } from '../order-words.js';
import { MAKE_BILLS, MAKE_CREDITS, orderMoney, documentsOfOrder, paidInAdvance } from '../money-words.js';
import { approvalFields, approvalSection, approvalViews, approvedByPressing, asked, wentOnField } from '../approval-words.js';
import { refusalsOf } from '../refusals.js';
import { MADE_FOR_LINES } from '../words.js';

const BILL = { erp_bill_sales_orders: { label: '开账单' }, erp_credit_sales_orders: { label: MAKE_CREDITS.label } };
const bulkActions = { erp_confirm_sales_orders: { label: CONFIRM.label, confirmText: '要确认这 {{ count }} 张订单吗？最早承诺交货的订单先预留库存。确认后如需修改，要先重新打开。' } };

export const erp_sales_order: ObjectTranslationData = {
  label: '销售订单',
  pluralLabel: '销售订单',
  description: '客户订购的货物和服务，以及已经发出多少。',
  fields: {
    ...approvalFields,
    ...wentOnField,
    ...orderFields,
    ...orderMoney,
    delivered: { label: '发货进度', help: '待补发的数量不计算在内。', options: { nothing: '未发', partly: '部分发货', all: '全部发货' } },
    customer: { label: '客户', help: '更换草稿的客户时，明细行上的价格保持不变（从框架订单取货的行除外），税率重新选取。' },
    customer_order_number: { label: '客户订单号', help: '客户订单上的号码。' },
    customer_address: { label: '送货地点', help: '客户的其他地址。留空时使用客户自己的收货地址。' },
    delivery_address: { label: '收货地址', help: '留空时自动填入，可以修改。' },
    currency: { label: '币种', help: '客户的币种；客户没有币种时，使用公司的币种。订单有明细行后不能再修改。' },
    payment_terms: { label: '付款条件', help: '留空时，账单使用客户的付款条件。要求当天付款的，请选 0 天的付款条件。' },
    warehouse: { label: '仓库', help: '明细行没有另选仓库时，货物从这里发出。已有的行保持原来的仓库。' },
    reserve_days_ahead: RESERVE_DAYS_AHEAD,
    reserve_stock: {
      label: '预留库存',
      help: '选“确认时”，订单立即预留未被预留的库存，其余的轮到时再预留。选“手动”，有人按“预留”之前什么都不预留。',
      options: { when_confirmed: '确认时', by_hand: '手动' },
    },
    deposit_percent: { label: '定金', help: '客户预先支付的款项，按含税合计的百分比填写。' },
    deposit_amount: { label: '定金金额', help: '按含税合计计算。订单重新打开后，按上次确认时的含税合计计算。' },
    deposit_waived_amount: { label: '不等定金发货：定金金额', help: '财务主管允许这张订单在这笔定金没有收齐时发货。确认时要求的定金更高，就不再有效。' },
    deposit_waived_by: { label: '放行人' },
    deposit_waived_at: { label: '放行时间' },
    confirmed_total_with_tax: { label: '已确认含税合计' },
    credit_approved_total: { label: '信用批准金额', help: '财务主管允许这张订单在此含税合计以内确认，不管客户欠多少。已开账单的货物按账单的价格计算。' },
    credit_approved_by: { label: '信用批准人' },
    credit_approved_at: { label: '信用批准时间' },
  },
  _actions: {
    erp_deliver_without_deposit: {
      label: '不等定金发货',
      confirmText: '{{ record.order_number }} 的定金还没有收齐，确定允许发货吗？在确认时要求更高的定金之前一直有效。',
      successMessage: '{{ record.order_number }} 可以不等定金发货。',
      outcomeMessages: { is_in: '{{ record.order_number }} 的定金已经收齐，可以发货。没有任何改动。' },
      refusals: refusalsOf(DeliverWithoutDeposit),
    },
    erp_ask_for_deposit_again: {
      label: '重新要求定金',
      confirmText: '确定让 {{ record.order_number }} 重新等待定金吗？已经发出的货物不变。',
      successMessage: '{{ record.order_number }} 重新等待定金。',
      refusals: refusalsOf(AskForDepositAgain),
    },
    erp_confirm_sales_order: {
      ...CONFIRM,
      outcomeMessages: withLate({
        ...asked('order_number', '确认'),
        later: '{{ record.order_number }} 已确认。以下各行的日期在 {{ result.days }} 天以后，暂时不会为它们预留更多库存：{{ result.lines }}。',
        ...approvedByPressing,
        approved_later: '你已批准 {{ record.order_number }}，含税合计 {{ result.total }}，订单已确认。以下各行的日期在 {{ result.days }} 天以后，暂时不会为它们预留更多库存：{{ result.lines }}。',
      }, '{{ record.order_number }} 已确认。', '该客户有逾期款项：\n{{ result.late }}'),
      texts: LATE_WORDS,
      refusals: refusalsOf(ConfirmSalesOrder),
    },
    erp_confirm_sales_orders: {
      ...CONFIRM_TICKED,
      texts: { ...CONFIRM_TICKED.texts, ...LATE_WORDS },
      outcomeMessages: { late: '已确认。以下客户有逾期款项：\n{{ result.late }}', late_and_waiting: '以下客户有逾期款项：\n{{ result.late }}' },
      description: '确认勾选的草稿，最早承诺交货的订单先确认。',
      refusals: refusalsOf(ConfirmSalesOrders),
    },
    erp_deliver: {
      label: '发货',
      description: '为现在可以发的货物生成发货单草稿，每个仓库一张。',
      successMessage: '已生成发货单草稿 {{ result.drafts }}，包含现在可以发的货物。',
      outcomeMessages: {
        several: '已生成发货单草稿 {{ result.drafts }}，包含现在可以发的货物，每个仓库一张。',
        not_on_hand: '已生成发货单草稿 {{ result.drafts }}，包含现在可以发的货物。没有库存：{{ result.not_on_hand }}。',
        held: '已生成发货单草稿 {{ result.drafts }}，包含现在可以发的货物。未包含：{{ result.left_out }}，已由 {{ result.held_by }} 占用。',
        held_and_not_on_hand:
          '已生成发货单草稿 {{ result.drafts }}，包含现在可以发的货物。未包含：{{ result.left_out }}，已由 {{ result.held_by }} 占用。没有库存：{{ result.not_on_hand }}。',
        aside: '已生成发货单草稿 {{ result.drafts }}，包含现在可以发的货物。以下货物待检、已扣留或批次已冻结，目前不能使用：{{ result.aside }}。',
        aside_and_not_on_hand: '已生成发货单草稿 {{ result.drafts }}，包含现在可以发的货物。以下货物待检、已扣留或批次已冻结，目前不能使用：{{ result.aside }}。没有库存：{{ result.not_on_hand }}。',
        aside_and_held: '已生成发货单草稿 {{ result.drafts }}，包含现在可以发的货物。以下货物待检、已扣留或批次已冻结，目前不能使用：{{ result.aside }}。未包含：{{ result.left_out }}，已由 {{ result.held_by }} 占用。',
        aside_held_and_not_on_hand:
          '已生成发货单草稿 {{ result.drafts }}，包含现在可以发的货物。以下货物待检、已扣留或批次已冻结，目前不能使用：{{ result.aside }}。未包含：{{ result.left_out }}，已由 {{ result.held_by }} 占用。没有库存：{{ result.not_on_hand }}。',
      },
      refusals: refusalsOf(Deliver),
    },
    erp_reserve_stock: {
      label: '预留',
      description: '为这张订单的未发货物预留未被预留的库存，其余的以后轮到时再预留。',
      successMessage: '已为 {{ record.order_number }} 预留当时未被预留的库存。',
      refusals: refusalsOf(ReserveStock),
    },
    erp_release_stock: {
      label: '释放预留',
      confirmText: '确定释放为 {{ record.order_number }} 预留的全部库存？之后它不会再自动预留。',
      successMessage: '{{ record.order_number }} 已没有预留库存。',
      refusals: refusalsOf(ReleaseStock),
    },
    erp_reopen_sales_order: {
      label: '重新打开',
      confirmText: '确定重新打开 {{ record.order_number }} 进行修改？重新确认之前不能为它发货。',
      successMessage: '现在可以修改 {{ record.order_number }}，改好后请确认。',
      refusals: refusalsOf(ReopenSalesOrder),
    },
    erp_close_sales_order: {
      label: '关闭',
      confirmText: '确定关闭 {{ record.order_number }}？未发的货物将不再发货。',
      successMessage: '{{ record.order_number }} 已关闭。',
      refusals: refusalsOf(CloseSalesOrder),
    },
    erp_cancel_sales_order: {
      label: '取消订单',
      confirmText: '确定取消 {{ record.order_number }}？取消后不能恢复。已有发货的订单请改为关闭。',
      successMessage: '{{ record.order_number }} 已取消。',
      refusals: refusalsOf(CancelSalesOrder),
    },
    erp_request_missing: {
      label: '申请缺少的货物',
      description: '为这张订单还缺少、库存、采购和生产都没有覆盖的货物生成一张采购申请草稿。',
      successMessage: '{{ result.request }} 是缺货的采购申请草稿。请核对后提交。',
      outcomeMessages: requestOutcomes('{{ result.request }} 是缺货的采购申请草稿。请核对后提交。', {
        planned: '以下物料按需求计划，不在其中：{{ result.planned }}。请查看“计划建议”的视图“采购建议”。',
        drafts: '以下草稿已经覆盖的货物，不在其中：{{ result.drafts }}。',
        partly: '以下草稿中已有一部分，这里只是其余的数量：{{ result.partly }}。',
      }, ''),
      refusals: refusalsOf(RequestMissing),
    },
    erp_make_missing: {
      label: '生产缺少的货物',
      description: '为每个缺货且有使用中的物料清单的行生成一张生产工单草稿。',
      resultDialog: MADE_FOR_LINES,
      refusals: refusalsOf(MakeMissing),
    },
    erp_copy_sales_order: { ...COPY, refusals: refusalsOf(CopySalesOrder) },
    erp_bill_sales_orders: { ...MAKE_BILLS, label: '开账单', description: '为已发货而还没有开账单的内容生成账单草稿。', refusals: refusalsOf(BillSalesOrders) },
    erp_credit_sales_orders: { ...MAKE_CREDITS, description: '为已开账单而已退回的内容生成贷项单草稿，最新的账单在前。', refusals: refusalsOf(CreditSalesOrders) },
    erp_approve_credit: {
      label: '批准信用',
      confirmText: '客户已被冻结或超过信用额度，仍允许确认 {{ record.order_number }} 并发货？以更高的合计再次确认后，需要重新批准。',
      successMessage: '已批准 {{ record.order_number }} 的信用。',
      refusals: refusalsOf(ApproveCredit),
    },
    erp_take_approval_back: {
      label: '撤回批准',
      confirmText: '撤回 {{ record.order_number }} 的信用批准？已确认和已发货的内容保持不变。以后再确认和发货时，按没有批准过的订单处理。',
      successMessage: '已撤回 {{ record.order_number }} 的信用批准。',
      refusals: refusalsOf(TakeApprovalBack),
    },
    erp_print_deposit_request: { label: '打印定金请求', description: '请客户支付定金。打印它不会产生应收款。' },
    erp_print_sales_order: { label: '打印订单确认书', description: '给客户的订单确认书。订单从未确认过时打印为报价单。' },
  },
  _views: { ...approvalViews, default: { label: '全部销售订单', bulkActions: { ...bulkActions, ...BILL } }, confirmed: { label: '已确认', bulkActions: BILL }, drafts: { label: '草稿', bulkActions } },
  _sections: { ...approvalSection, order: { label: '订单' }, lines: { label: '明细' }, delivery: { label: '发货' }, credit: { label: '定金与信用' } },
  _relatedLists: { erp_sales_order_line: { label: '明细' }, ...documentsOfOrder('sales'), ...paidInAdvance('sales') },
};
