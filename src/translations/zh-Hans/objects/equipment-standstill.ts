import type { ObjectTranslationData } from '@objectstack/spec/system';
import { CAUSE } from '../maintenance-words.js';

export const erp_equipment_standstill: ObjectTranslationData = {
  label: '停机记录',
  pluralLabel: '停机记录',
  description: '设备不能使用的一段时间。',
  fields: {
    name: { label: '名称' },
    equipment: { label: '设备' },
    started_at: { label: '开始时间', help: '精确到分钟，不能晚于现在。' },
    ended_at: { label: '结束时间', help: '仍在停机时留空。' },
    hours: { label: '小时数', help: '实际经过的时间，包括夜间和周末。停机期间计算到最近一次每小时检查为止。' },
    cause: CAUSE,
    maintenance_job: { label: '工单', relatedListTitle: '停机记录' },
    note: { label: '备注' },
  },
  _views: { default: { label: '全部停机记录' }, going_on: { label: '正在停机' } },
  _sections: { standstill: { label: '停机' } },
};
