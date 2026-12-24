import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_equipment_group: ObjectTranslationData = {
  label: '设备组',
  pluralLabel: '设备组',
  description: '用于在列表和报表中对设备分组。',
  fields: { name: { label: '名称' } },
  _views: { default: { label: '全部设备组' } },
};
