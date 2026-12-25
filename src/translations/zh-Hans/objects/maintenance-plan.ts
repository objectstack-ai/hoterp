import type { ObjectTranslationData } from '@objectstack/spec/system';
import { CopyMaintenancePlan, MakeMaintenanceJobNow } from '../../../actions/index.js';
import { lastPlaces, meterThen, meterUnit } from '../maintenance-words.js';
import { refusalsOf } from '../refusals.js';
import { atMostTwoDecimals } from '../words.js';

export const erp_maintenance_plan: ObjectTranslationData = {
  label: '维护计划',
  pluralLabel: '维护计划',
  description: '设备上每隔一段时间或运行量要做的工作，包括步骤和备件。',
  fields: {
    equipment: { label: '设备' },
    name: { label: '名称', help: '要做的工作，例如年度检验。生成的工单使用这个名称，同一台设备的计划不能重名。' },
    instructions: { label: '作业说明', help: '会复制到每张工单。' },
    every: { label: '每隔', help: '只按表计计算的计划请留空。' },
    every_unit: { label: '时间单位', options: { days: '天', weeks: '周', months: '个月', years: '年' } },
    counted_from: {
      label: '周期起算',
      help: '固定日期不会因为某次工作延迟完成而改变，例如法定检验。按运行量的计划没有固定日期。',
      options: { when_done: '完成日期', fixed_dates: '固定日期' },
    },
    first_due_on: { label: '首次到期日' },
    days_before: { label: '提前天数', help: '在到期日之前多少天生成工单，让负责的人提前看到。' },
    every_run: { label: '或每运行', help: '表计上的小时数、件数或千米数。如果同时填写了时间，以先到的为准。' },
    first_due_run: { label: '首次到期运行量', help: '留空时取设备现在的累计运行量加上间隔。设备还没有读数时必须填写。' },
    run_before: { label: '提前运行量', help: '在到期之前多少运行量生成工单。' },
    next_due_run: { label: '下次到期运行量', help: '根据最近一张工单计算。' },
    ...meterThen,
    ...meterUnit,
    technician: { label: '技术员', help: '工单分配给谁。留空时分配给设备的维护负责人。' },
    certificate_required: { label: '需要证书', help: '没有证书，工单就不能完成。' },
    active: { label: '启用', help: '停用的计划不会生成工单。' },
    next_due_on: { label: '下次到期日', help: '根据最近一张工单计算。' },
    last_done_on: { label: '上次完成日期' },
    ...lastPlaces,
  },
  _actions: {
    erp_copy_maintenance_plan: {
      label: '复制到其他设备',
      description: '为其他设备创建相同的计划，包括步骤和备件。',
      submitText: '复制',
      successMessage: '已复制到 {{ result.copies }} 台设备。',
      outcomeMessages: {
        some: '已复制到 {{ result.copies }} 台设备。以下设备已有同名计划，或表计单位不符、还没有读数，因此跳过：{{ result.left_out }}。',
        none: '没有复制。以下设备已有同名计划，或表计单位不符、还没有读数：{{ result.left_out }}。',
      },
      params: {
        machines: { label: '设备', helpText: '按运行量的计划只能复制到表计单位相同并且已有读数的设备。' },
        first_due_on: { label: '首次到期日', helpText: '用于按时间的计划。按运行量的计划从每台设备现在的运行量起算。' },
      },
      refusals: refusalsOf(CopyMaintenancePlan),
    },
    erp_make_maintenance_job_now: {
      label: '立即生成工单',
      description: '立即生成这个计划的下一张工单，未到期也可以。',
      successMessage: '已生成工单 {{ result.job_number }}。',
      refusals: refusalsOf(MakeMaintenanceJobNow),
    },
  },
  _validations: {
    erp_days_before_of_plan: { message: '提前天数必须小于计划的周期。这里一个月按 28 天计算，一年按 365 天计算。' },
    erp_plan_without_interval: { message: '请说明多久做一次：在“每隔”填写时间，在“或每运行”填写运行量，或两者都填。' },
    erp_date_without_time: { message: '首次到期日需要和时间一起填写。请在“每隔”填写时间，或把首次到期日留空。' },
    erp_first_run_without_run: { message: '首次到期运行量和提前运行量需要和运行量一起填写。请填写“或每运行”，或把它们留空。' },
    erp_run_on_fixed_dates: { message: '固定日期的计划只按时间到期。请从完成日期起算，或把运行量留空。' },
    erp_run_before_of_plan: { message: '提前运行量必须小于计划的运行量间隔。' },
    erp_every_run_decimals: atMostTwoDecimals('{{ record.every_run }} '),
    erp_first_due_run_decimals: atMostTwoDecimals('{{ record.first_due_run }} '),
    erp_run_before_decimals: atMostTwoDecimals('{{ record.run_before }} '),
  },
  _views: { default: { label: '全部计划' }, coming_up: { label: '近期维护' } },
  _sections: { plan: { label: '计划' }, due: { label: '到期设置' }, steps: { label: '步骤' }, parts: { label: '备件' } },
};
