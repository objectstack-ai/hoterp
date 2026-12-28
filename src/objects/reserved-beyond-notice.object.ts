import { ObjectSchema } from '@objectstack/spec/data';

/**
 * Rule 42: one row for each item and warehouse of which more is reserved than can be used, as long as that is so. The hourly check writes
 * and deletes it (`src/jobs/check-reorder-levels.job.ts`), and a flow sends it (`src/flows/reserved-beyond-notice.flow.ts`), as it is with
 * `erp_low_stock_notice`. Nobody writes it. Who may see what is free reads it, so that an overview can list what needs a decision.
 */
export const ReservedBeyondNotice = ObjectSchema.create({
  name: 'erp_reserved_beyond_notice',
  label: 'Reserved Beyond Stock Notice',
  pluralLabel: 'Reserved Beyond Stock Notices',
  description: 'What the keeper of a warehouse is told when more of an item is reserved than can be used.',
  icon: 'bell-ring',
  color: 'amber',
  managedBy: 'engine-owned', // or an administrator could write one, and the keeper would be told of nothing
  sharingModel: 'public_read_write',
  ownership: 'none',
  enable: { activities: false, feeds: false },
  nameField: 'title',
  fieldGroups: [{ key: 'notice', label: 'Notice', fields: ['item', 'warehouse', 'keeper', 'title', 'message', 'told'] }],
  fields: {
    // Emptied when somebody deletes the item or the warehouse, as on `erp_low_stock_notice`.
    item: { type: 'lookup', label: 'Item', reference: 'erp_item', deleteBehavior: 'set_null' },
    warehouse: { type: 'lookup', label: 'Warehouse', reference: 'erp_warehouse', deleteBehavior: 'set_null' },
    keeper: { type: 'user', label: 'Keeper', deleteBehavior: 'set_null', inlineHelpText: 'Empty when the warehouse has none who can read it.' },
    title: { type: 'text', label: 'Title', required: true, maxLength: 500 },
    message: { type: 'textarea', label: 'Message', required: true },
    told: { type: 'boolean', label: 'Told', defaultValue: false, inlineHelpText: 'The notice has been sent.' },
  },
  indexes: [{ fields: ['item', 'warehouse'], unique: 'organization' }],
});
