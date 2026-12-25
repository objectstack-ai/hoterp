import type { ObjectTranslationData } from '@objectstack/spec/system';
import { PLANNED_ITEM } from '../planning-words.js';

export const erp_plan_item: ObjectTranslationData = {
  label: '计划的物料',
  pluralLabel: '计划的物料',
  description: '最近一次计划之后，物料在各计划地点的情况，以及无法计划的原因。',
  fields: {
    ...PLANNED_ITEM,
    cover: { label: '余量', help: '现有、已订和建议的数量，减去全部需求和最低库存。' },
    problem: { label: '问题' },
  },
  _views: { default: { label: '全部计划的物料' }, could_not_be_planned: { label: '无法计划' } },
  _sections: { item: { label: '物料' } },
};
