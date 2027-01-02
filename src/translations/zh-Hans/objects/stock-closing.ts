import type { ObjectTranslationData } from '@objectstack/spec/system';
import { PASSED_OVER } from '../check-words.js';
import { CHECK_NOW } from './check.js';

export const erp_stock_closing: ObjectTranslationData = {
  label: '库存关账',
  pluralLabel: '库存关账',
  description: '截至哪一天的单据不能再过账。以最新一条记录为准。',
  fields: {
    closed_through: { label: '关账截止日', help: '日期在这一天及以前的单据不能过账。要重新开放，就新增一条日期更早的记录。' },
    ...PASSED_OVER,
    turn: { label: '顺序' },
    note: { label: '备注' },
  },
  _actions: { erp_check_before_closing: CHECK_NOW },
  _validations: { erp_closing_until_today: { message: '库存最晚只能关账到今天。' } },
  _views: { default: { label: '全部关账记录', emptyState: { title: '没有关账记录', message: '新增一条关账记录后，日期在那一天及以前的单据就不能再过账。' } } },
};
