import type { AppObjectName } from '@objectstack/spec/data';

const cel = (source: string) => ({ dialect: 'cel' as const, source });

/**
 * Rule 410 of docs/stages/07/design.md: a document that *Correct* made says which one it *corrects*, and that one says what it is *corrected by*, also after Post. Correct writes both. When the draft is deleted,
 * the platform empties the second, and the document stays reversed.
 */
const link = (field: string, label: string, reference: string, deleteBehavior: 'restrict' | 'set_null', inlineHelpText: string) => ({
  [field]: { type: 'lookup' as const, label, reference, readonly: true, deleteBehavior, relatedList: false, inlineHelpText, visibleWhen: cel(`has(record.${field}) && record.${field} != null`) },
});
export const corrections = (object: AppObjectName) => ({
  ...link('corrects', 'Corrects', object, 'restrict', 'The reversed document that this one takes the place of.'),
  ...link('corrected_by', 'Corrected By', object, 'set_null', 'The document that takes the place of this one. It counts once it is posted.'),
});
/** For paper: the number that the customer or supplier has already. What went to somebody else says them nothing. `parties` are the fields that name them; a document that names nobody has none. */
export const replaces = (number: string, parties: string[]) => {
  const there = (field: string) => `record.corrects.?${field}.orValue(null)`;
  const some = parties.map((party) => `${there(party)} != null`).join(' || ');
  const same = parties.map((party) => `${there(party)} == record.${party}`).join(' && ');
  return { replaces: { type: 'formula' as const, label: 'Replaces', returnType: 'text' as const, hidden: true, expression: cel(`(${some}) && ${same} ? ${there(number)} : null`) } };
};
