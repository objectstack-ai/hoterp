import { ObjectSchema } from '@objectstack/spec/data';
import { WRITTEN_BY_POSTING } from './costs.js';

/**
 * Which item was ever used by a work order that reported which other: rule 131 of docs/stages/04/design.md. The costing job adds a row when it works out such an order and never takes one away. It only says where an order
 * that used what it had made need not be looked for; the documents decide.
 */
export const ItemMadeFrom = ObjectSchema.create({
  name: 'erp_item_made_from',
  label: 'Made From',
  pluralLabel: 'Made From',
  description: 'Which items were used to make which others.',
  icon: 'git-branch',
  color: 'gray',
  managedBy: 'engine-owned',
  ...WRITTEN_BY_POSTING,
  highlightFields: ['item', 'product'],
  fields: {
    item: { type: 'lookup', label: 'Used Item', reference: 'erp_item', required: true, deleteBehavior: 'cascade', descriptionField: 'code', relatedList: false },
    product: { type: 'lookup', label: 'Made Item', reference: 'erp_item', required: true, deleteBehavior: 'cascade', descriptionField: 'code', relatedList: false },
  },
  indexes: [{ fields: ['item', 'product'], unique: 'organization' }, { fields: ['product'] }],
});
