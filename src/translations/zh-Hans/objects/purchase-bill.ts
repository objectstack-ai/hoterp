import type { ObjectTranslationData } from '@objectstack/spec/system';
import { AcceptDifference, ApprovePurchaseBill, ChangePurchaseBillDueDate, CorrectPurchaseBill, CreditPurchaseBill, PayPurchaseBill, PostPurchaseBill, ReversePurchaseBill, TakePurchaseBillBack } from '../../../actions/index.js';
import { correct, correctionFields, CORRECTIONS } from '../correct-words.js';
import { approvalFields, approve, billFields, billLists, billSections, CHANGE_DUE_DATE, ENTER_CREDITS, NOT_POSTED, post, POST_TICKED, reverse, REVERSE_BILL, takeApprovalBack, TO_APPROVE } from '../money-words.js';
import { refusalsOf } from '../refusals.js';

export const erp_purchase_bill: ObjectTranslationData = {
  label: '供应商账单',
  pluralLabel: '供应商账单',
  description: '供应商开来的账单，以及供应商退账的贷项单。',
  fields: {
    ...correctionFields,
    ...billFields('purchase'),
    supplier: { label: '供应商' },
    supplier_bill_number: { label: '对方账单号', help: '供应商单据上的号码。同一供应商的同一号码只能过账一次。' },
    total_on_paper: { label: '纸质单据合计', help: '含税。只有与这张账单的合计一致时才能过账。' },
    another_paper: { label: '另一张单据', help: '过账时提示已有号码几乎相同的单据，而这一张不是同一张时，请勾选。修改号码或供应商后，需要重新勾选。' },
    ...approvalFields('过账前，不含货物的明细行是否需要财务主管批准。'),
    from_spreadsheet: { label: '来自电子表格' },
    spreadsheet_date: { label: '电子表格中的账单日期' },
    difference_accepted_by: { label: '接受差异的人' },
    difference_accepted_at: { label: '接受差异的时间' },
    for_who_sees_costs: { label: '供可查看成本的人' },
    accepted_differences: { label: '接受的差异' },
  },
  _actions: {
    erp_correct_purchase_bill: { ...correct('bill_number', ['other_prices', 'other_units', 'to_match', 'written_off']), refusals: refusalsOf(CorrectPurchaseBill) },
    erp_approve_purchase_bill: {
      ...approve('bill_number', '账单'), description: '批准 {{ record.bill_number }} 中不含货物的部分。批准只对现在的金额有效，改成更高的金额后需要重新批准。',
      successMessage: '{{ record.bill_number }} 中不含货物的部分已批准，含税共 {{ result.amount }}。', refusals: refusalsOf(ApprovePurchaseBill),
    },
    erp_take_purchase_bill_approval_back: { ...takeApprovalBack('bill_number'), refusals: refusalsOf(TakePurchaseBillBack) },
    erp_post_purchase_bill: { ...post('bill_number', '账单'), successMessage: '{{ record.bill_number }} 已过账。', texts: NOT_POSTED, refusals: refusalsOf(PostPurchaseBill) },
    erp_reverse_purchase_bill: { ...reverse('bill_date', REVERSE_BILL, '账单'), successMessage: '{{ record.bill_number }} 已由 {{ result.bill_number }} 冲销。', refusals: refusalsOf(ReversePurchaseBill) },
    erp_pay_purchase_bill: {
      label: '付款',
      description: '为 {{ record.bill_number }} 的未结金额生成付款单草稿。款项付出后再过账。',
      submitText: '生成草稿',
      params: { money_account: { label: '资金账户', helpText: '款项从哪个账户付出。可以在草稿上修改。' } },
      successMessage: '已生成草稿 {{ result.number }}，请核对后过账。',
      outcomeMessages: { not_here: '已生成草稿 {{ result.number }}。已开账单的货物还没有全部收到：{{ result.not_here }}。' },
      refusals: refusalsOf(PayPurchaseBill),
    },
    erp_accept_difference: {
      label: '接受差异',
      confirmText: '确定接受 {{ record.bill_number }} 超出订单的部分？以后修改这张账单时，需要重新接受。',
      successMessage: '已接受 {{ record.bill_number }} 的差异，财务现在可以过账。',
      refusals: refusalsOf(AcceptDifference),
    },
    erp_change_purchase_bill_due_date: { ...CHANGE_DUE_DATE, successMessage: '{{ record.bill_number }} 的到期日已修改。', refusals: refusalsOf(ChangePurchaseBillDueDate) },
    erp_credit_purchase_bill: {
      ...ENTER_CREDITS,
      submitText: '退账',
      params: {
        price_only: { label: '仅退价款', helpText: '只退钱，不退货，例如价格开高了，或者货物是用出库单退回的。草稿包含账单的每一行：请按纸质单据填写金额，并删除其他行。' },
      },
      refusals: refusalsOf(CreditPurchaseBill),
    },
  },
  _validations: {
    erp_only_openings_from_spreadsheet: { message: '只能导入期初账单，每一行的 Kind 都要写 Opening。' },
    erp_number_from_spreadsheet: { message: '缺少对方账单号，每一行都要写。' },
  },
  _views: { default: { label: '全部供应商账单' }, drafts: { label: '草稿', bulkActions: { erp_post_purchase_bill: POST_TICKED } }, to_approve: TO_APPROVE, corrections: CORRECTIONS },
  _sections: billSections('purchase'),
  _relatedLists: billLists('purchase'),
};
