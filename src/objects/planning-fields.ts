import { P } from '@objectstack/spec';
import { countedQuantity } from './making.js';
import { QUANTITY } from './quantity.js';
import { storedItemCode } from './stored-item-code.js';

/**
 * Part 5A of docs/stages/05/design.md: the fields of an item that say how it is planned (rule 251), and what the results of a run have in common. The names of the first
 * are in `PLANNING_OF_ITEM`, because Purchasing and Production write them and nothing else of an item (src/security/permission-sets.ts).
 */
const BY_NEED = P`has(record.planned_by) && record.planned_by == 'need'`;
const inItsUnit = { unitConfig: { unitMode: 'record' as const, unitField: 'base_unit' } };

export const planningOfItem = {
  planned_by: {
    type: 'select' as const,
    label: 'Planned By',
    defaultValue: 'level',
    options: [
      { value: 'level', label: 'Level', color: 'gray' },
      { value: 'need', label: 'Need', color: 'blue' },
    ],
    inlineHelpText: 'Level: filled up when it falls below its reorder level. Need: ordered or made for each order that needs it, over all levels of the bills of materials.',
  },
  get_it_by: {
    type: 'select' as const,
    label: 'We Get It By',
    options: [
      { value: 'buying', label: 'Buying', color: 'purple' },
      { value: 'making', label: 'Making', color: 'orange' },
    ],
    visibleWhen: BY_NEED,
    requiredWhen: BY_NEED,
    inlineHelpText: 'What planning suggests: to order it, or to make it by its active bill of materials.',
  },
  days_to_get_it: {
    type: 'number' as const,
    label: 'Days to Get It',
    scale: 0,
    min: 0,
    max: 999,
    defaultValue: 0,
    visibleWhen: BY_NEED,
    inlineHelpText: 'Calendar days from ordering it, or from starting to make it, to having it.',
  },
  smallest_order: { ...QUANTITY, ...inItsUnit, label: 'Smallest Order', visibleWhen: BY_NEED, inlineHelpText: 'No less than this is suggested at once. In the base unit.' },
  in_multiples_of: { ...QUANTITY, ...inItsUnit, label: 'In Multiples Of', visibleWhen: BY_NEED, inlineHelpText: 'What a box holds, for example. In the base unit.' },
  days_together: {
    type: 'number' as const,
    label: 'Needs of How Many Days Together',
    scale: 0,
    min: 0,
    max: 365,
    defaultValue: 0,
    visibleWhen: BY_NEED,
    inlineHelpText: 'One suggestion covers what is needed within so many days after its own. 0: one for each day.',
  },
};
export const PLANNING_OF_ITEM = Object.keys(planningOfItem) as (keyof typeof planningOfItem)[];

/** Above zero or empty. `min` would let zero through. */
export const aboveZeroOrEmpty = (field: string, subject: string) => ({
  name: `erp_${field}_above_zero`,
  type: 'script' as const,
  condition: { dialect: 'cel' as const, source: `has(record.${field}) && record.${field} != null && record.${field} <= 0` },
  message: `${subject} must be above zero. Leave it empty if there is none.`,
});

/** On every result: which item, and in which planning place. The run writes them, and an item or a warehouse that is deleted takes its rows along (src/hooks). */
export const plannedItem = {
  item: { type: 'lookup' as const, label: 'Item', reference: 'erp_item', required: true, deleteBehavior: 'restrict' as const, descriptionField: 'code', relatedList: false as const },
  item_code: storedItemCode,
  warehouse: {
    type: 'lookup' as const,
    label: 'Planned For',
    reference: 'erp_warehouse',
    required: true,
    deleteBehavior: 'restrict' as const,
    descriptionField: 'code',
    relatedList: false as const,
    inlineHelpText: 'The warehouse after which the planning place is named. The stock of those that are planned with it counts too.',
  },
  base_unit: { type: 'text' as const, label: 'Base Unit', readonly: true, hidden: true },
};
export const plannedQuantity = (label: string, inlineHelpText?: string) => ({ ...countedQuantity(label, inlineHelpText), defaultValue: undefined });
/** Results are many and nobody writes about them. Nothing of them goes into the activity of a record. */
export const resultOfRun = {
  managedBy: 'engine-owned' as const, // the run, and the actions that accept or mark as seen. A form would let somebody change what the plan says
  sharingModel: 'public_read_write' as const,
  ownership: 'none' as const,
  enable: { activities: false, feeds: false, clone: false, searchable: false },
};
/** The objects that a run writes for an item and a planning place. An item or a warehouse that is deleted takes its rows of them along: src/hooks. */
export const RESULTS_OF_RUN = ['erp_suggestion', 'erp_plan_message', 'erp_plan_late_line', 'erp_plan_item'] as const;
export const waitsFor = {
  type: 'text' as const,
  label: 'Waits For',
  maxLength: 500,
  inlineHelpText: 'Items that it needs and that cannot be planned, at most five. Look under Could Not Be Planned.',
};
