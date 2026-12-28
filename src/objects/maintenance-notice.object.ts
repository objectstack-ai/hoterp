import { ObjectSchema } from '@objectstack/spec/data';

/**
 * Rule 174: one row for each notice, which is what makes it come once. Whatever has something to tell writes it (`src/logic/maintenance/notices.ts`), and a flow
 * sends it when the row is created (`src/flows/maintenance-notice.flow.ts`), as it is with `erp_low_stock_notice`. No person reads or writes it: no
 * permission set names it, and the API does not serve it.
 *
 * The platform deletes a row 90 days after `over_since`, and keeps one that has none (its ADR-0057, *System data has a lifecycle*). A notice gets that moment once
 * nothing can bring it about again (`endNotices` in src/logic/maintenance/check.ts). The notices of the reorder check need no such thing: that check deletes each as soon
 * as it is over.
 */
export const MaintenanceNotice = ObjectSchema.create({
  name: 'erp_maintenance_notice',
  label: 'Maintenance Notice',
  pluralLabel: 'Maintenance Notices',
  description: 'What somebody is told about a maintenance job.',
  icon: 'bell-ring',
  color: 'blue',
  sharingModel: 'public_read_write',
  ownership: 'none',
  enable: { apiEnabled: false, activities: false, feeds: false },
  // ⛔ Not `telemetry` or `event`: a server may keep those in another database, and a notice belongs to the transaction in which something happened.
  lifecycle: { class: 'transient', ttl: { field: 'over_since', expireAfter: '90d', onlyWhen: { told: true } } },
  nameField: 'title',
  fieldGroups: [{ key: 'notice', label: 'Notice', fields: ['recipient', 'title', 'message', 'maintenance_job', 'stock_movement', 'told', 'over_since'] }],
  fields: {
    // What happened, to what and when, and a number for each who is told (src/logic/maintenance/notices.ts). The second row for the same is refused.
    key: { type: 'text', label: 'Key', required: true, maxLength: 200 },
    recipient: { type: 'user', label: 'Recipient', deleteBehavior: 'set_null', inlineHelpText: 'Empty when there is nobody who can read it. Then the administrators are told.' },
    title: { type: 'text', label: 'Title', required: true, maxLength: 500 },
    message: { type: 'textarea', label: 'Message', required: true },
    // What the notice opens: the draft with the parts, or else the job.
    maintenance_job: { type: 'lookup', label: 'Job', reference: 'erp_maintenance_job', required: true, deleteBehavior: 'cascade' },
    stock_movement: { type: 'lookup', label: 'Stock Movement', reference: 'erp_stock_movement', deleteBehavior: 'set_null' },
    told: { type: 'boolean', label: 'Told', defaultValue: false, inlineHelpText: 'The notice has been sent.' },
    over_since: { type: 'datetime', label: 'Over Since', inlineHelpText: 'Empty while the notice keeps the same thing from being told again.' },
  },
  indexes: [{ fields: ['key'], unique: 'global' }, { fields: ['over_since'] }],
});
