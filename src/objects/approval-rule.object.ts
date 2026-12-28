import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';

/** Rule 341 of docs/stages/07/design.md: for which documents somebody else has to agree, from which amount, and who that is. Without a row nothing is asked. */
export const ApprovalRule = ObjectSchema.create({
  name: 'erp_approval_rule',
  label: 'Approval',
  pluralLabel: 'Approvals',
  description: 'For which documents somebody else has to agree, from which amount, and who that is.',
  icon: 'stamp',
  color: 'teal',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'kind',
  highlightFields: ['kind', 'above', 'approvers', 'active'],
  enable: { clone: false },
  fieldGroups: [{ key: 'approval', label: 'Approval', fields: ['kind', 'above', 'approvers', 'own_documents_too', 'active'] }],
  fields: {
    kind: {
      type: 'select',
      label: 'Document',
      required: true,
      options: [
        { value: 'purchase_order', label: 'Purchase Order', color: 'blue' },
        { value: 'sales_order', label: 'Sales Order', color: 'green' },
        { value: 'purchase_request', label: 'Purchase Request', color: 'purple' },
        { value: 'issue', label: 'Issue', color: 'orange' },
        { value: 'transfer', label: 'Transfer', color: 'indigo' },
      ],
    },
    above: {
      type: 'currency',
      label: 'Above',
      required: true,
      min: 0,
      defaultValue: 0,
      readonlyWhen: P`has(record.kind) && record.kind in ['purchase_request', 'issue', 'transfer']`,
      inlineHelpText: "In the company's own currency, with tax. Zero: every order needs an approval. Requests, issues and transfers have no price, so all of them need it.",
    },
    approvers: {
      type: 'lookup',
      label: 'Approvers',
      reference: 'sys_user',
      multiple: true,
      required: true,
      relatedList: false,
      inlineHelpText: 'One of them decides. Each of them holds the position Approver.',
    },
    own_documents_too: {
      type: 'boolean',
      label: 'Their Own Documents Too',
      defaultValue: false,
      inlineHelpText: 'An approver may then approve what they wrote themselves. Otherwise somebody else has to.',
    },
    active: { type: 'boolean', label: 'Active', defaultValue: true },
    // Kind and amount of an active row, and empty on any other: two people who enter the same one at once.
    active_key: { type: 'text', label: 'Active For', maxLength: 60, readonly: true, hidden: true, fieldHistory: false },
  },
  indexes: [{ fields: ['active_key'], unique: 'organization' }],
});
