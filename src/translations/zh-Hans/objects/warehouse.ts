import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_warehouse: ObjectTranslationData = {
  label: '仓库',
  pluralLabel: '仓库',
  description: '单独存放和盘点库存的地方。',
  fields: {
    code: { label: '编码' },
    name: { label: '名称' },
    keeper: { label: '仓库负责人', help: '该仓库有物料库存偏低时会收到通知。' },
    has_shelves: { label: '有货架', help: '只要有一个货架启用，就为“是”。' },
    address: { label: '地址' },
    planned: {
      label: '计划方式',
      help: '计划把一起计划的仓库的库存合并计算。存放退货或损坏货物的仓库请选择“不计划”，否则其中的库存也会计入。',
      options: { with_main: '与主仓库一起', by_itself: '单独计划', with_another: '与其他仓库一起', not_at_all: '不计划' },
    },
    planned_with: { label: '一起计划的仓库', help: '必须是单独计划的仓库。' },
    active: { label: '启用', help: '停用的仓库不参与任何业务。还有库存的仓库不能停用。' },
  },
  _views: { default: { label: '全部仓库' } },
  _sections: { warehouse: { label: '仓库' }, planning: { label: '计划' } },
};
