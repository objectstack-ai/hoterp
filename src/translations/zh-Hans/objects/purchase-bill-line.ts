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
    credited_short: { label: '贷记不足', help: '这一行的货物已全部贷记，但其成本中有这一部分没有贷记。只调价格的贷项单会把它消去。' },
    amount_and_what_for: { label: '金额和用途' },
    amount_typed: { label: '金额已改动' },
  },
  _validations: billLineValidations,
  _views: { ...ALL_LINES, credited_short: { label: '贷记不足', emptyState: { title: '没有贷记不足', message: '货物已全部贷记、但成本没有全部贷记的供应商账单明细会列在这里。' } } },
  _sections: billLineSections,
  _relatedLists: { erp_purchase_bill_line: CREDITS },
};
