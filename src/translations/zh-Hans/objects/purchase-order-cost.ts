import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_purchase_order_cost: ObjectTranslationData = {
  label: '预计成本',
  pluralLabel: '预计成本',
  description: '采购订单每一行确认时的预计成本。',
  fields: {
    purchase_order_line: { label: '订单行' },
    valid_from: { label: '起始日期', help: '每行的第一条记录也适用于更早的日期。' },
    amount: { label: '金额', help: '整行的金额，包括计入成本的税。这一行没有价格时为空。' },
    currency: { label: '币种' },
    ordered_quantity: { label: '订购数量' },
    unit: { label: '单位' },
    exchange_rate: { label: '汇率', help: '当天 1 单位公司本币可以兑换多少这种货币。' },
    confirmed_at: { label: '确认时间' },
  },
  _views: { default: { label: '全部预计成本' } },
};
