import type { ObjectTranslationData } from '@objectstack/spec/system';
import { document, lineValidations, movedLine } from '../order-words.js';
import { holdOfLine } from '../quality-words.js';

export const erp_purchase_receipt_line: ObjectTranslationData = {
  label: '收货明细',
  pluralLabel: '收货明细',
  description: '供应商送来或退回供应商的一个订单行，及其物料的一个批次。',
  fields: { name: { label: '名称' }, purchase_receipt: document('收货单'), ...movedLine, hold: holdOfLine },
  _validations: lineValidations,
  _views: { default: { label: '全部明细' } },
  _sections: { line: { label: '明细' } },
};
