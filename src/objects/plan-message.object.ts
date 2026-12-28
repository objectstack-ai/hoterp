import { ObjectSchema } from '@objectstack/spec/data';
import { plannedItem, plannedQuantity, resultOfRun } from './planning-fields.js';

const about = (label: string, reference: string) => ({ type: 'lookup' as const, label, reference, readonly: true, deleteBehavior: 'set_null' as const, relatedList: false as const });

/** Rule 261 of docs/stages/05/design.md: what does not fit about something that is on order already. It changes nothing: a person does, on the document. */
export const PlanMessage = ObjectSchema.create({
  name: 'erp_plan_message',
  label: 'Plan Message',
  pluralLabel: 'Plan Messages',
  description: 'What the plan says about an order, a request or a work order that is there already.',
  icon: 'message-square-warning',
  color: 'amber',
  ...resultOfRun,
  nameField: 'document',
  highlightFields: ['kind', 'item', 'quantity', 'day', 'wanted_on', 'wanted_quantity'],
  fieldGroups: [
    { key: 'message', label: 'Message', fields: ['kind', 'document', 'purchase_order', 'purchase_request', 'work_order', 'item', 'item_code', 'warehouse'] },
    { key: 'now', label: 'As It Is', fields: ['quantity', 'day'] },
    { key: 'better', label: 'What Would Do', fields: ['wanted_quantity', 'wanted_on', 'rests_on_day', 'rests_on_wanted'] },
    { key: 'seen', label: 'Seen', fields: ['seen_by', 'seen_at'] },
  ],
  fields: {
    kind: {
      type: 'select',
      label: 'Message',
      required: true,
      readonly: true,
      options: [
        { value: 'needed_earlier', label: 'Needed Earlier', color: 'red' },
        { value: 'too_early', label: 'Too Early', color: 'yellow' },
        { value: 'less_needed', label: 'Less Needed', color: 'orange' },
        { value: 'not_needed', label: 'Not Needed', color: 'purple' },
        { value: 'still_a_draft', label: 'Still a Draft', color: 'gray' },
      ],
    },
    // Number and line as a text: it stays when a draft is deleted before the next run.
    document: { type: 'text', label: 'About', required: true, readonly: true, maxLength: 200 },
    // The document to open, and the line that the message is about.
    purchase_order: about('Purchase Order', 'erp_purchase_order'),
    purchase_order_line: { ...about('Purchase Order Line', 'erp_purchase_order_line'), hidden: true },
    purchase_request: about('Purchase Request', 'erp_purchase_request'),
    purchase_request_line: { ...about('Purchase Request Line', 'erp_purchase_request_line'), hidden: true },
    work_order: about('Work Order', 'erp_work_order'),
    ...plannedItem,
    quantity: plannedQuantity('On Order'),
    day: { type: 'date', label: 'Comes On', required: true, readonly: true, inlineHelpText: 'Today at the earliest: what should have come already counts as coming today.' },
    wanted_quantity: plannedQuantity('Enough Would Be'),
    wanted_on: { type: 'date', label: 'Wanted On', readonly: true, inlineHelpText: 'For Still a Draft, the day by which it should have been ordered or started.' },
    // Rule 261: a message that was seen comes back when anything of it changes, but not when a day only moves on with today. These are the days that do not.
    rests_on_day: { type: 'date', label: 'Day of the Document', readonly: true, hidden: true },
    rests_on_wanted: { type: 'date', label: 'Day of the Need', readonly: true, hidden: true },
    seen_by: { type: 'user', label: 'Seen By', readonly: true, deleteBehavior: 'set_null' },
    seen_at: { type: 'datetime', label: 'Seen', readonly: true, inlineHelpText: 'It is hidden until something of it changes. Still a Draft comes back after seven days.' },
  },
  indexes: [{ fields: ['seen_at', 'kind'] }, { fields: ['item', 'warehouse'] }, { fields: ['item_code'] }, { fields: ['warehouse'] }],
});
