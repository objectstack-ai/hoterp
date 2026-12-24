import type { ObjectTranslationData } from '@objectstack/spec/system';
import { GOODS_LINE, LINE_VALIDATIONS } from '../words.js';

export const erp_purchase_receipt_line: ObjectTranslationData = {
  label: '收货明细',
  pluralLabel: '收货明细',
  description: '从供应商收到或退给供应商的一条订单明细，及其物料的一个批次。',
  fields: { ...GOODS_LINE, purchase_receipt: { label: '收货单', inlineTitle: '明细', relatedListTitle: '明细' } },
  _validations: LINE_VALIDATIONS,
  _views: { default: { label: '全部明细' } },
  _sections: { line: { label: '明细' } },
};
