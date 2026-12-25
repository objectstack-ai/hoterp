import type { ObjectTranslationData } from '@objectstack/spec/system';
import { billOfLine, billTaxFields, TAX_BY_RATE } from '../money-words.js';

export const erp_sales_bill_tax: ObjectTranslationData = {
  label: '客户账单税额',
  pluralLabel: '客户账单税额',
  description: '账单或贷项单上一种税率的税额。',
  fields: {
    sales_bill: billOfLine('sales'),
    ...billTaxFields('sales'),
  },
  _views: { default: { label: TAX_BY_RATE } },
};
