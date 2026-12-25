import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_payment_terms: ObjectTranslationData = {
  label: '付款条件',
  pluralLabel: '付款条件',
  description: '账单日期之后多久到期。',
  fields: {
    name: { label: '名称' },
    days: { label: '天数', help: '账单在其日期之后这么多天到期。' },
    from_end_of_month: { label: '从月底起算', help: '从账单日期所在月份的最后一天开始计算天数。' },
  },
  _views: { default: { label: '全部付款条件' } },
};
