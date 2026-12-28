import type { ObjectTranslationData } from '@objectstack/spec/system';
import { UndoPayableEntry } from '../../../actions/index.js';
import { entryFields, UNDO, UNDO_TICKED, UNDONE_BY } from '../money-words.js';
import { refusalsOf } from '../refusals.js';

export const erp_payable_entry: ObjectTranslationData = {
  label: '应付款明细账',
  pluralLabel: '应付款明细账',
  description: '欠供应商款项的每一次变动，按过账顺序排列。',
  fields: entryFields('purchase'),
  _actions: { erp_undo_payable_entry: { ...UNDO, refusals: refusalsOf(UndoPayableEntry) } },
  _views: { default: { label: '全部记录', bulkActions: { erp_undo_payable_entry: UNDO_TICKED } } },
  _relatedLists: { erp_payable_entry: UNDONE_BY },
};
