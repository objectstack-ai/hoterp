import type { ObjectTranslationData } from '@objectstack/spec/system';
import { billOfLine, billTaxFields, TAX_BY_RATE } from '../money-words.js';

export const erp_purchase_bill_tax: ObjectTranslationData = {
  label: '供应商账单税额',
  pluralLabel: '供应商账单税额',
  description: '账单或贷项单上一种税率的税额。',
  fields: {
    purchase_bill: billOfLine('purchase'),
    ...billTaxFields('purchase'),
    tax_typed: { label: '税额已改动' },
  },
  _views: { default: { label: TAX_BY_RATE } },
};
