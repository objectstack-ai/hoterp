import type { ObjectTranslationData } from '@objectstack/spec/system';
import { CustomerStatement } from '../../../actions/index.js';
import { PARTY_MONEY_SECTION, partyMoney, STATEMENT } from '../money-words.js';
import { refusalsOf } from '../refusals.js';
import { PARTY } from '../words.js';

export const erp_customer: ObjectTranslationData = {
  label: '客户',
  pluralLabel: '客户',
  description: '购买货物的公司或个人。',
  fields: {
    ...PARTY.fields,
    ...partyMoney,
    credit_limit: { label: '信用额度', help: '按公司本币。超过额度的订单不能确认。留空表示没有额度限制，零表示不赊账。' },
    on_hold: { label: '冻结', help: '不确认订单，也不发货，除非财务主管批准该订单。' },
  },
  _actions: { erp_customer_statement: { ...STATEMENT, refusals: refusalsOf(CustomerStatement) } },
  _views: { default: { label: '启用的客户' }, all: { label: '全部客户' } },
  _sections: { ...PARTY._sections, ...PARTY_MONEY_SECTION },
  _relatedLists: { erp_customer_address: { label: '其他地址' } },
};
