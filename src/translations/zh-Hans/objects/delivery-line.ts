import type { ObjectTranslationData } from '@objectstack/spec/system';
import { GOODS_LINE, LINE_VALIDATIONS } from '../words.js';

export const erp_delivery_line: ObjectTranslationData = {
  label: '发货明细',
  pluralLabel: '发货明细',
  description: '发给客户或由客户退回的一条订单明细，及其物料的一个批次。',
  fields: { ...GOODS_LINE, delivery: { label: '发货单', inlineTitle: '明细', relatedListTitle: '明细' } },
  _validations: LINE_VALIDATIONS,
  _views: { default: { label: '全部明细' } },
  _sections: { line: { label: '明细' } },
};
