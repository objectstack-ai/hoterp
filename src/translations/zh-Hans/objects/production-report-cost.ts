import type { ObjectTranslationData } from '@objectstack/spec/system';
import { atMostFiveDecimals } from '../words.js';

export const erp_production_report_cost: ObjectTranslationData = {
  label: '报工成本',
  pluralLabel: '报工成本',
  description: '报工单过账时，一小时工作的成本。',
  fields: { name: { label: '名称' }, report: { label: '报工单' }, hourly_rate: { label: '小时费率' } },
  _validations: { erp_hourly_rate_decimals: atMostFiveDecimals('小时费率') },
  _views: { default: { label: '全部报工成本' } },
};
