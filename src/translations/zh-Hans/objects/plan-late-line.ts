import type { ObjectTranslationData } from '@objectstack/spec/system';
import { PLANNED_ITEM, WAITS_FOR } from '../planning-words.js';

export const erp_plan_late_line: ObjectTranslationData = {
  label: '延迟的订单明细',
  pluralLabel: '将延迟的客户订单',
  description: '按最近一次计划，不能按期交货的销售订单明细。',
  fields: {
    ...PLANNED_ITEM,
    document: { label: '订单明细' },
    customer: { label: '客户' },
    sales_order: { label: '销售订单' },
    sales_order_line: { label: '销售订单明细' },
    quantity: { label: '数量', help: '这条明细还没有发货的数量。' },
    day: { label: '应交日期', help: '承诺日期；没有承诺时为客户期望的日期。' },
    possible_on: { label: '可交日期', help: '全部备齐的日期。等待无法计划的物料时为空。' },
    waits_for: WAITS_FOR,
  },
  _views: { default: { label: '将延迟的客户订单', emptyState: { title: '没有延迟', message: '计划无法在交货日前备齐的销售订单明细会显示在这里。' } } },
  _sections: { line: { label: '订单明细' }, days: { label: '日期' } },
};
