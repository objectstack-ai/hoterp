import type { ObjectTranslationData } from '@objectstack/spec/system';
import { MakeMaintenanceJobNow } from '../../../actions/index.js';
import { lastPlaces } from '../maintenance-words.js';
import { refusalsOf } from '../refusals.js';

export const erp_maintenance_plan: ObjectTranslationData = {
  label: '维护计划',
  pluralLabel: '维护计划',
  description: '设备上每隔一段时间要做的工作，包括步骤和备件。',
  fields: {
    equipment: { label: '设备' },
    name: { label: '名称', help: '要做的工作，例如年度检验。生成的工单使用这个名称，同一台设备的计划不能重名。' },
    instructions: { label: '作业说明', help: '会复制到每张工单。' },
    every: { label: '每隔' },
    every_unit: { label: '时间单位', options: { days: '天', weeks: '周', months: '个月', years: '年' } },
    counted_from: {
      label: '周期起算',
      help: '固定日期不会因为某次工作延迟完成而改变，例如法定检验。',
      options: { when_done: '完成日期', fixed_dates: '固定日期' },
    },
    first_due_on: { label: '首次到期日' },
    days_before: { label: '提前天数', help: '在到期日之前多少天生成工单，让负责的人提前看到。' },
    technician: { label: '技术员', help: '工单分配给谁。留空时分配给设备的维护负责人。' },
    certificate_required: { label: '需要证书', help: '没有证书，工单就不能完成。' },
    active: { label: '启用', help: '停用的计划不会生成工单。' },
    next_due_on: { label: '下次到期日', help: '根据最近一张工单计算。' },
    last_done_on: { label: '上次完成日期' },
    ...lastPlaces,
  },
  _actions: {
    erp_make_maintenance_job_now: {
      label: '立即生成工单',
      description: '立即生成这个计划的下一张工单，未到期也可以。',
      successMessage: '已生成工单 {{ result.job_number }}。',
      refusals: refusalsOf(MakeMaintenanceJobNow),
    },
  },
  _validations: { erp_days_before_of_plan: { message: '提前天数必须小于计划的周期。这里一个月按 28 天计算，一年按 365 天计算。' } },
  _views: { default: { label: '全部计划' }, coming_up: { label: '近期维护' } },
  _sections: { plan: { label: '计划' }, due: { label: '到期设置' }, steps: { label: '步骤' }, parts: { label: '备件' } },
};
