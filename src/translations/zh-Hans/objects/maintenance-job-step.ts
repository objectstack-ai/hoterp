import type { ObjectTranslationData } from '@objectstack/spec/system';
import { place, steps, whatToDo } from '../maintenance-words.js';

export const erp_maintenance_job_step: ObjectTranslationData = {
  label: '工单步骤',
  pluralLabel: '工单步骤',
  description: '工单上要做或要检查的一项内容，以及结果。',
  fields: {
    maintenance_job: steps('工单'),
    ...place,
    what: whatToDo,
    result: { label: '结果', options: { ok: '合格', put_right: '已处理', not_ok: '不合格', does_not_apply: '不适用' } },
    note: { label: '备注', help: '结果为“已处理”或“不合格”时必须填写。' },
    copied: { label: '系统带入' },
    repair: { label: '维修工单' },
  },
  _views: { default: { label: '全部工单步骤' } },
};
