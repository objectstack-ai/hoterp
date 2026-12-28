import { F, P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { atMostFiveDecimals, QUANTITY } from './quantity.js';
import { storedItemCode } from './stored-item-code.js';

/** Below which quantity an item runs low in a warehouse. The fields of the last check are written by the hourly check. */
export const ReorderLevel = ObjectSchema.create({
  name: 'erp_reorder_level',
  label: 'Reorder Level',
  pluralLabel: 'Reorder Levels',
  description: 'The stock an item should not fall below in a warehouse, and how far to fill it up.',
  icon: 'bell-ring',
  color: 'amber',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['usable_quantity', 'projected_quantity', 'suggested_quantity', 'minimum', 'target'], // a phone shows the first three below the name
  fieldGroups: [
    { key: 'level', label: 'Level', fields: ['item', 'item_code', 'warehouse', 'minimum', 'target'] },
    { key: 'last_check', label: 'Last Check', fields: ['is_low', 'low_since', 'usable_quantity', 'held_quantity', 'projected_quantity', 'suggested_quantity', 'checked_at'] },
  ],
  fields: {
    name: {
      type: 'formula',
      label: 'Name',
      returnType: 'text',
      expression: F`record.item.name + ' · ' + record.warehouse.name`,
    },
    item: { type: 'lookup', label: 'Item', reference: 'erp_item', required: true, deleteBehavior: 'cascade', descriptionField: 'code' },
    item_code: storedItemCode,
    warehouse: {
      type: 'lookup',
      label: 'Warehouse',
      reference: 'erp_warehouse',
      required: true,
      deleteBehavior: 'cascade',
      descriptionField: 'code',
    },
    minimum: {
      ...QUANTITY,
      label: 'Minimum',
      required: true,
      min: 0,
      unitConfig: { unitMode: 'record', unitField: 'unit' },
      inlineHelpText: 'In the base unit of the item. The item is low when less than this is projected.',
    },
    target: {
      ...QUANTITY,
      label: 'Target',
      required: true,
      min: 0,
      unitConfig: { unitMode: 'record', unitField: 'unit' },
      inlineHelpText: 'Fill up to this quantity.',
    },
    // The item's base unit. The hook writes it, and the hourly check when it has changed on the item.
    unit: { type: 'text', label: 'Unit', readonly: true, hidden: true },
    is_low: { type: 'boolean', label: 'Low', readonly: true, defaultValue: false },
    usable_quantity: {
      ...QUANTITY,
      label: 'Usable',
      readonly: true,
      unitConfig: { unitMode: 'record', unitField: 'unit' },
      inlineHelpText: 'On hand in this warehouse, without what waits for inspection or is held, and without batches that have expired or are blocked.',
    },
    held_quantity: {
      ...QUANTITY,
      label: 'Held',
      readonly: true,
      unitConfig: { unitMode: 'record', unitField: 'unit' },
      inlineHelpText: 'On hand too, but somebody has to decide about it first, so it is not projected. Batches that are blocked or have expired are not in it. Empty when nothing is held.',
    },
    // Rule 48, rule 127 of docs/stages/04/design.md and rule 218 of docs/stages/06-quality/design.md
    projected_quantity: {
      ...QUANTITY,
      label: 'Projected',
      readonly: true,
      unitConfig: { unitMode: 'record', unitField: 'unit' },
      inlineHelpText: 'What can be used or waits for inspection, with what is requested, still to come from suppliers or still to be made, and without what is still to go to customers or into work orders.',
    },
    suggested_quantity: {
      ...QUANTITY,
      label: 'Suggested',
      readonly: true,
      unitConfig: { unitMode: 'record', unitField: 'unit' },
      inlineHelpText: 'How much to order or make: the target minus what is projected. Empty while the item is not low.',
    },
    // Tells one time that the level is low from the next. The check writes it together with `is_low`.
    low_since: { type: 'datetime', label: 'Low Since', readonly: true, inlineHelpText: 'Which hourly check found it low first.' },
    // Only a check that finds something else writes a level, so this is not when the last one ran.
    checked_at: {
      type: 'datetime',
      label: 'Unchanged Since',
      readonly: true,
      inlineHelpText: 'Every hourly check since then has found the same.',
    },
  },
  validations: [
    atMostFiveDecimals('minimum', 'The minimum'),
    atMostFiveDecimals('target', 'The target'),
    {
      name: 'erp_target_not_below_minimum',
      type: 'script',
      condition: P`record.minimum != null && record.target != null && record.target < record.minimum`,
      message: 'The target is below the minimum. Enter a target of at least the minimum.',
    },
  ],
  indexes: [{ fields: ['item', 'warehouse'], unique: 'organization' }, { fields: ['item_code'] }],
});
