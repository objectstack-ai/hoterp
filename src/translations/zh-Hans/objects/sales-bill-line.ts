import type { ObjectTranslationData } from '@objectstack/spec/system';
import { ALL_LINES, billLineFields, billLineSections, billLineValidations, billOfLine, CREDITS } from '../money-words.js';

export const erp_sales_bill_line: ObjectTranslationData = {
  label: '客户账单明细',
  pluralLabel: '客户账单明细',
  description: '账单或贷项单上的一种物料或一项费用。',
  fields: {
    sales_bill: billOfLine('sales'),
    ...billLineFields('sales'),
    paper_amount: { label: '金额' },
  },
  _validations: billLineValidations,
  _views: ALL_LINES,
  _sections: billLineSections,
  _relatedLists: { erp_sales_bill_line: CREDITS },
};
