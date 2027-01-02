import type { ObjectTranslationData } from '@objectstack/spec/system';
import { SeePlanMessages } from '../../../actions/index.js';
import { PLANNED_ITEM } from '../planning-words.js';
import { refusalsOf } from '../refusals.js';

const bulkActions = { erp_see_plan_messages: { label: '已看过' } };

export const erp_plan_message: ObjectTranslationData = {
  label: '计划提醒',
  pluralLabel: '计划提醒',
  description: '计划对已有的订单、采购申请或生产工单的提醒。',
  fields: {
    ...PLANNED_ITEM,
    kind: { label: '提醒', options: { needed_earlier: '需要提前', too_early: '到得过早', less_needed: '需求减少', not_needed: '不再需要', still_a_draft: '仍是草稿' } },
    document: { label: '关于' },
    purchase_order: { label: '采购订单' },
    purchase_order_line: { label: '采购订单明细' },
    purchase_request: { label: '采购申请' },
    purchase_request_line: { label: '采购申请明细' },
    work_order: { label: '生产工单' },
    quantity: { label: '已订数量' },
    day: { label: '到货或完工日期', help: '最早为今天：早该到的，按今天到计算。' },
    wanted_quantity: { label: '足够的数量' },
    wanted_on: { label: '期望日期', help: '“仍是草稿”时，是最晚应订购或开工的日期。' },
    rests_on_day: { label: '单据日期' },
    rests_on_wanted: { label: '需求日期' },
    seen_by: { label: '查看人' },
    seen_at: { label: '查看时间', help: '在内容有变化之前不再显示。“仍是草稿”七天后会再次显示。' },
  },
  _actions: {
    erp_see_plan_messages: { label: '已看过', description: '在内容有变化之前不再显示这些提醒。“仍是草稿”七天后会再次显示。', refusals: refusalsOf(SeePlanMessages) },
  },
  _views: { default: { label: '全部提醒', bulkActions, emptyState: { title: '没有提醒', message: '在途采购或生产不再符合需求时，提醒会显示在这里。' } }, to_see: { label: '计划提醒', emptyState: { title: '没有提醒', message: '在途采购或生产不再符合需求时，提醒会显示在这里。' }, bulkActions } },
  _sections: { message: { label: '提醒' }, now: { label: '目前' }, better: { label: '建议改为' }, seen: { label: '查看' } },
};
