import type { ObjectTranslationData } from '@objectstack/spec/system';
import { AgeingOfPayables, MatchPayables, PayPayables, WriteOffPayables } from '../../../actions/index.js';
import { ageing, match, openItemFields, openItemLists, WRITE_OFF } from '../money-words.js';
import { refusalsOf } from '../refusals.js';

const PAY = { label: '付款' };
const HINT = '勾选要付的内容，然后按“付款”。已开账单而未收到的货物，在“已开账单未收货”列表中。';
const bulkActions = { erp_pay_payables: PAY, erp_match_payables: { label: '核销' }, erp_write_off_payables: { label: WRITE_OFF.label } };

export const erp_payable: ObjectTranslationData = {
  label: '应付款',
  pluralLabel: '应付款',
  description: '我们欠每个供应商或供应商欠我们的款项，逐张账单列出。',
  fields: { ...openItemFields('purchase'), supplier_held_because: { label: '已暂停付款', help: '因为这个原因，给该供应商的付款已暂停。按“付款”时不包含它。' } },
  _actions: {
    erp_ageing_of_payables: { ...ageing('供应商'), refusals: refusalsOf(AgeingOfPayables) },
    erp_pay_payables: {
      ...PAY,
      description: '为勾选项生成付款单草稿，每个供应商和币种一张。',
      submitText: '生成草稿',
      params: { money_account: { label: '资金账户', helpText: '款项从哪个账户付出。可以在每张草稿上修改。' } },
      resultDialog: {
        title: '付款单草稿',
        description: '请核对每一张，款项付出后再过账。',
        acknowledge: '关闭',
        fields: { on_hold: '未包含：已暂停付款', not_here: '已开账单未收货', on_drafts: '未包含：已在草稿上', covered: '未包含：可用贷项单抵销，请按“核销”', nothing_open: '未包含：没有未结金额' },
        columns: { drafts: { number: '付款单', party: '供应商', lines: '行数', amount: '金额', currency: '币种' } },
      },
      texts: {
        on_hold: { message: '给该供应商的付款已暂停：{{ why }}' },
        nothing_open: { message: '已没有未结金额。' },
        drafts: { message: '已在这些草稿上：{{ drafts }}。' },
        covered: { message: '勾选的内容合起来没有要付的金额。请按“核销”，用贷项单抵销账单。' },
      },
      refusals: refusalsOf(PayPayables),
    },
    erp_match_payables: { ...match('供应商'), refusals: refusalsOf(MatchPayables) },
    erp_write_off_payables: { ...WRITE_OFF, refusals: refusalsOf(WriteOffPayables) },
  },
  _views: { default: { label: '全部应付款', bulkActions }, open: { label: '未结', description: HINT, bulkActions }, overdue: { label: '逾期', description: HINT, bulkActions }, deposits_left: { label: '应收回的定金', bulkActions }, deposits: { label: '定金', bulkActions } },
  _validations: { erp_open_within_amount: { message: '{{ record.source_document_number }}：核销的金额不能超过未结金额。' } },
  _relatedLists: openItemLists('purchase'),
};
