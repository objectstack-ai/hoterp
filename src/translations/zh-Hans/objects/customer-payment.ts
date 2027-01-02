import type { ObjectTranslationData } from '@objectstack/spec/system';
import { ApproveCustomerPayment, CorrectCustomerPayment, PostCustomerPayment, ProposeReceivables, ReverseCustomerPayment, TakeCustomerPaymentBack } from '../../../actions/index.js';
import { correct, correctionFields, CORRECTIONS, replacesField } from '../correct-words.js';
import { approve, APPROVED_PAYMENT, paymentFields, paymentLists, paymentSections, post, PROPOSE, reverse, REVERSE_PAYMENT, takeApprovalBack, TO_APPROVE } from '../money-words.js';
import { refusalsOf } from '../refusals.js';

export const erp_customer_payment: ObjectTranslationData = {
  label: '收款单',
  pluralLabel: '收款单',
  description: '客户支付的款项，或退给客户的款项。',
  fields: {
    ...correctionFields,
    ...replacesField,
    ...paymentFields('sales'),
    kind: { label: '类型', options: { received: '收款', paid_back: '退款给客户' } },
    customer: { label: '客户' },
  },
  _actions: {
    erp_correct_customer_payment: { ...correct('payment_number', ['to_match', 'written_off']), refusals: refusalsOf(CorrectCustomerPayment) },
    erp_approve_customer_payment: { ...approve('payment_number', '收款单'), ...APPROVED_PAYMENT, refusals: refusalsOf(ApproveCustomerPayment) },
    erp_take_customer_payment_approval_back: { ...takeApprovalBack('payment_number'), refusals: refusalsOf(TakeCustomerPaymentBack) },
    erp_post_customer_payment: { ...post('payment_number', '收款单'), successMessage: '{{ record.payment_number }} 已过账。', refusals: refusalsOf(PostCustomerPayment) },
    erp_reverse_customer_payment: { ...reverse('payment_date', REVERSE_PAYMENT, '收款单'), successMessage: '{{ record.payment_number }} 已由 {{ result.payment_number }} 冲销。', refusals: refusalsOf(ReverseCustomerPayment) },
    erp_propose_receivables: { ...PROPOSE, refusals: refusalsOf(ProposeReceivables) },
    erp_print_payment_receipt: { label: '打印收据', description: '告诉客户款项已收到，以及用于什么。' },
  },
  _views: { default: { label: '全部收款单' }, drafts: { label: '草稿' }, to_approve: TO_APPROVE, corrections: CORRECTIONS },
  _sections: paymentSections('sales'),
  _relatedLists: paymentLists('sales'),
};
