import { defineDataset } from '@objectstack/spec/ui';

// What the *Production Overview* and the reports of production count. Card 8 of stage 4 owns this file. Quantities are added per unit only, so whatever shows a quantity shows the
// unit too, and without a format a sum is cut to two decimals: a quantity has up to five.
const quantity = { aggregate: 'sum' as const, format: '0,0.[00000]' };
const unit = (description: string) => ({ name: 'unit', field: 'base_unit', type: 'string' as const, label: 'Unit', description, synonyms: ['unit of measure'] });
const ofOrder = [
  { name: 'order_number', field: 'work_order.order_number', type: 'string' as const, label: 'Work Order', description: 'The number of the work order.', synonyms: ['job'] },
  { name: 'order_status', field: 'work_order.status', type: 'string' as const, label: 'Status', description: 'Draft, released, finished or cancelled.', synonyms: ['state'] },
  { name: 'finished_on', field: 'finished_on', type: 'date' as const, label: 'Finished On', description: 'The day the work order was finished.', synonyms: ['completed'] },
];

export const WorkOrderDataset = defineDataset({
  name: 'erp_work_order',
  label: 'Work Orders',
  object: 'erp_work_order',
  dimensions: [
    { name: 'product', field: 'product', type: 'lookup', label: 'Product', description: 'What is made.', synonyms: ['item', 'article'] },
    { name: 'status', field: 'status', type: 'string', label: 'Status', description: 'Draft, released, finished or cancelled.', synonyms: ['state'] },
    { name: 'start_on', field: 'start_on', type: 'date', label: 'Start On', description: 'When the work is to start.', synonyms: ['start'] },
    { name: 'due_on', field: 'due_on', type: 'date', label: 'Due On', description: 'When it is to be done.', synonyms: ['deadline'] },
    unit("The product's base unit."),
  ],
  measures: [
    { name: 'orders', aggregate: 'count', label: 'Work Orders', description: 'How many work orders.', synonyms: ['jobs'] },
    { name: 'made', ...quantity, field: 'made_quantity', label: 'Made', description: 'Good pieces that came into stock, in the base unit of the product.', synonyms: ['produced', 'output'] },
    { name: 'open', ...quantity, field: 'open_quantity', label: 'Open', description: 'What is still to be made, in the base unit of the product.', synonyms: ['still to make'] },
  ],
});

export const WorkOrderMaterialDataset = defineDataset({
  name: 'erp_work_order_material',
  label: 'Materials of Work Orders',
  object: 'erp_work_order_material',
  include: ['work_order', 'item'],
  dimensions: [
    ...ofOrder,
    { name: 'item', field: 'item', type: 'lookup', label: 'Item', description: 'The material.', synonyms: ['component'] },
    { name: 'item_code', field: 'item.code', type: 'string', label: 'Item Code', description: 'The code of the material.', synonyms: ['article number'] },
    unit("The material's base unit."),
  ],
  measures: [
    { name: 'orders', aggregate: 'count_distinct', field: 'work_order', label: 'Work Orders', description: 'How many work orders.', synonyms: ['jobs'] },
    { name: 'required', ...quantity, field: 'required_quantity', label: 'Planned', description: 'What was planned when the order was last released.', synonyms: ['required'] },
    { name: 'used', ...quantity, field: 'used_quantity', label: 'Used', description: 'Issued and taken, less what was brought back.', synonyms: ['consumed'] },
    { name: 'more', label: 'Difference', description: 'Used less planned.', synonyms: ['overuse'], format: '0,0.[00000]', derived: { op: 'difference', of: ['used', 'required'] } },
  ],
});

export const WorkOrderOperationDataset = defineDataset({
  name: 'erp_work_order_operation',
  label: 'Operations of Work Orders',
  object: 'erp_work_order_operation',
  include: ['work_order'],
  dimensions: [
    ...ofOrder,
    { name: 'operation_number', field: 'operation_number', type: 'number', label: 'Number', description: 'The number of the operation on its order.', synonyms: ['step'] },
    { name: 'operation', field: 'name', type: 'string', label: 'Operation', description: 'What is done.', synonyms: ['task'] },
    { name: 'work_center', field: 'work_center', type: 'lookup', label: 'Work Center', description: 'Where it is done.', synonyms: ['machine', 'department'] },
  ],
  measures: [
    { name: 'operations', aggregate: 'count', label: 'Operations', description: 'How many operations of work orders.', synonyms: ['steps'] },
    { name: 'planned_minutes', aggregate: 'sum', field: 'planned_minutes', format: '0,0', label: 'Planned Minutes', description: 'Setup and work for the quantity of the order.', synonyms: ['planned time'] },
    { name: 'reported_minutes', aggregate: 'sum', field: 'minutes_reported', format: '0,0', label: 'Reported Minutes', description: 'The minutes on the reports that are in force.', synonyms: ['actual time'] },
    { name: 'more', label: 'Difference', description: 'Reported less planned.', synonyms: ['overrun'], format: '0,0', derived: { op: 'difference', of: ['reported_minutes', 'planned_minutes'] } },
  ],
});

export const ProductionReportDataset = defineDataset({
  name: 'erp_production_report',
  label: 'Production Reports',
  object: 'erp_production_report',
  dimensions: [
    { name: 'scrap_reason', field: 'scrap_reason', type: 'string', label: 'Reason', description: 'Why pieces were scrapped: material, machine, work or other.', synonyms: ['cause'] },
    { name: 'product', field: 'product', type: 'lookup', label: 'Product', description: 'What is made.', synonyms: ['item'] },
    { name: 'status', field: 'status', type: 'string', label: 'Status', description: 'Draft, posted, reversed or reversal. Only posted reports are in force.', synonyms: ['state'] },
    { name: 'report_date', field: 'report_date', type: 'date', label: 'Date', description: 'The day the work was done.', synonyms: ['day'] },
    unit("The product's base unit."),
  ],
  measures: [
    { name: 'reports', aggregate: 'count', label: 'Reports', description: 'How many production reports.', synonyms: ['confirmations'] },
    { name: 'scrapped', ...quantity, field: 'scrapped_quantity', label: 'Scrapped', description: 'Pieces that were lost, in the base unit of the product.', synonyms: ['scrap', 'waste'] },
    { name: 'good', ...quantity, field: 'good_quantity', label: 'Good', description: 'Pieces that were passed on, in the base unit of the product.', synonyms: ['yield'] },
  ],
});
