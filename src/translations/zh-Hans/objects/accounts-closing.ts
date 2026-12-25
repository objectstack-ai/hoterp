import type { ObjectTranslationData } from '@objectstack/spec/system';
import { CloseAccounts } from '../../../actions/index.js';
import { refusalsOf } from '../refusals.js';

export const erp_accounts_closing: ObjectTranslationData = {
  label: '财务关账',
  pluralLabel: '财务关账',
  description: '截至哪一天，账单、收付款和成本都不再变化。以最新一条记录为准。',
  fields: {
    closed_through: { label: '关账截止日', help: '日期在这一天及以前的单据不能过账。' },
    from_day: { label: '数字起始日', help: '月度数字的第一天。从第一张单据算起时为空；重新开放时没有月度数字，也为空。' },
    note: { label: '备注' },
    figures: { label: '月度数字' },
  },
  _actions: {
    erp_close_accounts: {
      label: '财务关账',
      description: '日期在这一天及以前的账单、收付款和成本不能再过账，当月的数字保持不变。要重新开放，就填写更早的日期。',
      submitText: '关账',
      params: { closed_through: { label: '关账截止日', helpText: '早于今天，并且库存也已关账到这一天。' }, note: { label: '备注' } },
      refusals: refusalsOf(CloseAccounts),
    },
  },
  _views: { default: { label: '全部关账记录', emptyState: { title: '没有关账记录', message: '点击“财务关账”后，日期在那一天及以前的账单、收付款和成本就不能再过账。' } } },
};
