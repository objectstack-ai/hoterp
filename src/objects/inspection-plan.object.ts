import { ObjectSchema } from '@objectstack/spec/data';

/** What to check on an item, and who is told when something is held. What a plan and its checks may look like together says rule 201. */
export const InspectionPlan = ObjectSchema.create({
  name: 'erp_inspection_plan',
  label: 'Inspection Plan',
  pluralLabel: 'Inspection Plans',
  description: 'What to check on goods, with the limits, and how much of them to look at.',
  icon: 'clipboard-list',
  color: 'green',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['name', 'responsible', 'look_at_percent', 'look_at_least', 'active'],
  searchableFields: ['name'],
  relatedLists: [
    { list: 'erp_item.inspect_when_received', label: 'Items Inspected When Received' },
    { list: 'erp_item.inspect_when_returned', label: 'Items Inspected When Returned' },
    { list: 'erp_item.inspect_when_made', label: 'Items Inspected When Made' },
    'erp_inspection',
  ],
  pinOverview: false, // see src/pages/lines.ts
  enable: { files: true, clone: false },
  fieldGroups: [
    { key: 'plan', label: 'Plan', fields: ['name', 'responsible', 'active', 'look_at_percent', 'look_at_least', 'instructions'] },
    {
      key: 'checks',
      label: 'Checks',
      relatedList: 'erp_inspection_plan_check',
      tableColumns: ['line_number', 'what', 'kind', 'lowest', 'highest', 'unit', 'pieces', 'device_needed', 'picture'],
      // What and kind are on a phone together. ⛔ No picture: see the checks of an inspection (inspection.object.ts).
      formColumns: [
        { name: 'what', width: 200 },
        { name: 'kind', width: 120 },
        { name: 'unit', width: 90 },
        { name: 'lowest', width: 90 },
        { name: 'highest', width: 90 },
        { name: 'pieces', width: 80 },
        { name: 'device_needed', width: 110 },
        { name: 'how_to', width: 220 },
      ],
    },
  ],
  fields: {
    name: { type: 'text', label: 'Name', required: true, unique: 'organization', maxLength: 200, inlineHelpText: 'Such as Panels, Surface and Thickness.' },
    responsible: {
      type: 'user',
      label: 'Responsible',
      reference: 'sys_user',
      required: true,
      deleteBehavior: 'restrict',
      inlineHelpText: 'Who is told when goods are held after an inspection by this plan, and whom to ask about goods that wait.',
    },
    look_at_percent: {
      type: 'percent',
      label: 'Look At',
      required: true,
      precision: 5,
      scale: 2,
      min: 0,
      max: 100,
      defaultValue: 100,
      percentDisplay: 'plain',
      inlineHelpText: 'How much of the goods to take out and look at, in percent. It is a hint for the inspector and decides nothing.',
    },
    look_at_least: {
      type: 'number', label: 'But at Least', required: true, scale: 0, min: 0, max: 9_999_999_999, defaultValue: 0, inlineHelpText: "In the item's base unit, and never more than there is.",
    },
    instructions: { type: 'textarea', label: 'Instructions', maxLength: 5000 },
    active: { type: 'boolean', label: 'Active', defaultValue: true, inlineHelpText: 'An inactive plan cannot be chosen any more.' },
    last_check: { type: 'number', label: 'Places Given to Checks', scale: 0, defaultValue: 0, readonly: true, hidden: true },
  },
});
