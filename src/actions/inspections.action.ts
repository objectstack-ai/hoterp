import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';
import { ASKED } from '../quality/asked.js';
import { INSPECTING, MAKE_INSPECTIONS } from '../quality/inspecting.js';
import { FINISH_INSPECTION, FINISHING_REFUSALS, INSPECT_GOODS, inspectionButtonBody, PRESSED_REFUSALS, STARTING, UNFINISHED_REFUSALS } from '../quality/inspections.js';
import { TICKED, TICKED_ROWS } from './ticked.js';

/** Which plan is asked for: the field offers only an active one (rule 201), and the body checks it again. */
const plan = { field: 'plan', objectOverride: 'erp_inspection', required: true };
/** What is wrong with goods, as a hold says it. */
const heldAs = (field: 'reason' | 'what_is_wrong' | 'pictures') => ({ field, objectOverride: 'erp_hold' });

const OPEN = P`record.status == 'open'`;
const IN_PROGRESS = P`record.status == 'in_progress'`;
const UNFINISHED = P`record.status in ['open', 'in_progress']`;

const START = `
pressedBy('erp_inspect_goods');
return ctx.api.transaction(async () => {
  const inspection = await takeUnfinished(ctx.record);
  await refuseStarted(inspection);
  await start(inspection);
}, { require: true });
`;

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
  refusals: refusals(...UNFINISHED_REFUSALS),
  body: inspectionButtonBody(START, STARTING),
});

/**
 * Opens the form of the inspection on a page of its own, with its checks one below the other. It is what Edit does, but on a phone Edit is in a menu and this is what an
 * inspector does all day. No other button is within reach there while something is not saved.
 */
export const FillInInspection = defineAction({
  name: 'erp_fill_in_inspection',
  label: 'Fill In',
  objectName: 'erp_inspection',
  icon: 'pencil-line',
  type: 'url',
  target: '/apps/erp_app/erp_inspection/record/${ctx.recordId}/edit',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_inspect_goods'],
  visible: IN_PROGRESS,
  description: 'What was measured and seen, check by check.',
});

const FINISH = `
pressedBy('erp_inspect_goods');
return finish(ctx.record, input);
`;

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
  description: 'What is not rejected can be used from now on, and pieces go on to the next operation. This cannot be undone.',
  submitText: 'Finish',
  params: [
    { name: 'rejected', label: 'Rejected', type: 'number', defaultValue: 0, helpText: 'How much is not OK, in the base unit. It is held until a quality manager has decided about it.' },
    { ...heldAs('reason'), required: false, helpText: 'Only when something is rejected.' },
    heldAs('what_is_wrong'),
    { ...heldAs('pictures'), helpText: 'Of what is rejected, if they help. Those of checks that are not OK come along by themselves.' },
  ],
  successMessage: '{{ record.inspection_number }} is done.',
  outcomeMessages: { held: '{{ record.inspection_number }} is done. What was rejected is held: {{ result.hold }}.' },
  refreshAfter: true,
  refusals: refusals(...FINISHING_REFUSALS),
  body: postingBody(FINISH_INSPECTION + FINISH),
});

/**
 * One after the other, the oldest first, and each in a transaction of its own: what is done stays done when another one is refused. What cannot be accepted is sorted out
 * first, so that a second press goes on where the first one ended. An action has 30 seconds, so after 20 it leaves the rest for the next press as well.
 */
const ACCEPT = `${TICKED}
if (!ctx.user || !ticked.length) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!callerMay('erp_inspect_goods')) throw { code: 'NOT_ALLOWED' };
const began = Date.now();
const alone = { has_checks: [], started: [], closed: [] };
const withChecks = new Map();
const whyNot = async ({ status, plan }) => {
  if (status !== 'open') return status === 'in_progress' ? 'started' : 'closed';
  if (!withChecks.has(plan)) withChecks.set(plan, Boolean(await PlanChecks.findOne({ where: { inspection_plan: plan }, fields: ['id'] })));
  return withChecks.get(plan) ? 'has_checks' : undefined;
};
const wanted = [];
for (const inspection of [...(await byId('erp_inspection', ticked)).values()].sort((a, b) => (a.inspection_number < b.inspection_number ? -1 : 1))) {
  const why = await whyNot(inspection);
  if (why) alone[why].push(inspection.inspection_number);
  else wanted.push(inspection);
}
let accepted = 0;
let next = 0;
let refused;
const busy = [];
for (; next < wanted.length && next < 100 && Date.now() - began < 20000; next++) {
  const { inspection_number } = wanted[next];
  try {
    // Somebody may have started or finished it since, or chosen another plan. So it is looked at again when it is taken.
    withChecks.clear();
    const why = await finish(wanted[next], {}, whyNot);
    if (alone[why]) alone[why].push(inspection_number);
    else accepted++;
  } catch (refusal) {
    if (!refusal || !refusal.code) throw refusal;
    if (refusal.code === 'INSPECTION_CLOSED') alone.closed.push(inspection_number);
    else {
      refused ??= refusal;
      busy.push(inspection_number);
    }
  }
}
const some = (numbers) => [...numbers.slice(0, 20), ...(numbers.length > 20 ? ['…'] : [])].join(', ');
if (!accepted) {
  if (refused) throw refused;
  refuseAll('NOTHING_ACCEPTED', Object.entries(alone).filter(([, numbers]) => numbers.length).map(([reason, numbers]) => ({ reason, params: { inspections: some(numbers) } })));
}
const left_alone = [...alone.has_checks, ...alone.started, ...alone.closed, ...busy].sort();
const left = wanted.length - next;
return {
  accepted, left, left_alone: some(left_alone),
  ...(left_alone.length || left ? { outcome: !left ? 'left_alone' : left_alone.length ? 'left_alone_and_more' : 'more' } : {}),
};
`;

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
  confirmText: 'Accept these inspections, with nothing rejected? This cannot be undone. An inspection with checks to fill in is left alone.',
  successMessage: 'Accepted: {{ result.accepted }}. What was accepted can be used now.',
  outcomeMessages: {
    left_alone: 'Accepted: {{ result.accepted }}. Left alone: {{ result.left_alone }}. They have checks to fill in, somebody else was faster, or something is in the way. Finish on one of them says what.',
    more: 'Accepted: {{ result.accepted }}. Press Accept again for the others, {{ result.left }} are left.',
    left_alone_and_more:
      'Accepted: {{ result.accepted }}. Press Accept again for the others, {{ result.left }} are left. Left alone: {{ result.left_alone }}. They have checks to fill in, somebody else was faster, or something is in the way. Finish on one of them says what.',
  },
  refreshAfter: true,
  refusals: refusals(...FINISHING_REFUSALS, 'NOTHING_ACCEPTED'),
  body: postingBody(FINISH_INSPECTION + ACCEPT),
});

const SPLIT = `
pressedBy('erp_inspect_goods');
return ctx.api.transaction(async () => {
  const inspection = await takeUnfinished(ctx.record);
  await refuseStarted(inspection, 'split');
  const { id, inspection_number, item, quantity, kind, plan, hold, note } = inspection;
  const { code, decimals } = (await byId('erp_item', [item], ['code', 'decimals'])).get(item);
  const part = quantityAsked(input.quantity, { code, decimals });
  const rest = whole(quantity) - part;
  if (rest <= 0)
    throw { code: 'QUANTITY_NOT_POSSIBLE', reason: 'split', params: { item: code, most: inDecimals(whole(quantity), Number(decimals)), document: inspection_number } };
  await Inspections.update({ id, quantity: fromWhole(rest) });
  // The same goods wait, now for two inspections, so the balance stays as it is.
  const [other] = await makeInspections([{ goods: inspection, quantity: fromWhole(part), kind, plan, hold, note }]);
  return { id: other, inspection: (await Inspections.findOne({ where: { id: other }, fields: ['id', 'inspection_number'] })).inspection_number };
}, { require: true });
`;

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
  successMessage: '{{ record.inspection_number }} is split. The new one is {{ result.inspection }}.',
  refreshAfter: true,
  refusals: refusals(...UNFINISHED_REFUSALS, 'QUANTITY_NOT_POSSIBLE'),
  body: inspectionButtonBody(SPLIT, MAKE_INSPECTIONS, ASKED),
});

/** The same plan may be chosen again: the inspection starts anew then, with the checks as the plan has them now. */
const CHOOSE_PLAN = `
pressedBy('erp_decide_on_held_goods');
return ctx.api.transaction(async () => {
  const { id, plan: before, note } = await takeUnfinished(ctx.record);
  const plan = await activePlan(input.plan);
  const { name } = await Plans.findOne({ where: { id: before }, fields: ['id', 'name'] });
  await Rows.delete({ multi: true, where: { inspection: id } });
  const why = dayOf(new Date()) + ', ' + name + ' → ' + plan.name + ': ' + input.note.trim();
  await Inspections.update({ id, status: 'open', plan: plan.id, inspector: null, started_at: null, look_at_quantity: null, note: [note, why].filter(Boolean).join('\\n') });
}, { require: true });
`;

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
  refusals: refusals(...UNFINISHED_REFUSALS, 'INSPECTION_PLAN_INACTIVE'),
  body: inspectionButtonBody(CHOOSE_PLAN, INSPECTING),
});

const INSPECT = `
pressedBy('erp_inspect_goods');
const { item, warehouse, batch, unit } = ctx.record;
return ctx.api.transaction(async () => {
  const { code, decimals } = (await byId('erp_item', [item], ['code', 'decimals'])).get(item);
  const quantity = fromWhole(quantityAsked(input.quantity, { code, decimals }));
  const plan = await activePlan(input.plan);
  const today = dayOf(new Date());
  let made;
  // More than is usable here is refused by the balance. What is reserved refuses nothing (rule 212), and no closed day does: nothing comes in or goes out.
  await postRows({
    today, date: null, rows: [{ item, warehouse, batch, unit, date: today, quantity: 0, waiting: quantity, source: {} }],
    check: async () => { [made] = await makeInspections([{ goods: { item, warehouse, batch, unit }, quantity, kind: 'in_stock', plan: plan.id }]); },
  });
  const { inspection_number } = await Inspections.findOne({ where: { id: made }, fields: ['id', 'inspection_number'] });
  const beyond = await reservedBeyond({ item, warehouse }, decimals, today);
  return { id: made, inspection: inspection_number, ...(beyond ? { outcome: 'reserved_beyond', beyond } : {}) };
}, { require: true });
`;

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
  description: 'Nobody can use these goods from now on until somebody has inspected them.',
  submitText: 'Inspect',
  params: [
    { name: 'quantity', label: 'Quantity', type: 'number', required: true, helpText: 'In the base unit, and no more than is usable here.' },
    plan,
  ],
  successMessage: 'The goods wait for inspection: {{ result.inspection }}.',
  outcomeMessages: {
    reserved_beyond:
      'The goods wait for inspection: {{ result.inspection }}. Now {{ result.beyond }} more are reserved here than can be used. The item is listed under Reserved Beyond Stock.',
  },
  refreshAfter: true,
  refusals: refusals(...PRESSED_REFUSALS, 'INSPECTION_PLAN_INACTIVE', 'QUANTITY_NOT_POSSIBLE', ...POSTING_REFUSALS),
  body: postingBody(INSPECT_GOODS + INSPECT),
});
