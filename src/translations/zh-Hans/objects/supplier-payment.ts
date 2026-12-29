import type { ObjectTranslationData } from '@objectstack/spec/system';
import { ApproveSupplierPayment, CorrectSupplierPayment, PostSupplierPayment, ProposePayables, ReverseSupplierPayment, TakeSupplierPaymentBack } from '../../../actions/index.js';
import { correct, correctionFields, CORRECTIONS } from '../correct-words.js';
import { approve, APPROVED_PAYMENT, paymentFields, paymentLists, paymentSections, post, PROPOSE, reverse, REVERSE_PAYMENT, takeApprovalBack, TO_APPROVE } from '../money-words.js';
import { refusalsOf } from '../refusals.js';

export const erp_supplier_payment: ObjectTranslationData = {
  label: '付款单',
  pluralLabel: '付款单',
  description: '付给供应商的款项，或供应商退回的款项。',
  fields: {
    ...correctionFields,
    ...paymentFields('purchase'),
    kind: { label: '类型', options: { paid: '付款', received_back: '供应商退款' } },
    supplier: { label: '供应商' },
    approved_hold_at: { label: '批准时的暂停自', help: '批准时，给该供应商的付款已从这个时间起暂停。' },
    payments_held_because: { label: '已暂停付款', help: '因为这个原因，给该供应商的付款已暂停。需要财务主管解除暂停，或批准这笔付款。' },
  },
  _actions: {
    erp_correct_supplier_payment: { ...correct('payment_number', ['to_match', 'written_off']), refusals: refusalsOf(CorrectSupplierPayment) },
    erp_approve_supplier_payment: { ...approve('payment_number', '付款单'), ...APPROVED_PAYMENT, refusals: refusalsOf(ApproveSupplierPayment) },
    erp_take_supplier_payment_approval_back: { ...takeApprovalBack('payment_number'), refusals: refusalsOf(TakeSupplierPaymentBack) },
    erp_post_supplier_payment: { ...post('payment_number', '付款单'), successMessage: '{{ record.payment_number }} 已过账。', refusals: refusalsOf(PostSupplierPayment) },
    erp_reverse_supplier_payment: { ...reverse('payment_date', REVERSE_PAYMENT, '付款单'), successMessage: '{{ record.payment_number }} 已由 {{ result.payment_number }} 冲销。', refusals: refusalsOf(ReverseSupplierPayment) },
    erp_propose_payables: { ...PROPOSE, refusals: refusalsOf(ProposePayables) },
  },
  _views: { default: { label: '全部付款单' }, drafts: { label: '草稿' }, to_approve: TO_APPROVE, corrections: CORRECTIONS },
  _sections: paymentSections('purchase'),
  _relatedLists: paymentLists('purchase'),
};
