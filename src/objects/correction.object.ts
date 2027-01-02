import { ObjectSchema } from '@objectstack/spec/data';

/**
 * Rules 408 and 409 of docs/stages/07/design.md: what the window of *Correct* says before anybody presses. Nothing is ever stored here. Whoever asks for the row of a document gets one that
 * `src/hooks/correction.hook.ts` works out at that moment. The dialog reads it: `preflight` in src/actions/correct.action.ts.
 *
 * ⛔ Not fields of the documents, which other records are filtered by: a hook on reading takes the platform's way to do that in the database away.
 */
export const Correction = ObjectSchema.create({
  name: 'erp_correction',
  label: 'Proposed Correction',
  pluralLabel: 'Proposed Corrections',
  description: 'What Correct proposes for a posted document. It is worked out when somebody asks, and never stored.',
  icon: 'pencil-line',
  color: 'amber',
  managedBy: 'engine-owned',
  sharingModel: 'public_read',
  ownership: 'none',
  enable: { activities: false, feeds: false },
  nameField: 'document',
  fields: {
    document_object: { type: 'text', label: 'Kind of Document', maxLength: 100, required: true },
    document: { type: 'text', label: 'Document', maxLength: 100, required: true },
    proposed_date: { type: 'date', label: 'Proposed Date' },
    left_since: { type: 'textarea', label: 'Left Since Then' },
    left_since_closed: { type: 'textarea', label: 'Left Since Then, and That Day Is Closed' },
    counted: { type: 'textarea', label: 'Counted Since Then' },
  },
});
