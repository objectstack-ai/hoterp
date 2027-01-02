import type { ObjectTranslationData } from '@objectstack/spec/system';

export const erp_correction: ObjectTranslationData = {
  label: '建议的更正',
  pluralLabel: '建议的更正',
  description: '“更正”对一张已过账单据的建议。有人询问时才计算，不保存。',
  fields: { document_object: { label: '单据种类' }, document: { label: '单据' }, proposed_date: { label: '建议日期' }, left_since: { label: '之后已出库' }, left_since_closed: { label: '之后已出库，且那一天已经关账' }, counted: { label: '之后已盘点' } },
  _views: { default: { label: '建议的更正' } },
};
