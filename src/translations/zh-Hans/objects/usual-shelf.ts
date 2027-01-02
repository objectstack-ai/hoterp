import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_usual_shelf: ObjectTranslationData = {
  label: '常用货架',
  pluralLabel: '常用货架',
  description: '一种物料在一个仓库里通常放在哪个货架。货物入库的行会自动填上它。',
  fields: { name: { label: '名称' }, item: { label: '物料' }, warehouse: { label: '仓库' }, shelf: { label: '货架' } },
  _views: { default: { label: '常用货架' } },
};
