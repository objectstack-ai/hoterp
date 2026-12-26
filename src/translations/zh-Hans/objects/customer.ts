import type { ObjectTranslationData } from '@objectstack/spec/system';
import { CreditLimits, CustomerMoney, CustomerStatement } from '../../../actions/index.js';
import { PARTY_MONEY_SECTION, partyMoney, STATEMENT, toMatch, whatIsOpen } from '../money-words.js';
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
  _actions: {
    erp_customer_open: { ...whatIsOpen('客户'), refusals: refusalsOf(CustomerMoney) },
    erp_customer_to_match: toMatch('客户'),
    erp_customer_statement: { ...STATEMENT, refusals: refusalsOf(CustomerStatement) },
    erp_credit_limits: {
      label: '信用额度',
      description: '哪些客户已被冻结或接近信用额度，以及额度用在哪里。',
      resultDialog: {
        title: '信用额度',
        description: '有信用额度或已被冻结的所有客户，最接近额度的在前。计入额度的有：欠款、已发货未开账单的货物，以及已确认订单中尚未发货的部分，均含税。',
        acknowledge: '关闭',
        fields: { currency: '币种' },
        columns: { customers: { customer: '客户', used: '已用', left: '剩余', owed: '计入金额', limit: '额度', on_hold: '冻结', missing: '缺少汇率' } },
      },
      texts: { on_hold: { message: '已冻结' } },
      refusals: refusalsOf(CreditLimits),
    },
  },
  _views: { default: { label: '启用的客户' }, all: { label: '全部客户' }, on_hold: { label: '已冻结' } },
  _sections: { ...PARTY._sections, ...PARTY_MONEY_SECTION },
  _relatedLists: { erp_customer_address: { label: '其他地址' }, erp_statement: { label: '我的对账单' } },
};
