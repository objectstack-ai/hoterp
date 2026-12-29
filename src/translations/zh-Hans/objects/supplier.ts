import type { ObjectTranslationData } from '@objectstack/spec/system';
import { SupplierMoney, SupplierStatement } from '../../../actions/index.js';
import { PARTY_MONEY_SECTION, partyMoney, STATEMENT, toMatch, whatIsOpen } from '../money-words.js';
import { refusalsOf } from '../refusals.js';
import { PARTY } from '../words.js';

export const erp_supplier: ObjectTranslationData = {
  label: '供应商',
  pluralLabel: '供应商',
  description: '供应货物的公司或个人。',
  fields: {
    ...PARTY.fields, ...partyMoney,
    payments_on_hold: { label: '暂停付款', help: '给该供应商的付款，不论金额大小，都要财务主管批准后才能过账。' },
    payments_held_because: { label: '暂停付款的原因', help: '能查看供应商的人都能看到，包括销售和库管员。' },
    payments_held_at: { label: '暂停付款自' },
  },
  _actions: {
    erp_supplier_open: { ...whatIsOpen('供应商'), refusals: refusalsOf(SupplierMoney) },
    erp_supplier_to_match: toMatch('供应商'),
    erp_supplier_statement: { ...STATEMENT, refusals: refusalsOf(SupplierStatement) },
  },
  _views: { default: { label: '启用的供应商' }, all: { label: '全部供应商' }, payments_on_hold: { label: '已暂停付款' } },
  _sections: { ...PARTY._sections, ...PARTY_MONEY_SECTION },
  _relatedLists: { erp_supplier_item: { label: '物料' }, erp_statement: { label: '我的对账单' } },
};
