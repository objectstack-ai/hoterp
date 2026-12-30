import { ObjectSchema } from '@objectstack/spec/data';
import { FOR_WHO_SEES_COSTS, WRITTEN_BY_POSTING, baseUnit, companyAmount, inBaseUnit, itemCode, itemOf } from './costs.js';

/**
 * What a work order has cost so far and what of that is in the goods it made: rules 129 to 132 of docs/stages/04/design.md. One row for each order that was released. The costing job makes the rows, and takes one before it
 * works out its order (src/logic/costs/order-figures.ts). An object of its own, because only *Sees Costs* reads it.
 */
export const WorkOrderCost = ObjectSchema.create({
  name: 'erp_work_order_cost',
  label: 'Work Order Cost',
  pluralLabel: 'Work Order Costs',
  description: 'What each work order has cost so far, and what is in progress.',
  icon: 'coins',
  color: 'blue',
  managedBy: 'engine-owned',
  ...WRITTEN_BY_POSTING,
  nameField: 'order_number',
  highlightFields: ['order_number', 'item', 'total', 'made_value', 'in_progress', 'cost_missing'],
  searchableFields: ['order_number'],
  fields: {
    // Kept here too: who sees costs may not read work orders, as Accounts.
    order_number: { type: 'text', label: 'Work Order Number', required: true, maxLength: 100 },
    work_order: { type: 'lookup', label: 'Work Order', reference: 'erp_work_order', required: true, deleteBehavior: 'cascade' },
    item: itemOf({ label: 'Product', relatedList: false }),
    item_code: itemCode,
    material: companyAmount('Material', { ...FOR_WHO_SEES_COSTS, inlineHelpText: 'What the materials were worth that the order used, less what came back.' }),
    work: companyAmount('Work', { ...FOR_WHO_SEES_COSTS, inlineHelpText: 'The minutes of its reports, at the hourly rate of the day on which each was posted.' }),
    total: companyAmount('Cost So Far', { ...FOR_WHO_SEES_COSTS, inlineHelpText: 'Material and work together.' }),
    made_value: companyAmount('Value of What Was Made', { ...FOR_WHO_SEES_COSTS, inlineHelpText: 'At the expected cost until the order is finished, and then at what it cost.' }),
    // Empty once the order is finished: what is left then is no work in progress, and the list of losses has it.
    in_progress: companyAmount('Work in Progress', { ...FOR_WHO_SEES_COSTS, inlineHelpText: 'The cost so far less the value of what was made. Empty when the order is finished.' }),
    // Rule 130: for the whole order, as the job worked it out first after the newest Release, and for how many pieces that is.
    expected_material: companyAmount('Expected Material', FOR_WHO_SEES_COSTS),
    expected_work: companyAmount('Expected Work', FOR_WHO_SEES_COSTS),
    expected_quantity: inBaseUnit('Expected For', { inlineHelpText: 'How many pieces the expected material and work are for: the quantity to make when the order was last released.' }),
    unit: baseUnit,
    cost_missing: { type: 'boolean', label: 'Cost Missing', defaultValue: false, inlineHelpText: 'A material had no cost, or some of it had none, when the expected cost was worked out. What has no cost counts as zero in it.' },
    // The revision of the order that the expected amounts belong to.
    revision: { type: 'number', label: 'Revision', scale: 0, hidden: true },
    // How many steps of making its product is from what is bought. The job values what is made after what it is made from.
    making_level: { type: 'number', label: 'Making Level', scale: 0, hidden: true },
    // Rule 131: whether it used something on a later day than that of its first report. Only such an order can have used what it had made.
    used_later: { type: 'boolean', label: 'Used Something After Its First Report', defaultValue: false, hidden: true },
    // Taken before the job reads anything for the order. Empty: not worked out yet.
    looked_at: { type: 'datetime', label: 'Looked At', hidden: true },
  },
  indexes: [{ fields: ['work_order'], unique: 'organization' }, { fields: ['item', 'making_level'] }, { fields: ['in_progress'] }],
});
