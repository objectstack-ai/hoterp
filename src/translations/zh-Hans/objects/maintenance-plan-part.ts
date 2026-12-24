import type { ObjectTranslationData } from '@objectstack/spec/system';
import { partFields, parts, partValidations } from '../maintenance-words.js';

export const erp_maintenance_plan_part: ObjectTranslationData = {
  label: '计划备件',
  pluralLabel: '计划备件',
  description: '计划的工单要用的备件或材料，计划的每张工单都会带上。',
  fields: { maintenance_plan: parts('计划'), ...partFields, copied: { label: '系统带入' } },
  _validations: partValidations,
  _views: { default: { label: '全部计划备件' } },
};
