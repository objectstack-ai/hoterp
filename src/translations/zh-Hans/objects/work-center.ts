import type { ObjectTranslationData } from '@objectstack/spec/system';
import { NOTE } from '../making-words.js';
import { atMostFiveDecimals } from '../words.js';

export const erp_work_center: ObjectTranslationData = {
  label: '工作中心',
  pluralLabel: '工作中心',
  description: '完成工序的地点、机器或班组。',
  fields: {
    code: { label: '编码' },
    name: { label: '名称' },
    hourly_rate: { label: '小时费率', help: '在这里工作一小时的成本，按公司本币。报工单保留过账当天的费率。' },
    supplier: { label: '供应商', help: '在厂外完成时，由谁来做。新工单上有服务的工序会带入这个供应商。' },
    note: NOTE,
    active: { label: '启用', help: '工作中心停用后，用到它的新工单不能下达。' },
  },
  _validations: { erp_hourly_rate_decimals: atMostFiveDecimals('小时费率') },
  _views: { default: { label: '全部工作中心' } },
  _sections: { work_center: { label: '工作中心' } },
  _relatedLists: { erp_work_order_operation: { label: '工序' } },
};
