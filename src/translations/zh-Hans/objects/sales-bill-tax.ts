import type { ObjectTranslationData } from '@objectstack/spec/system';
import { billOfLine, billTaxFields, TAX_BY_RATE } from '../money-words.js';

export const erp_sales_bill_tax: ObjectTranslationData = {
  label: '客户账单税额',
  pluralLabel: '客户账单税额',
  description: '账单或贷项单上一种税率的税额。',
  fields: {
    sales_bill: billOfLine('sales'),
    ...billTaxFields('sales'),
    paper_taxed_amount: { label: '计税金额' },
    paper_tax: { label: '税额' },
  },
  _views: { default: { label: TAX_BY_RATE } },
};
