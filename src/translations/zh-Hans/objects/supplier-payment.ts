import type { ObjectTranslationData } from '@objectstack/spec/system';
import { PostSupplierPayment, ProposePayables, ReverseSupplierPayment } from '../../../actions/index.js';
import { paymentFields, paymentLists, paymentSections, post, PROPOSE, reverse, REVERSE_PAYMENT } from '../money-words.js';
import { refusalsOf } from '../refusals.js';

export const erp_supplier_payment: ObjectTranslationData = {
  label: '付款单',
  pluralLabel: '付款单',
  description: '付给供应商的款项，或供应商退回的款项。',
  fields: {
    ...paymentFields('purchase'),
    kind: { label: '类型', options: { paid: '付款', received_back: '供应商退款' } },
    supplier: { label: '供应商' },
  },
  _actions: {
    erp_post_supplier_payment: { ...post('payment_number', '付款单'), successMessage: '{{ record.payment_number }} 已过账。', refusals: refusalsOf(PostSupplierPayment) },
    erp_reverse_supplier_payment: { ...reverse('payment_date', REVERSE_PAYMENT, '付款单'), successMessage: '{{ record.payment_number }} 已由 {{ result.payment_number }} 冲销。', refusals: refusalsOf(ReverseSupplierPayment) },
    erp_propose_payables: { ...PROPOSE, refusals: refusalsOf(ProposePayables) },
  },
  _views: { default: { label: '全部付款单' }, drafts: { label: '草稿' } },
  _sections: paymentSections('purchase'),
  _relatedLists: paymentLists('purchase'),
};
