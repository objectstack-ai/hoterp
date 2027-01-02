import type { ObjectTranslationData } from '@objectstack/spec/system';
import { AgeingOfReceivables, MatchReceivables, WriteOffReceivables } from '../../../actions/index.js';
import { ageing, match, openItemFields, openItemLists, WRITE_OFF } from '../money-words.js';
import { refusalsOf } from '../refusals.js';

const bulkActions = { erp_match_receivables: { label: '核销' }, erp_write_off_receivables: { label: WRITE_OFF.label } };

export const erp_receivable: ObjectTranslationData = {
  label: '应收款',
  pluralLabel: '应收款',
  description: '每个客户欠我们或我们欠客户的款项，逐张账单列出。',
  fields: openItemFields('sales'),
  _actions: {
    erp_ageing_of_receivables: { ...ageing('客户'), refusals: refusalsOf(AgeingOfReceivables) },
    erp_match_receivables: { ...match('客户'), refusals: refusalsOf(MatchReceivables) },
    erp_write_off_receivables: { ...WRITE_OFF, refusals: refusalsOf(WriteOffReceivables) },
  },
  _views: { default: { label: '全部应收款', bulkActions }, open: { label: '未结', bulkActions }, overdue: { label: '逾期', bulkActions }, deposits_left: { label: '应退还的定金', bulkActions }, deposits: { label: '定金', bulkActions } },
  _validations: { erp_open_within_amount: { message: '{{ record.source_document_number }}：核销的金额不能超过未结金额。' } },
  _relatedLists: openItemLists('sales'),
};
