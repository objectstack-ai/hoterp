import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_money_account: ObjectTranslationData = {
  label: '资金账户',
  pluralLabel: '资金账户',
  description: '收款和付款使用的银行账户和现金箱。',
  fields: {
    name: { label: '名称' },
    kind: { label: '类型', options: { bank: '银行', cash: '现金', card: '银行卡', other: '其他' } },
    currency: { label: '币种', help: '三位字母代码，例如 CNY。' },
    account: { label: '会计软件中的科目' },
    active: { label: '启用' },
  },
  _views: { default: { label: '全部资金账户' } },
};
