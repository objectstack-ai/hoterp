import { P } from '@objectstack/spec';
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

/** Where a step or a part stands in its list, and what a message calls its line. The grid writes it when rows are dragged, and the hook when it is empty. */
export const position = { type: 'number' as const, label: 'Line', scale: 0, min: 1 };
/** The last place given to a step and to a part of a plan or a job. Only the hook of the line reads and writes them. */
export const lastPlaces = {
  last_step: { type: 'number' as const, label: 'Last Step', scale: 0, defaultValue: 0, readonly: true, hidden: true },
  last_part: { type: 'number' as const, label: 'Last Part', scale: 0, defaultValue: 0, readonly: true, hidden: true },
};

/** What to do or to check, on a plan and on a job. */
export const whatToDo = { type: 'text' as const, label: 'What to Do or Check', required: true, maxLength: 500 };

/** A part, on a plan and on a job. Rule 1 holds for its quantity; rule 2 is applied when its issue is posted. */
export const partFields = {
  position,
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
/** In the words of a movement's line. */
export const partValidations = [atMostFiveDecimals('quantity', 'Line {{ record.position }}: the quantity')];
/** Narrow enough to be on a phone together. */
export const partColumns = [
  { name: 'item', width: 160 },
  { name: 'quantity', width: 90 },
  { name: 'unit', width: 110 },
];
