import type { ObjectTranslationData } from '@objectstack/spec/system';
import { CalculatePlanAgain } from '../../../actions/index.js';
import { CALCULATE } from '../planning-words.js';
import { refusalsOf } from '../refusals.js';

export const erp_planning_run: ObjectTranslationData = {
  label: '计划计算',
  pluralLabel: '计划计算',
  description: '每一次计划计算：由谁发起、结果如何、发现了多少内容。',
  fields: {
    run_number: { label: '编号' },
    status: { label: '状态', options: { waiting: '等待中', running: '计算中', done: '完成', failed: '失败' } },
    asked_by: { label: '发起人', help: '每晚自动进行的计算为空。' },
    asked_at: { label: '发起时间' },
    started_at: { label: '开始时间' },
    tries: { label: '开始次数', help: '服务器停止或出错时会多于一次。第三次仍不成功，这次计算即为失败。' },
    sign_of_life: { label: '最近活动时间', help: '超过十分钟没有活动，计算会从头开始。' },
    ended_at: { label: '结束时间' },
    items: { label: '计划的物料' },
    suggestions: { label: '建议' },
    messages: { label: '提醒' },
    not_planned: { label: '无法计划' },
    why_it_failed: { label: '失败原因' },
    attempt: { label: '尝试' },
    slot: { label: '占位' },
    words: { label: '用语' },
  },
  _actions: { erp_calculate_plan_again: { ...CALCULATE, refusals: refusalsOf(CalculatePlanAgain) } },
  _views: { default: { label: '全部计算', emptyState: { title: '还没有计算', message: '计划每晚计算一次，点“重新计算”时也会计算。' } } },
  _sections: { run: { label: '计算' }, progress: { label: '进度' }, found: { label: '结果' } },
};
