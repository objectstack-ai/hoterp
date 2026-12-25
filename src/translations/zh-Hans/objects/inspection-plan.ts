import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_inspection_plan: ObjectTranslationData = {
  label: '检验方案',
  pluralLabel: '检验方案',
  description: '货物要检验什么、上下限是多少，以及要查看多少。',
  fields: {
    name: { label: '名称', help: '例如板材表面和厚度。' },
    responsible: { label: '负责人', help: '按这个方案检验后有货物被扣留时通知此人，待检的货物也向此人询问。' },
    look_at_percent: { label: '抽检比例', help: '取出多少货物查看，按百分比。只供检验员参考，不决定任何结果。' },
    look_at_least: { label: '最少数量', help: '按物料的基本单位，不会超过实际数量。' },
    instructions: { label: '说明' },
    active: { label: '启用', help: '停用的方案不能再选用。' },
    last_check: { label: '最后项目序号' },
  },
  _views: { default: { label: '启用的检验方案' }, all: { label: '全部检验方案' } },
  _sections: { plan: { label: '检验方案' }, checks: { label: '检验项目' } },
  _relatedLists: { 'erp_item.inspect_when_received': { label: '收货时检验的物料' }, 'erp_item.inspect_when_returned': { label: '客户退货时检验的物料' }, 'erp_item.inspect_when_made': { label: '生产完成时检验的物料' } },
};
