import type { ObjectTranslationData } from '@objectstack/spec/system';
import { UndoReceivableEntry } from '../../../actions/index.js';
import { entryFields, UNDO, UNDO_TICKED, UNDONE_BY } from '../money-words.js';
import { refusalsOf } from '../refusals.js';

export const erp_receivable_entry: ObjectTranslationData = {
  label: '应收款明细账',
  pluralLabel: '应收款明细账',
  description: '客户欠款的每一次变动，按过账顺序排列。',
  fields: entryFields('sales'),
  _actions: { erp_undo_receivable_entry: { ...UNDO, refusals: refusalsOf(UndoReceivableEntry) } },
  _views: { default: { label: '全部记录', bulkActions: { erp_undo_receivable_entry: UNDO_TICKED } } },
  _relatedLists: { erp_receivable_entry: UNDONE_BY },
};
