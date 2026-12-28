import { ObjectSchema } from '@objectstack/spec/data';

/**
 * Rule 25: one row for each time a reorder level becomes low, which is what makes the keeper get one notice and not two. The hourly
 * check writes it (`src/jobs/check-reorder-levels.job.ts`) and a flow sends it (`src/flows/low-stock-notice.flow.ts`). No person reads or
 * writes it: no permission set names it, and the API does not serve it. What they see is the notice in the inbox.
 */
export const LowStockNotice = ObjectSchema.create({
  name: 'erp_low_stock_notice',
  label: 'Low Stock Notice',
  pluralLabel: 'Low Stock Notices',
  description: 'What the keeper of a warehouse is told when a reorder level becomes low.',
  icon: 'bell-ring',
  color: 'amber',
  sharingModel: 'public_read_write',
  ownership: 'none',
  enable: { apiEnabled: false, activities: false, feeds: false },
  nameField: 'title',
  fieldGroups: [{ key: 'notice', label: 'Notice', fields: ['level', 'low_since', 'keeper', 'title', 'message', 'told'] }],
  fields: {
    // Emptied when somebody deletes the level, and the next check deletes the row. The platform does the emptying for anyone who may
    // delete the level, if `sharingModel` leaves the row open. `cascade` would ask them for the right to delete this too.
    level: { type: 'lookup', label: 'Reorder Level', reference: 'erp_reorder_level', deleteBehavior: 'set_null' },
    low_since: { type: 'datetime', label: 'Low Since', required: true },
    // Level and moment. Of two servers that check at the same time, the second one's row is refused.
    key: { type: 'text', label: 'Key', required: true, maxLength: 100 },
    keeper: { type: 'user', label: 'Keeper', deleteBehavior: 'set_null', inlineHelpText: 'Empty when the warehouse has none who can read it.' },
    title: { type: 'text', label: 'Title', required: true, maxLength: 500 },
    message: { type: 'textarea', label: 'Message', required: true },
    told: { type: 'boolean', label: 'Told', defaultValue: false, inlineHelpText: 'The notice has been sent.' },
  },
  indexes: [{ fields: ['key'], unique: 'global' }],
});
