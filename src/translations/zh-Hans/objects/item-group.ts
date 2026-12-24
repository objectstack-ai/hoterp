import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_item_group: ObjectTranslationData = {
  label: '物料组',
  pluralLabel: '物料组',
  description: '为列表、报表和盘点给物料分组。一个组可以属于另一个组。',
  fields: {
    name: { label: '名称' },
    parent_group: { label: '上级组', help: '最上层的组留空。' },
  },
  _views: { default: { label: '全部物料组' } },
};
