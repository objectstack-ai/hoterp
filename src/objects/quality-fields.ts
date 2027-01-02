import { P } from '@objectstack/spec';
import { atMostFiveDecimals, QUANTITY } from './quantity.js';
import { keptShelf } from './shelf-fields.js';

/** What the objects of docs/stages/06-quality/design.md have in common. */

/** A finished or cancelled inspection is closed together with its rows. The actions still write to it. */
export const INSPECTION_CLOSED_STATES = { status: ['done', 'cancelled'] };

/**
 * Inspections, their rows and holds are made by postings and actions, and never deleted: without one, what waits or is held would stay so for good. No permission set stops
 * the owner of the installation, so the object itself does, over every way in. A person still writes the fields that are not `readonly`.
 */
export const KEPT_BY_THE_SYSTEM = { managedBy: 'engine-owned' as const, userActions: { edit: true } };

/** A quantity of the goods or pieces that an inspection or a hold is about, in the item's base unit. Only actions write one. */
export const goodsQuantity = (label: string, inlineHelpText?: string) => ({
  ...QUANTITY,
  label,
  min: 0,
  readonly: true,
  unitConfig: { unitMode: 'record' as const, unitField: 'unit' },
  inlineHelpText,
});

/**
 * Where the goods or pieces came from: the posted receipt, return or production report, as the ledger names its documents. Goods that are inspected or put
 * aside by hand have none. Written when the inspection or the hold is made, and never changed.
 */
export const source = {
  source_object: { type: 'text' as const, label: 'Source Object', readonly: true, hidden: true, maxLength: 100 },
  source_record: { type: 'text' as const, label: 'Source Record', readonly: true, hidden: true, maxLength: 100, referenceVia: 'source_object' },
  source_line: { type: 'text' as const, label: 'Source Line', readonly: true, hidden: true, maxLength: 100 },
  source_line_number: { type: 'number' as const, label: 'Line of the Source', scale: 0, readonly: true },
  source_document_number: { type: 'text' as const, label: 'Came With', readonly: true, maxLength: 100, inlineHelpText: 'The receipt, the return or the production report the goods came with.' },
};
/** On the page of such a document: its inspections and its holds. No lookup leads there, so the platform shows neither list unless it is named. */
export const QUALITY_LISTS = [
  { list: 'erp_inspection', columns: ['inspection_number', 'source_line_number', 'item', 'quantity', 'status', 'rejected_quantity', 'where_they_stand'] },
  { list: 'erp_hold', columns: ['hold_number', 'source_line_number', 'item', 'left_quantity', 'status', 'reason', 'where_they_stand'] },
];
/** On the page of a work order and of an operation: the inspections and holds of pieces that were made there. */
export const PIECES_LISTS = [
  { list: 'erp_inspection', columns: ['inspection_number', 'operation', 'quantity', 'status', 'rejected_quantity', 'where_they_stand'] },
  { list: 'erp_hold', columns: ['hold_number', 'operation', 'left_quantity', 'status', 'reason', 'where_they_stand'] },
];
/** An operation of a work order whose pieces are meant. */
export const madeAt = {
  work_order: { type: 'lookup' as const, label: 'Work Order', reference: 'erp_work_order', readonly: true, deleteBehavior: 'restrict' as const },
  operation: { type: 'lookup' as const, label: 'Operation', reference: 'erp_work_order_operation', readonly: true, deleteBehavior: 'restrict' as const },
};
/**
 * Rule 211: the row of the ledger with which pieces of a last operation came into stock, on the inspection or the decision that brought them in. Nobody writes it by hand. Whoever
 * reverses their report finds the row by its source, as any row of the report.
 */
export const cameInWith = {
  type: 'lookup' as const,
  label: 'Came into Stock With',
  reference: 'erp_stock_ledger',
  readonly: true,
  deleteBehavior: 'restrict' as const,
  relatedList: false as const,
  visibleWhen: P`has(record.ledger_row) && record.ledger_row != null`,
};
const supplierOf = { type: 'lookup' as const, label: 'Supplier', reference: 'erp_supplier', readonly: true, deleteBehavior: 'restrict' as const, descriptionField: 'code' };
/** The goods. Nobody changes them: what is wrong is put right with another inspection or another hold. */
export const goods = {
  item: { type: 'lookup' as const, label: 'Item', reference: 'erp_item', required: true, readonly: true, deleteBehavior: 'restrict' as const, descriptionField: 'code' },
  warehouse: { type: 'lookup' as const, label: 'Warehouse', reference: 'erp_warehouse', readonly: true, deleteBehavior: 'restrict' as const, relatedList: false as const },
  batch: { type: 'lookup' as const, label: 'Batch', reference: 'erp_batch', readonly: true, deleteBehavior: 'restrict' as const },
  shelf: keptShelf,
  unit: { type: 'text' as const, label: 'Unit', readonly: true, hidden: true },
  supplier: supplierOf,
};
export const whereTheyStand = { type: 'text' as const, label: 'Where They Stand', maxLength: 200, inlineHelpText: 'Such as Goods In, rack 3. The goods stay in their warehouse.' };

/** What to check, on a plan and on an inspection. */
export const checkFields = {
  what: { type: 'text' as const, label: 'What to Check', required: true, maxLength: 500 },
  kind: {
    type: 'select' as const,
    label: 'Kind',
    required: true,
    defaultValue: 'yes_or_no',
    options: [
      { value: 'yes_or_no', label: 'Yes or No', color: 'blue' },
      { value: 'measured', label: 'Measured', color: 'purple' },
    ],
  },
};
const MEASURED = P`has(record.kind) && record.kind == 'measured'`;
/** A value that is measured, and its limits: it may be below zero, and has at most five decimals (rules 201 and 206). */
const measured = { type: 'number' as const, precision: 15, min: -9_999_999_999.99999, max: 9_999_999_999.99999, visibleWhen: MEASURED };
export const limitFields = {
  unit: { type: 'text' as const, label: 'Measured In', maxLength: 50, visibleWhen: MEASURED, inlineHelpText: 'Such as mm, % or °C.' },
  lowest: { ...measured, label: 'Lowest', inlineHelpText: 'The lowest value that is still OK.' },
  highest: { ...measured, label: 'Highest', inlineHelpText: 'The highest value that is still OK.' },
};
export const measuredValue = { ...measured, label: 'Value' };
export const limitValidations = [
  atMostFiveDecimals('lowest', 'The lowest value of {{ record.what }}'),
  atMostFiveDecimals('highest', 'The highest value of {{ record.what }}'),
  {
    name: 'erp_limits_of_check',
    type: 'script' as const,
    condition: P`record.kind == 'measured' && record.lowest == null && record.highest == null`,
    message: '{{ record.what }} is measured, so it needs a lowest value, a highest value or both.',
  },
  {
    name: 'erp_lowest_above_highest',
    type: 'script' as const,
    condition: P`record.kind == 'measured' && record.lowest != null && record.highest != null && double(record.lowest) > double(record.highest)`,
    message: 'The lowest value of {{ record.what }} is above its highest value.',
  },
];
/** The plan that says what to check. Only an active one can be chosen (rule 201). */
export const activePlan = {
  type: 'lookup' as const,
  reference: 'erp_inspection_plan',
  deleteBehavior: 'restrict' as const,
  lookupFilters: [{ field: 'active', operator: 'eq' as const, value: true }],
};
/**
 * The hold whose goods a line takes, or brings back from the workshop (rule 214). *Scrap*, *Return to Supplier*, *Rework* and *Return* of materials write it, and never a person.
 */
export const holdOfLine = {
  type: 'lookup' as const,
  label: 'Held Goods',
  reference: 'erp_hold',
  readonly: true,
  deleteBehavior: 'restrict' as const,
  visibleWhen: P`has(record.hold) && record.hold != null`,
};
