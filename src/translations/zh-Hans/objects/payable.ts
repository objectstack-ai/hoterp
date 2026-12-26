import type { ObjectTranslationData } from '@objectstack/spec/system';
import { AgeingOfPayables, MatchPayables, PayPayables, WriteOffPayables } from '../../../actions/index.js';
import { ageing, match, openItemFields, openItemLists, WRITE_OFF } from '../money-words.js';
import { refusalsOf } from '../refusals.js';

const PAY = { label: '付款' };
const bulkActions = { erp_pay_payables: PAY, erp_match_payables: { label: '核销' }, erp_write_off_payables: { label: WRITE_OFF.label } };

export const erp_payable: ObjectTranslationData = {
  label: '应付款',
  pluralLabel: '应付款',
  description: '我们欠每个供应商或供应商欠我们的款项，逐张账单列出。',
  fields: openItemFields('purchase'),
  _actions: {
    erp_ageing_of_payables: { ...ageing('供应商'), refusals: refusalsOf(AgeingOfPayables) },
    erp_pay_payables: { ...PAY, description: '为勾选项生成付款单草稿，每个供应商和币种一张。', refusals: refusalsOf(PayPayables) },
    erp_match_payables: { ...match('供应商'), refusals: refusalsOf(MatchPayables) },
    erp_write_off_payables: { ...WRITE_OFF, refusals: refusalsOf(WriteOffPayables) },
  },
  _views: { default: { label: '全部应付款' }, open: { label: '未结', bulkActions }, overdue: { label: '逾期', bulkActions }, deposits: { label: '定金' } },
  _validations: { erp_open_within_amount: { message: '{{ record.source_document_number }}：核销的金额不能超过未结金额。' } },
  _relatedLists: openItemLists('purchase'),
};
