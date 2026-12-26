import type { ObjectTranslationData } from '@objectstack/spec/system';
import { ALL_LINES, paymentLineFields } from '../money-words.js';

export const erp_customer_payment_line: ObjectTranslationData = {
  label: '收款单明细',
  pluralLabel: '收款单明细',
  description: '收款单中用于一张账单或一张订单的部分。',
  fields: { ...paymentLineFields('sales'), paper_document: { label: '用途' }, paper_amount: { label: '金额' } },
  _views: ALL_LINES,
};
