import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_export_match: ObjectTranslationData = {
  label: '已导出的核销',
  pluralLabel: '已导出的核销',
  description: '哪些核销和冲减在哪一次导出中。',
  fields: {
    accounting_export: { label: '财务导出' },
    match_number: { label: '核销号' },
    receivable_entry: { label: '应收款明细账' },
    payable_entry: { label: '应付款明细账' },
  },
  _views: { default: { label: '全部已导出的核销' } },
};
