import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';
import { TICKED_ROWS } from './ticked.js';

/** Which plan is asked for: the field offers only an active one (rule 201), and the body checks it again. */
const plan = { field: 'plan', objectOverride: 'erp_inspection', required: true };
/** What is wrong with goods, as a hold says it. */
const heldAs = (field: 'reason' | 'what_is_wrong' | 'pictures') => ({ field, objectOverride: 'erp_hold' });

const OPEN = P`record.status == 'open'`;
const UNFINISHED = P`record.status in ['open', 'in_progress']`;

/** Rule 205. */
export const StartInspection = defineAction({
  name: 'erp_start_inspection',
  label: 'Start',
  objectName: 'erp_inspection',
  icon: 'play',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record', 'record_row'],
  requiredPermissions: ['erp_inspect_goods'],
  visible: OPEN,
  description: 'It becomes yours, and gets the checks of its plan to fill in.',
  successMessage: '{{ record.inspection_number }} is in progress.',
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Starts the inspection of goods: the caller becomes its inspector, and the checks of its inspection plan are copied to it to be filled in, one row for each piece that is measured. Finishing an inspection is left to a person.',
  },
  ...notBuiltYet(['erp_inspect_goods']),
});

/** Rule 207. ⛔ Not for an AI agent: it cannot be undone (docs/stages/06-quality/design.md, *Screens*). */
export const FinishInspection = defineAction({
  name: 'erp_finish_inspection',
  label: 'Finish',
  objectName: 'erp_inspection',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 2,
  locations: ['record', 'record_row'],
  requiredPermissions: ['erp_inspect_goods'],
  visible: UNFINISHED,
  description: 'What is not rejected can be used from now on. This cannot be undone.',
  submitText: 'Finish',
  params: [
    { name: 'rejected', label: 'Rejected', type: 'number', defaultValue: 0, helpText: 'How much is not OK, in the base unit. It is held until a quality manager has decided about it.' },
    { ...heldAs('reason'), required: false, helpText: 'Only when something is rejected.' },
    heldAs('what_is_wrong'),
    { ...heldAs('pictures'), helpText: 'Of what is rejected, if they help. Those of checks that are not OK come along by themselves.' },
  ],
  successMessage: '{{ record.inspection_number }} is done.',
  refreshAfter: true,
  ...notBuiltYet(['erp_inspect_goods']),
});

/** Rule 207, for ticked inspections whose plan has no checks. */
export const AcceptInspections = defineAction({
  name: 'erp_accept_inspections',
  label: 'Accept',
  objectName: 'erp_inspection',
  icon: 'check-check',
  type: 'script',
  ...TICKED_ROWS,
  requiredPermissions: ['erp_inspect_goods'],
  visible: OPEN,
  confirmText: 'Accept these goods, with nothing rejected? This cannot be undone. An inspection with checks to fill in is left alone.',
  successMessage: 'The inspections are done.',
  refreshAfter: true,
  ...notBuiltYet(['erp_inspect_goods'], 'ticked lines'),
});

/** Rule 208. */
export const SplitInspection = defineAction({
  name: 'erp_split_inspection',
  label: 'Split',
  objectName: 'erp_inspection',
  icon: 'split',
  type: 'script',
  order: 3,
  locations: ['record', 'record_row'],
  requiredPermissions: ['erp_inspect_goods'],
  visible: OPEN,
  description: 'Makes a second inspection for a part of the goods, for what is needed first or for a second inspector.',
  submitText: 'Split',
  params: [{ name: 'quantity', label: 'Quantity of the New One', type: 'number', required: true, helpText: 'In the base unit. The rest stays on this one.' }],
  successMessage: '{{ record.inspection_number }} is split.',
  refreshAfter: true,
  ...notBuiltYet(['erp_inspect_goods']),
});

/** Rule 205: the way out for the wrong plan, and for a check that cannot be done today. It is the quality manager's, and so is the capability to decide. */
export const ChooseInspectionPlan = defineAction({
  name: 'erp_choose_inspection_plan',
  label: 'Choose Another Plan',
  objectName: 'erp_inspection',
  icon: 'clipboard-list',
  type: 'script',
  order: 4,
  locations: ['record'],
  requiredPermissions: ['erp_decide_on_held_goods'],
  visible: UNFINISHED,
  description: 'An inspection that was started is open again and loses its rows.',
  submitText: 'Choose',
  params: [plan, { name: 'note', label: 'Why', type: 'textarea', required: true, helpText: 'It is kept on the inspection.' }],
  successMessage: '{{ record.inspection_number }} has another plan.',
  refreshAfter: true,
  ...notBuiltYet(['erp_decide_on_held_goods']),
});

/** Rule 209. */
export const InspectGoods = defineAction({
  name: 'erp_inspect_goods',
  label: 'Inspect Goods',
  objectName: 'erp_stock_balance',
  icon: 'search-check',
  type: 'script',
  order: 2,
  locations: ['record', 'record_row'],
  requiredPermissions: ['erp_inspect_goods'],
  visible: P`record.on_hand > 0`,
  description: 'Nobody can use these goods from now on until somebody has inspected them.',
  submitText: 'Inspect',
  params: [
    { name: 'quantity', label: 'Quantity', type: 'number', required: true, helpText: 'In the base unit, and no more than is usable here.' },
    plan,
  ],
  successMessage: 'The goods wait for inspection.',
  refreshAfter: true,
  ...notBuiltYet(['erp_inspect_goods']),
});
