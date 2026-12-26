import { defineDataset } from '@objectstack/spec/ui';

/** Quantities are added per unit only, so whatever shows one shows the unit too. Without a format a sum is cut to two decimals. */
const QUANTITY = '0,0.[00000]';
const item = { name: 'item', field: 'item', type: 'lookup' as const, label: 'Item', description: 'The goods.', synonyms: ['product', 'article'] };
const item_code = { name: 'item_code', field: 'item.code', type: 'string' as const, label: 'Item Code', description: 'The code of the item.', synonyms: ['article number'] };
const supplier = { name: 'supplier', field: 'supplier', type: 'lookup' as const, label: 'Supplier', description: 'Who delivered the goods.', synonyms: ['vendor'] };
const unit = { name: 'unit', field: 'unit', type: 'string' as const, label: 'Unit', description: "The item's base unit.", synonyms: ['unit of measure'] };

/** Rule 219. The month is that in which the inspection was finished, in the organization's time zone. */
export const InspectionDataset = defineDataset({
  name: 'erp_inspection',
  label: 'Inspections',
  object: 'erp_inspection',
  include: ['item', 'operation'],
  dimensions: [
    supplier, item, item_code, unit,
    // An operation belongs to one work order. By its number and its name, those of all orders for an item are in one row.
    { name: 'operation_number', field: 'operation.operation_number', type: 'number', label: 'Number', description: 'The number of the operation at which the pieces were made.', synonyms: ['step'] },
    { name: 'operation', field: 'operation.name', type: 'string', label: 'Operation', description: 'The operation at which the pieces were made.', synonyms: ['task'] },
    { name: 'month', field: 'finished_at', type: 'date', dateGranularity: 'month', label: 'Month', description: 'The month in which the inspection was finished.', synonyms: ['period'] },
    { name: 'finished_at', field: 'finished_at', type: 'date', label: 'Finished', description: 'The day on which the inspection was finished.', synonyms: ['done on'] },
    { name: 'status', field: 'status', type: 'string', label: 'Status', description: 'Open, in progress, done or cancelled.', synonyms: ['state'] },
    { name: 'kind', field: 'kind', type: 'string', label: 'Kind', description: 'Received, returned by a customer, made, or in stock.', synonyms: ['type'] },
  ],
  measures: [
    // Counted by a field that each of them has: the list that a number opens shows the counted field.
    { name: 'inspections', aggregate: 'count', field: 'item', label: 'Inspections', description: 'How many inspections.', synonyms: ['checks'] },
    { name: 'inspected', aggregate: 'sum', field: 'quantity', format: QUANTITY, label: 'Inspected', description: 'How much was inspected.', synonyms: ['quantity'] },
    {
      name: 'not_ok', aggregate: 'sum', field: 'not_ok_quantity', format: QUANTITY, label: 'Not OK', description: 'What was rejected, less what turned out to be good after all.', synonyms: ['rejected', 'bad'],
    },
    {
      name: 'not_ok_share', derived: { op: 'ratio', of: ['not_ok', 'inspected'] }, format: '0.0%', label: 'Not OK in Percent', description: 'What was not OK, of what was inspected.', synonyms: ['reject rate', 'defect rate'],
    },
  ],
});

/** Rule 219: what was held and why. */
export const HoldDataset = defineDataset({
  name: 'erp_hold',
  label: 'Held Goods',
  object: 'erp_hold',
  include: ['item', 'inspection'],
  dimensions: [
    { name: 'reason', field: 'reason', type: 'string', label: 'Reason', description: 'Why it was held.', synonyms: ['cause'] },
    { name: 'kind', field: 'kind', type: 'string', label: 'Kind', description: 'Goods in stock or pieces at an operation.', synonyms: ['type'] },
    item, item_code, supplier, unit,
    { name: 'month', field: 'created_at', type: 'date', dateGranularity: 'month', label: 'Month', description: 'The month in which it was held.', synonyms: ['period'] },
    { name: 'status', field: 'status', type: 'string', label: 'Status', description: 'Open, decided or cancelled.', synonyms: ['state'] },
  ],
  measures: [
    { name: 'holds', aggregate: 'count', field: 'item', label: 'Held Goods', description: 'How often something was held.', synonyms: ['holds'] },
    { name: 'held', aggregate: 'sum', field: 'not_ok_quantity', format: QUANTITY, label: 'Quantity', description: 'What was held, less what turned out to be good after all.', synonyms: ['quantity'] },
  ],
});

/** What was decided about held goods and pieces. *Production Overview* asks it for the pieces that were scrapped, with the reason of their hold. */
export const HoldDecisionDataset = defineDataset({
  name: 'erp_hold_decision',
  label: 'Decisions about Held Goods',
  object: 'erp_hold_decision',
  include: ['hold'],
  dimensions: [
    { name: 'reason', field: 'hold.reason', type: 'string', label: 'Reason', description: 'Why it was held.', synonyms: ['cause'] },
    { name: 'product', field: 'hold.item', type: 'lookup', label: 'Product', description: 'The held goods.', synonyms: ['item'] },
    { name: 'unit', field: 'unit', type: 'string', label: 'Unit', description: "The item's base unit.", synonyms: ['unit of measure'] },
    { name: 'decision', field: 'decision', type: 'string', label: 'Decision', description: 'What became of it: used, inspected again, scrapped, returned or reworked.', synonyms: ['outcome'] },
    { name: 'decided_on', field: 'decided_on', type: 'date', label: 'Date', description: 'The day of the decision.', synonyms: ['day'] },
  ],
  measures: [
    { name: 'decisions', aggregate: 'count', field: 'decision', label: 'Decisions', description: 'How many decisions.', synonyms: ['rulings'] },
    { name: 'quantity', aggregate: 'sum', field: 'quantity', format: QUANTITY, label: 'Quantity', description: 'How much was decided about, in the base unit of the item.', synonyms: ['amount'] },
  ],
});
