import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_late_customer: ObjectTranslationData = {
  label: '逾期款项',
  pluralLabel: '逾期款项',
  description: '草稿订单的客户有多少逾期款项。打开订单时计算，不保存。',
  fields: { sales_order: { label: '销售订单' }, customer: { label: '客户' }, late: { label: '逾期' } },
  _sections: { late: { label: '逾期款项' } },
};
