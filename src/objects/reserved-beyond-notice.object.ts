import { ObjectSchema } from '@objectstack/spec/data';

/**
 * Rule 42: one row for each item and warehouse of which more is reserved than can be used, as long as that is so. The hourly check writes
 * and deletes it (`src/jobs/check-reorder-levels.job.ts`), and a flow sends it (`src/flows/reserved-beyond-notice.flow.ts`), as it is with
 * `erp_low_stock_notice`. No person reads or writes it: no permission set names it, and the API does not serve it.
 */
export const ReservedBeyondNotice = ObjectSchema.create({
  name: 'erp_reserved_beyond_notice',
  label: 'Reserved Beyond Stock Notice',
  pluralLabel: 'Reserved Beyond Stock Notices',
  description: 'What the keeper of a warehouse is told when more of an item is reserved than can be used.',
  icon: 'bell-ring',
  sharingModel: 'public_read_write',
  ownership: 'none',
  enable: { apiEnabled: false, activities: false, feeds: false },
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
