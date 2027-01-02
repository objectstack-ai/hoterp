import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { onShelf } from './shelf-fields.js';

/** Rule 386 of docs/stages/07/design.md: where an item is put in a warehouse as a rule. A proposal: goods can lie anywhere, and on several shelves. */
export const UsualShelf = ObjectSchema.create({
  name: 'erp_usual_shelf',
  label: 'Usual Shelf',
  pluralLabel: 'Usual Shelves',
  description: 'The shelf on which an item is put in a warehouse as a rule. Lines that bring it in propose it.',
  icon: 'map-pin',
  color: 'amber',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['item', 'warehouse', 'shelf'],
  fields: {
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.item.code + ' · ' + record.shelf.full_code` },
    item: { type: 'lookup', label: 'Item', reference: 'erp_item', required: true, deleteBehavior: 'cascade', descriptionField: 'code' },
    warehouse: { type: 'lookup', label: 'Warehouse', reference: 'erp_warehouse', required: true, deleteBehavior: 'cascade', descriptionField: 'code', relatedList: false },
    shelf: { ...onShelf('warehouse', { active: true, listed: true }), required: true, deleteBehavior: 'cascade', dependsOn: ['warehouse'] },
  },
  indexes: [{ fields: ['item', 'warehouse'], unique: 'organization' }, { fields: ['shelf'] }],
});
