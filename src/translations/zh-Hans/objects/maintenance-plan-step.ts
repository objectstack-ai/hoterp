import type { ObjectTranslationData } from '@objectstack/spec/system';
import { place, steps, whatToDo } from '../maintenance-words.js';

export const erp_maintenance_plan_step: ObjectTranslationData = {
  label: '计划步骤',
  pluralLabel: '计划步骤',
  description: '要做或要检查的一项内容，计划的每张工单都会带上。',
  fields: { maintenance_plan: steps('计划'), ...place, what: whatToDo, copied: { label: '系统带入' } },
  _views: { default: { label: '全部计划步骤' } },
};
