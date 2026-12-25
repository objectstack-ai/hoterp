import type { ObjectTranslationData } from '@objectstack/spec/system';
import { MaintenanceRunsAgain, MaintenanceStandsStill, ReportMaintenanceFault } from '../../../actions/index.js';
import { NOW } from '../maintenance-words.js';
import { refusalsOf } from '../refusals.js';

export const erp_equipment: ObjectTranslationData = {
  label: '设备',
  pluralLabel: '设备',
  description: '需要维护的机器、车辆、工具或测量仪器。',
  fields: {
    code: { label: '编码' },
    name: { label: '名称' },
    equipment_group: { label: '设备组' },
    place: { label: '位置', help: '设备所在的地方，例如 2 号车间。' },
    responsible: { label: '维护负责人', help: '接收这台设备的报障，以及没有指定技术员的计划所生成的工单。' },
    picture: { label: '照片' },
    maker: { label: '制造商' },
    model: { label: '型号' },
    serial_number: { label: '序列号' },
    bought_on: { label: '购买日期' },
    supplier: { label: '供应商' },
    warranty_until: { label: '保修截止日期', help: '供应商或制造商保修的最后一天。' },
    note: { label: '备注' },
    active: { label: '启用', help: '停用的设备不能报障，也不再有工单，它的计划暂停。' },
    standing_still_since: { label: '停机开始时间' },
  },
  _actions: {
    erp_report_maintenance_fault: {
      label: '报障',
      description: '报障会发给 {{ record.name }} 的维护负责人，修好后你会收到通知。',
      submitText: '报障',
      successMessage: '已报障，工单 {{ result.job_number }} 由 {{ result.responsible }} 负责。',
      outcomeMessages: {
        others: '已报障，工单 {{ result.job_number }} 由 {{ result.responsible }} 负责。这台设备还有未完成的维修：{{ result.others }}。',
      },
      params: {
        what: { label: '故障情况' },
        picture: { label: '照片', helpText: '如有帮助，请拍一张或选一张。' },
        stands_still: { label: '设备已停机', helpText: '即设备无法使用。' },
        since: { label: '停机开始时间', helpText: '仅在停机时填写。留空表示现在。' },
      },
      refusals: refusalsOf(ReportMaintenanceFault),
    },
    erp_maintenance_stands_still: {
      label: '停机',
      description: '{{ record.name }} 从什么时候起不能使用。',
      submitText: '保存',
      successMessage: '{{ record.name }} 已停机。',
      params: { since: { label: '开始时间', helpText: NOW } },
      refusals: refusalsOf(MaintenanceStandsStill),
    },
    erp_maintenance_runs_again: {
      label: '恢复运行',
      description: '结束 {{ record.name }} 的停机。',
      submitText: '保存',
      successMessage: '{{ record.name }} 已恢复运行。',
      params: { since: { label: '恢复时间', helpText: NOW } },
      refusals: refusalsOf(MaintenanceRunsAgain),
    },
  },
  _views: { default: { label: '启用的设备' }, standing_still: { label: '停机中' }, all: { label: '全部设备' } },
  _sections: { machine: { label: '设备' }, origin: { label: '来源' } },
  _relatedLists: { erp_stock_movement: { label: '领用和退回的备件' } },
};
