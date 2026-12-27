import type { TranslationData } from '@objectstack/spec/system';

/** The Chinese of `src/datasets/planning.dataset.ts`. */
export const planningDatasets: TranslationData['datasets'] = {
  erp_suggestion: {
    label: '计划建议',
    dimensions: {
      kind: { label: '类型', description: '订购或生产。' },
      status: { label: '状态', description: '未处理，或已采纳：已经为它生成了草稿。' },
      item: { label: '物料', description: '要订购或生产的物料。' },
      supplier: { label: '供应商', description: '物料的首选供应商。' },
      start_on: { label: '订购或开工日期', description: '最晚应该订购或开工的日期。' },
      needed_on: { label: '需要日期', description: '需要用到它的日期。' },
    },
    measures: { suggestions: { label: '建议数', description: '计划建议的数量。' } },
  },
  erp_plan: {
    label: '当前计划',
    dimensions: { calculated_at: { label: '计算时间', description: '当前计划是什么时候计算的。' } },
    measures: { plans: { label: '计划数', description: '只有一个；还没有计算过时为零。' } },
  },
  erp_planning_run: {
    label: '计划计算',
    dimensions: {
      status: { label: '状态', description: '等待中、运行中、已完成或失败。' },
      asked_at: { label: '发起时间', description: '由某人或系统定时发起的时间。' },
    },
    measures: { runs: { label: '计算次数', description: '计算计划的次数。' } },
  },
};
