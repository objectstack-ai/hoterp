import { F, P } from '@objectstack/spec';
import { atMostFiveDecimals, QUANTITY } from './quantity.js';

/** What several objects of docs/stages/06-equipment/design.md have in common. */

/** A done or cancelled job is closed together with its steps and its parts. The actions still write to it. */
export const JOB_CLOSED_STATES = { status: ['done', 'cancelled'] };

/** The machine that a job, a plan or a standstill is about. It is set when the record is made and fixed from then on. */
export const equipment = {
  type: 'lookup' as const,
  label: 'Machine',
  reference: 'erp_equipment',
  required: true,
  readonlyWhen: P`true`, // set on create, then fixed
  deleteBehavior: 'restrict' as const,
  descriptionField: 'code',
};
export const activeEquipment = {
  ...equipment,
  lookupFilters: [{ field: 'active', operator: 'eq' as const, value: true }],
};

/**
 * Where a step or a part stands in its list, counted from 0, and the number that people see. ⛔ The grid of ObjectStack finds a field of this name by itself: whenever a row
 * is added, deleted or dragged it numbers all rows, 0, 1, 2 and so on, and saves those that changed. So every row that is there may get another place, also one that otherwise
 * stays as it is. The hook gives a place to a line that is saved without one.
 */
export const place = {
  position: { type: 'number' as const, label: 'Place', scale: 0, min: 0, hidden: true },
  line_number: { type: 'formula' as const, label: 'Line', returnType: 'number' as const, expression: F`has(record.position) && record.position != null ? record.position + 1 : null` },
};
/** How many places were given to the steps and to the parts of a plan or a job. Only the hook of the line reads and writes them. */
export const lastPlaces = {
  last_step: { type: 'number' as const, label: 'Places Given to Steps', scale: 0, defaultValue: 0, readonly: true, hidden: true },
  last_part: { type: 'number' as const, label: 'Places Given to Parts', scale: 0, defaultValue: 0, readonly: true, hidden: true },
};

/**
 * What a meter shows and how much a machine has worked, with its unit beside it. It declares no `scale`, as the quantities do: 1,200 kilometres are not shown as 1,200.00.
 * An object that has such a number has `meterUnit` too, because the platform finds the unit of a number only on the same record.
 */
export const RUN = { type: 'number' as const, precision: 12, min: 0, max: 9_999_999_999.99, unitConfig: { unitMode: 'record' as const, unitField: 'meter_unit' } };
export const meterUnit = { type: 'text' as const, label: 'Unit of the Meter', readonly: true, hidden: true };
/** What the meter will show at a run, also after it was replaced: that run without what is carried over now. */
export const meterThen = (dueRun: 'next_due_run' | 'due_run') => ({
  type: 'formula' as const,
  label: 'The Meter Then Shows',
  returnType: 'number' as const,
  expression: {
    dialect: 'cel' as const,
    source: `has(record.${dueRun}) && record.${dueRun} != null ? (record.equipment.meter_run != null ? round((record.${dueRun} - record.equipment.meter_run + record.equipment.meter_value) * 100.0) / 100.0 : record.${dueRun}) : null`,
  },
});

/** What to do or to check, on a plan and on a job. */
export const whatToDo = { type: 'text' as const, label: 'What to Do or Check', required: true, maxLength: 500 };

/** A part, on a plan and on a job. Rule 1 holds for its quantity; rule 2 is applied when its issue is posted. */
export const partFields = {
  ...place,
  // What a message calls the part, such as the one that answers New.
  name: { type: 'formula' as const, label: 'Name', returnType: 'text' as const, expression: F`record.item.name` },
  item: {
    type: 'lookup' as const,
    label: 'Item',
    reference: 'erp_item',
    required: true,
    deleteBehavior: 'restrict' as const,
    relatedList: false as const,
    descriptionField: 'code',
    lookupFilters: [
      { field: 'active', operator: 'eq' as const, value: true },
      { field: 'kind', operator: 'ne' as const, value: 'service' },
    ],
    lookupAutofill: [{ target: 'unit', source: 'base_unit', overwrite: true }],
  },
  quantity: {
    ...QUANTITY,
    label: 'Quantity',
    required: true,
    unitConfig: { unitMode: 'record' as const, unitField: 'unit' },
  },
  unit: { type: 'text' as const, label: 'Unit', inlineHelpText: "The item's base unit or one of its other units." },
};
/** It names the quantity and not the line: a message cannot count, and the number of the line is a formula, which does not exist yet when it is checked. */
export const partValidations = [atMostFiveDecimals('quantity', 'The quantity {{ record.quantity }}')];
/** Narrow enough to be on a phone together. */
export const partColumns = [
  { name: 'item', width: 160 },
  { name: 'quantity', width: 90 },
  { name: 'unit', width: 110 },
];
