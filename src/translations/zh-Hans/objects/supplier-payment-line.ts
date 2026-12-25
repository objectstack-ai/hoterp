import type { ObjectTranslationData } from '@objectstack/spec/system';
import { ALL_LINES, paymentLineFields } from '../money-words.js';

export const erp_supplier_payment_line: ObjectTranslationData = {
  label: '付款单明细',
  pluralLabel: '付款单明细',
  description: '付款单中用于一张账单或一张订单的部分。',
  fields: paymentLineFields('purchase'),
  _views: ALL_LINES,
};
