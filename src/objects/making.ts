import { F, P } from '@objectstack/spec';
import { activePlan } from './quality-fields.js';
import { atMostFiveDecimals, QUANTITY } from './quantity.js';

/**
 * What the objects of production have in common. The words are those of docs/stages/04/design.md, *Words used here*. A quantity is in the base unit of the
 * item of its own record: the product on a work order, its operations and reports, the material on a material.
 */
export const madeQuantity = (label: string, inlineHelpText?: string) => ({
  ...QUANTITY,
  label,
  unitConfig: { unitMode: 'record' as const, unitField: 'base_unit' },
  inlineHelpText,
});

/** A quantity that only actions and hooks write, never a person. */
export const countedQuantity = (label: string, inlineHelpText?: string) => ({ ...madeQuantity(label, inlineHelpText), readonly: true, defaultValue: 0 });

/** The item's base unit, stored: the platform shows the name of a stored unit, but only the code of one that a formula returns. */
export const storedBaseUnit = { type: 'text' as const, label: 'Base Unit', readonly: true, hidden: true };

/** The day the order was finished, on its materials and operations as well: a report is narrowed to a period only by a date of its own rows. */
export const finishedOn = { type: 'date' as const, label: 'Finished On', readonly: true, hidden: true };

/**
 * What a work order, a line of a purchase order or a line of a request is for, when it is a material of a work order and not a line of a sales order: rules 126 and
 * 128.
 */
export const forMaterial = (inlineHelpText: string) => ({
  type: 'lookup' as const,
  label: 'For Material of Work Order',
  reference: 'erp_work_order_material',
  deleteBehavior: 'set_null' as const,
  descriptionField: 'still_needed_quantity',
  inlineHelpText,
});
/** `made` begins the sentence, such as "This work order is made". */
export const namesOneOfThem = (made: string) => ({
  name: 'erp_for_one_of_them',
  type: 'script' as const,
  condition: P`!isBlank(record.sales_order_line) && !isBlank(record.work_order_material)`,
  message: `${made} for a sales order line or for a material of a work order, not for both.`,
});

export const wastePercent = {
  type: 'percent' as const,
  label: 'Waste',
  precision: 5,
  scale: 2,
  min: 0,
  max: 100,
  defaultValue: 0,
  percentDisplay: 'plain' as const,
  inlineHelpText: 'What is lost on the way, in percent. That much more is planned.',
};

export const mayMakeMore = {
  type: 'percent' as const,
  label: 'May Make More By',
  precision: 5,
  scale: 2,
  min: 0,
  max: 100,
  defaultValue: 0,
  percentDisplay: 'plain' as const,
  inlineHelpText: 'How many good pieces more than ordered may be reported, in percent.',
};

/** Rule 101: a line that says nothing gets the one its item allows. An item with batches is always issued by hand (rule 116). */
export const howTaken = {
  type: 'select' as const,
  label: 'How It Is Taken',
  options: [
    { value: 'when_reported', label: 'When Reported', color: 'blue' },
    { value: 'by_hand', label: 'By Hand', color: 'purple' },
  ],
  inlineHelpText: 'When reported: a report takes it from the stock by itself. By hand: somebody issues it, which every item kept in batches needs. Left empty, the item decides.',
};

/** An operation of a bill or of a work order. `quantity` says what its minutes are for. */
export const operationFields = {
  title: { type: 'formula' as const, label: 'Operation', returnType: 'text' as const, expression: F`string(record.operation_number) + ' · ' + record.name` },
  operation_number: { type: 'number' as const, label: 'Number', required: true, scale: 0, min: 1, inlineHelpText: 'Operations are done in this order. Count in tens, to leave room for more.' },
  name: { type: 'text' as const, label: 'Name', required: true, maxLength: 200 },
  setup_minutes: { ...QUANTITY, label: 'Setup Minutes', min: 0, defaultValue: 0, inlineHelpText: 'Once for each work order, however much it makes.' },
  minutes: { ...QUANTITY, label: 'Minutes', min: 0, defaultValue: 0, inlineHelpText: 'For the quantity that the bill of materials makes.' },
  reported: { type: 'boolean' as const, label: 'Reported', defaultValue: false, inlineHelpText: 'Its pieces are reported. The last operation always is one that is reported.' },
  // Rules 201 and 210 of docs/stages/06-quality/design.md.
  plan: { ...activePlan, label: 'Inspection Plan', relatedList: false as const, inlineHelpText: 'Its good pieces are inspected by this plan before they go on. Such an operation is always one that is reported. Nothing is inspected by it yet.' },
  instructions: { type: 'textarea' as const, label: 'Instructions', maxLength: 10000 },
  // Rule 271 of docs/stages/05/design.md: an operation that names one is done outside.
  service: {
    type: 'lookup' as const,
    label: 'Service',
    reference: 'erp_item',
    deleteBehavior: 'restrict' as const,
    descriptionField: 'code',
    lookupFilters: [
      { field: 'active', operator: 'eq' as const, value: true },
      { field: 'kind', operator: 'eq' as const, value: 'service' },
    ],
    relatedList: false as const,
    inlineHelpText: 'Only if a supplier does this operation: the service that is bought for each piece. It is then always reported, and has no minutes.',
  },
};
export const operationValidations = [
  atMostFiveDecimals('setup_minutes', 'The setup minutes of {{ record.name }}: the number'),
  atMostFiveDecimals('minutes', 'The minutes of {{ record.name }}: the number'),
];
