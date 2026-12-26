import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_statement: ObjectTranslationData = {
  label: '对账单',
  pluralLabel: '对账单',
  description: '一段时间内的账单、退账和收付款，以及未结金额。这张对账单不会再变，一个月后自动删除；需要新的，请重新点击按钮。',
  fields: {
    party: { label: '对方' },
    customer: { label: '客户' },
    supplier: { label: '供应商' },
    currency: { label: '币种' },
    from_date: { label: '开始日期' },
    to_date: { label: '截止日期' },
    balance_before: { label: '期初余额' },
    balance_after: { label: '期末余额' },
    overdue: { label: '逾期金额' },
    other_currencies: { label: '其他未结币种', help: '每种货币单独一张对账单，因为不同币种不会相加。' },
    billing_address: { label: '账单地址' },
    worked_out_at: { label: '生成时间', help: '此后过账的内容不在这张对账单上。' },
    owner_id: { label: '生成人' },
  },
  _actions: { erp_print_statement: { label: '打印', description: '纸质对账单，逾期的款项有标记。' } },
  _views: { default: { label: '全部对账单' } },
};
