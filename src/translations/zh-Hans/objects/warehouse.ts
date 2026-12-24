import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_warehouse: ObjectTranslationData = {
  label: '仓库',
  pluralLabel: '仓库',
  description: '单独存放和盘点库存的地方。',
  fields: {
    code: { label: '编码' },
    name: { label: '名称' },
    keeper: { label: '仓库负责人', help: '该仓库有物料库存偏低时会收到通知。' },
    address: { label: '地址' },
    active: { label: '启用', help: '停用的仓库不参与任何业务。还有库存的仓库不能停用。' },
  },
  _views: { default: { label: '全部仓库' } },
  _sections: { warehouse: { label: '仓库' } },
};
