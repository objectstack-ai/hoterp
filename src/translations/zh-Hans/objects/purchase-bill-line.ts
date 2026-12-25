import type { ObjectTranslationData } from '@objectstack/spec/system';
import { ALL_LINES, billLineFields, billLineSections, billLineValidations, billOfLine, CREDITS } from '../money-words.js';

export const erp_purchase_bill_line: ObjectTranslationData = {
  label: '供应商账单明细',
  pluralLabel: '供应商账单明细',
  description: '账单或贷项单上的一种物料或一项费用。',
  fields: {
    purchase_bill: billOfLine('purchase'),
    ...billLineFields('purchase'),
    for_goods_sent_back: { label: '对应退回的货物', help: '用于贷项单：货物是用出入库单退回的，而不是用收货单的退货。这种贷项单不改变成本。' },
    amount_typed: { label: '金额已改动' },
  },
  _validations: billLineValidations,
  _views: ALL_LINES,
  _sections: billLineSections,
  _relatedLists: { erp_purchase_bill_line: CREDITS },
};
