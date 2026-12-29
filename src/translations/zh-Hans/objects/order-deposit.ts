import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_order_deposit: ObjectTranslationData = {
  label: '订单的定金',
  pluralLabel: '订单的定金',
  description: '订单的定金还差多少。打开订单时计算，不保存。',
  fields: {
    sales_order: { label: '销售订单' },
    currency: { label: '币种' },
    missing: { label: '定金还差', help: '按上次确认时要求的定金计算，零表示已经收齐。只计算写明为这张订单收的款项。' },
  },
  _sections: { deposit: { label: '定金' } },
};
