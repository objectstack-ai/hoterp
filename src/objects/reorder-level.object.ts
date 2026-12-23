import { F, P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';

/** Below which quantity an item runs low in a warehouse. The last four fields are written by the hourly check. */
export const ReorderLevel = ObjectSchema.create({
  name: 'erp_reorder_level',
  label: 'Reorder Level',
  pluralLabel: 'Reorder Levels',
  description: 'The stock an item should not fall below in a warehouse, and how far to fill it up.',
  icon: 'bell-ring',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['item', 'warehouse', 'minimum', 'target', 'is_low'],
  fieldGroups: [
    { key: 'level', label: 'Level', fields: ['item', 'warehouse', 'minimum', 'target'] },
    { key: 'last_check', label: 'Last Check', fields: ['is_low', 'usable_quantity', 'suggested_quantity', 'checked_at'] },
  ],
  fields: {
    name: {
      type: 'formula',
      label: 'Name',
      returnType: 'text',
      expression: F`record.item.name + ' · ' + record.warehouse.name`,
    },
    item: { type: 'lookup', label: 'Item', reference: 'erp_item', required: true, deleteBehavior: 'cascade', descriptionField: 'code' },
    warehouse: {
      type: 'lookup',
      label: 'Warehouse',
      reference: 'erp_warehouse',
      required: true,
      deleteBehavior: 'cascade',
      descriptionField: 'code',
    },
    minimum: {
      type: 'number',
      label: 'Minimum',
      required: true,
      precision: 15,
      scale: 5,
      min: 0,
      inlineHelpText: 'In the base unit of the item. The item is low when less than this can be used.',
    },
    target: { type: 'number', label: 'Target', required: true, precision: 15, scale: 5, min: 0, inlineHelpText: 'Fill up to this quantity.' },
    is_low: { type: 'boolean', label: 'Low', readonly: true, defaultValue: false },
    usable_quantity: {
      type: 'number',
      label: 'Usable',
      readonly: true,
      precision: 15,
      scale: 5,
      inlineHelpText: 'On hand in this warehouse, without batches that have expired.',
    },
    suggested_quantity: { type: 'number', label: 'Suggested', readonly: true, precision: 15, scale: 5 },
    checked_at: { type: 'datetime', label: 'Checked At', readonly: true },
  },
  validations: [
    {
      name: 'erp_target_not_below_minimum',
      type: 'script',
      condition: P`record.minimum != null && record.target != null && record.target < record.minimum`,
      message: 'The target is below the minimum. Enter a target of at least the minimum.',
    },
  ],
  indexes: [{ fields: ['item', 'warehouse'], unique: 'organization' }],
});
