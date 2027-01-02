import type { ObjectTranslationData } from '@objectstack/spec/system';
import { document, lineValidations, movedLine, orderOfLine } from '../order-words.js';
import { shelfOfLine, TAKEN_OR_PUT_BACK } from '../shelf-words.js';

export const erp_delivery_line: ObjectTranslationData = {
  label: '发货明细',
  pluralLabel: '发货明细',
  description: '发给客户或由客户退回的一个订单行，及其物料的一个批次。',
  fields: { name: { label: '名称' }, delivery: document('发货单'), ...movedLine, ...shelfOfLine(TAKEN_OR_PUT_BACK), ...orderOfLine('sales_order') },
  _validations: lineValidations,
  _views: { default: { label: '全部明细' } },
  _sections: { line: { label: '明细' } },
};
