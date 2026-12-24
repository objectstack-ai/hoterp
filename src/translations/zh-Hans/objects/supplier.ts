import type { ObjectTranslationData } from '@objectstack/spec/system';
import { PARTY } from '../words.js';

export const erp_supplier: ObjectTranslationData = {
  label: '供应商',
  pluralLabel: '供应商',
  description: '供应货物的公司或个人。',
  ...PARTY,
  _views: { default: { label: '启用的供应商' }, all: { label: '全部供应商' } },
  _relatedLists: { erp_supplier_item: { label: '物料' } },
};
