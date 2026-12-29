import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_item_made_from: ObjectTranslationData = {
  label: '生产来源',
  pluralLabel: '生产来源',
  description: '哪些物料曾经用来生产哪些物料。',
  fields: { name: { label: '名称' }, item: { label: '所用物料' }, product: { label: '所产物料' }, since: { label: '最早日期' } },
};
