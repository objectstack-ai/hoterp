import type { ObjectTranslationData } from '@objectstack/spec/system';
import { SupplierMoney, SupplierStatement } from '../../../actions/index.js';
import { PARTY_MONEY_SECTION, partyMoney, STATEMENT, toMatch, whatIsOpen } from '../money-words.js';
import { refusalsOf } from '../refusals.js';
import { PARTY } from '../words.js';

export const erp_supplier: ObjectTranslationData = {
  label: '供应商',
  pluralLabel: '供应商',
  description: '供应货物的公司或个人。',
  fields: { ...PARTY.fields, ...partyMoney },
  _actions: {
    erp_supplier_open: { ...whatIsOpen('供应商'), refusals: refusalsOf(SupplierMoney) },
    erp_supplier_to_match: toMatch('供应商'),
    erp_supplier_statement: { ...STATEMENT, refusals: refusalsOf(SupplierStatement) },
  },
  _views: { default: { label: '启用的供应商' }, all: { label: '全部供应商' } },
  _sections: { ...PARTY._sections, ...PARTY_MONEY_SECTION },
  _relatedLists: { erp_supplier_item: { label: '物料' }, erp_statement: { label: '我的对账单' } },
};
