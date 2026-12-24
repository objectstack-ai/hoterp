import type { ObjectTranslationData } from '@objectstack/spec/system';
import { partFields, parts, partValidations } from '../maintenance-words.js';

export const erp_maintenance_job_part: ObjectTranslationData = {
  label: '工单备件',
  pluralLabel: '工单备件',
  description: '工单需要的备件或材料，以及在哪张出库单上申请。',
  fields: { maintenance_job: parts('工单'), ...partFields, copied: { label: '系统带入' }, asked_document: { label: '申请单号' }, movement_line: { label: '单据明细' } },
  _validations: partValidations,
  _views: { default: { label: '全部工单备件' } },
};
