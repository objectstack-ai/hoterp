import { P } from '@objectstack/spec';

/**
 * What the approvals of docs/stages/07/design.md, part 7C, keep on each of the four documents. The app and the platform write them, never a person. *Approval* is the answer to the
 * last request; whether an approval holds is read from *What Was Approved* and from who approved it. ⛔ Only the asking buttons name the three versions, because the platform takes a
 * button away from whoever may not read a field that its code names.
 */
const ASKED_ONCE = P`has(record.approval) && record.approval != null`;
const shown = { readonly: true, visibleWhen: ASKED_ONCE };
const people = { type: 'lookup' as const, reference: 'sys_user', multiple: true, relatedList: false as const };

/** The document as rule 346 compares it. `capability` is the right to see its prices, where it has any. */
const version = (label: string, capability?: string) => ({
  type: 'json' as const, label, readonly: true, hidden: true, fieldHistory: false as const, ...(capability && { requiredPermissions: [capability] }),
});

/** For a document that can come back after it went on: *What Went On Last* (rule 347). */
export const wentOnField = (capability?: string) => ({ went_on_version: version('What Went On Last', capability) });

export const approvalFields = (capability?: string) => ({
  approval: {
    type: 'select' as const,
    label: 'Approval',
    ...shown,
    // A purchase request can be rejected too, so the words say that they are about the approval.
    options: [
      { value: 'pending', label: 'Waiting for Approval', color: 'yellow' },
      { value: 'approved', label: 'Approved', color: 'green' },
      { value: 'rejected', label: 'Approval: refused', color: 'red' },
      { value: 'recalled', label: 'Approval: no longer asked', color: 'gray' },
    ],
  },
  asked_of: { ...people, ...shown, label: 'Asked for Approval' },
  asked_by: { type: 'user' as const, label: 'Asked By', reference: 'sys_user', deleteBehavior: 'set_null' as const, ...shown },
  asked_at: { type: 'datetime' as const, label: 'Asked At', ...shown },
  approved_by: { type: 'user' as const, label: 'Approved By', reference: 'sys_user', deleteBehavior: 'set_null' as const, readonly: true, visibleWhen: P`has(record.approved_by) && record.approved_by != null` },
  approved_at: { type: 'datetime' as const, label: 'Approved At', readonly: true, visibleWhen: P`has(record.approved_at) && record.approved_at != null` },
  asked_version: version('What Is Asked For', capability),
  approved_version: version('What Was Approved', capability),
  // Set by an approval and taken away when the document goes on: the view *Approved, to Go On*.
  to_go_on: { type: 'boolean' as const, label: 'Approved, to Go On', readonly: true, hidden: true, defaultValue: false, fieldHistory: false as const },
  // Whoever wrote it beside who created it (rule 345), until it goes on. The hook that guards a draft keeps it.
  changed_by: { ...people, label: 'Changed By', readonly: true, hidden: true, fieldHistory: false as const },
});

/** Of a purchase order (rule 348): the orders and drafts because of which Confirm would have been refused, had *Confirm Anyway* not been ticked. They are in the request, where the approver reads them under these labels. */
export const askedAlthough = {
  asked_although: { type: 'textarea' as const, label: 'Confirm Anyway Was Ticked: Other Orders for the Same Request', readonly: true, visibleWhen: P`has(record.asked_although) && record.asked_although != null` },
  asked_although_drafts: { type: 'textarea' as const, label: 'Confirm Anyway Was Ticked: Drafts for the Same Request', readonly: true, visibleWhen: P`has(record.asked_although_drafts) && record.asked_although_drafts != null` },
};

export const approvalGroup = { key: 'approval', label: 'Approval', fields: ['approval', 'asked_of', 'asked_by', 'asked_at', 'approved_by', 'approved_at'] };
