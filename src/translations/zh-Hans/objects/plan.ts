import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_plan: ObjectTranslationData = {
  label: '计划',
  pluralLabel: '计划',
  description: '现有计划的计算时间，以及它包括哪些仓库。',
  fields: {
    key: { label: '计划', options: { plan: '现有计划' } },
    calculated_at: { label: '计算时间', help: '此后录入或过账的内容，要到下一次计划才会计入。' },
    calculated_by: { label: '由哪次计算得出' },
    places: { label: '一起计划的仓库', help: '每个计划地点，以及库存、需求和订单合并计算的仓库。' },
    left_out: { label: '未计入', help: '不计划的仓库，以及归属于已停用仓库的仓库。' },
    writing_run: { label: '正在写入的计算' },
    writing_attempt: { label: '正在写入的尝试' },
    accepted_count: { label: '采纳次数' },
  },
  _views: { default: { label: '现有计划', emptyState: { title: '还没有计划', message: '第一次计算完成后，计划会显示在这里。' } } },
  _sections: { plan: { label: '计划' }, warehouses: { label: '仓库' } },
};
