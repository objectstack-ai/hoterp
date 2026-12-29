import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { callerMay } from '../context.js';
import { dayOf } from '../days.js';
import { pressedBy, tickedOf, type Ticked } from '../pressed.js';
import { fromWhole, inDecimals, whole } from '../quantities.js';
import { byId } from '../records.js';
import { refuseAll } from '../refusals.js';
import { NOT_IN_LEDGER, postRows } from '../stock/posting.js';
import { quantityAsked } from './asked.js';
import { finish } from './finishing.js';
import { activePlan, makeInspections } from './inspecting.js';
import { refuseStarted, reservedBeyond, start, takeUnfinished, type Rejected } from './inspections.js';

/** The buttons of src/actions/inspections.action.ts. */
type Inspection = AppRecord<'erp_inspection'>;

/** Rule 205. */
export const startInspection = async (_input: unknown, ctx: ActionContext<'erp_inspection'>) => {
  pressedBy(ctx, 'erp_inspect_goods');
  return ctx.api.transaction(async () => {
    const inspection = await takeUnfinished(ctx, ctx.record);
    await refuseStarted(ctx, inspection);
    await start(ctx, inspection);
  }, { require: true });
};

/** Rule 207. */
export const finishInspection = async (input: Rejected, ctx: ActionContext<'erp_inspection', Rejected>) => {
  pressedBy(ctx, 'erp_inspect_goods');
  return finish(ctx, ctx.record, input);
};

/**
 * One after the other, the oldest first, and each in a transaction of its own: what is done stays done when another one is refused. What cannot be accepted is sorted out
 * first, so that a second press goes on where the first one ended. An action has 30 seconds, so after 20 it leaves the rest for the next press as well.
 */
export const acceptInspections = async (input: Ticked, ctx: ActionContext<'erp_inspection', Ticked>) => {
  const ticked = tickedOf(input, ctx);
  if (!ctx.user || !ticked.length) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!callerMay(ctx, 'erp_inspect_goods')) throw { code: 'NOT_ALLOWED' };
  const began = Date.now();
  const alone: Record<'has_checks' | 'started' | 'closed', string[]> = { has_checks: [], started: [], closed: [] };
  const withChecks = new Map<string, boolean>();
  const whyNot = async ({ status, plan }: Inspection) => {
    if (status !== 'open') return status === 'in_progress' ? 'started' : 'closed';
    if (!withChecks.has(plan)) withChecks.set(plan, Boolean(await ctx.api.object('erp_inspection_plan_check').findOne({ where: { inspection_plan: plan }, fields: ['id'] })));
    return withChecks.get(plan) ? 'has_checks' : undefined;
  };
  const wanted: Inspection[] = [];
  for (const inspection of [...(await byId(ctx, 'erp_inspection', ticked)).values()].sort((a, b) => (a.inspection_number! < b.inspection_number! ? -1 : 1))) {
    const why = await whyNot(inspection);
    if (why) alone[why].push(inspection.inspection_number!);
    else wanted.push(inspection);
  }
  let accepted = 0;
  let next = 0;
  let refused: unknown;
  const busy: string[] = [];
  for (; next < wanted.length && next < 100 && Date.now() - began < 20000; next++) {
    const { inspection_number } = wanted[next];
    try {
      // Somebody may have started or finished it since, or chosen another plan. So it is looked at again when it is taken.
      withChecks.clear();
      const why = await finish(ctx, wanted[next], {}, whyNot);
      if (typeof why === 'string') alone[why].push(inspection_number!);
      else accepted++;
    } catch (refusal) {
      const code = (refusal as { code?: string } | null)?.code;
      if (!code) throw refusal;
      if (code === 'INSPECTION_CLOSED') alone.closed.push(inspection_number!);
      else {
        refused ??= refusal;
        busy.push(inspection_number!);
      }
    }
  }
  const some = (numbers: string[]) => [...numbers.slice(0, 20), ...(numbers.length > 20 ? ['…'] : [])].join(', ');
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
};

/** Rule 208. */
export const splitInspection = async (input: { quantity: number }, ctx: ActionContext<'erp_inspection', { quantity: number }>) => {
  pressedBy(ctx, 'erp_inspect_goods');
  return ctx.api.transaction(async () => {
    const Inspections = ctx.api.object('erp_inspection');
    const inspection = await takeUnfinished(ctx, ctx.record);
    await refuseStarted(ctx, inspection, 'split');
    const { id, inspection_number, item, quantity, kind, plan, hold, note } = inspection;
    const { code, decimals } = (await byId(ctx, 'erp_item', [item], ['code', 'decimals'])).get(item)!;
    const part = quantityAsked(input.quantity, { code, decimals });
    const rest = whole(quantity) - part;
    if (rest <= 0)
      throw { code: 'QUANTITY_NOT_POSSIBLE', reason: 'split', params: { item: code, most: inDecimals(whole(quantity), Number(decimals)), document: inspection_number } };
    await Inspections.update({ id, quantity: fromWhole(rest) });
    // The same goods wait, now for two inspections, so the balance stays as it is.
    const [other] = await makeInspections(ctx, [{ goods: inspection, quantity: fromWhole(part), kind, plan, hold, note }]);
    return { id: other, inspection: (await Inspections.findOne({ where: { id: other }, fields: ['id', 'inspection_number'] }))!.inspection_number };
  }, { require: true });
};

type Chosen = { plan: string; note: string };
/** Rule 205. The same plan may be chosen again: the inspection starts anew then, with the checks as the plan has them now. */
export const chooseInspectionPlan = async (input: Chosen, ctx: ActionContext<'erp_inspection', Chosen>) => {
  pressedBy(ctx, 'erp_decide_on_held_goods');
  return ctx.api.transaction(async () => {
    const { id, plan: before, note } = await takeUnfinished(ctx, ctx.record);
    const plan = await activePlan(ctx, input.plan);
    const { name } = (await ctx.api.object('erp_inspection_plan').findOne({ where: { id: before }, fields: ['id', 'name'] }))!;
    await ctx.api.object('erp_inspection_check').delete({ multi: true, where: { inspection: id } });
    const why = dayOf(ctx, new Date()) + ', ' + name + ' → ' + plan.name + ': ' + input.note.trim();
    await ctx.api.object('erp_inspection').update({
      id, status: 'open', plan: plan.id, inspector: null, started_at: null, look_at_quantity: null, note: [note, why].filter(Boolean).join('\n'),
    });
  }, { require: true });
};

type ToInspect = { quantity: number; plan: string };
/** Rule 209, on a row of what is on hand. */
export const inspectGoods = async (input: ToInspect, ctx: ActionContext<'erp_stock_balance', ToInspect>) => {
  pressedBy(ctx, 'erp_inspect_goods');
  const { item, warehouse, batch, shelf, unit } = ctx.record;
  return ctx.api.transaction(async () => {
    const { code, decimals } = (await byId(ctx, 'erp_item', [item], ['code', 'decimals'])).get(item)!;
    const quantity = fromWhole(quantityAsked(input.quantity, { code, decimals }));
    const plan = await activePlan(ctx, input.plan);
    const today = dayOf(ctx, new Date());
    let made = '';
    // More than is usable here is refused by the balance. What is reserved refuses nothing (rule 212), and no closed day does: nothing comes in or goes out.
    await postRows(ctx, {
      today, date: null, rows: [{ item, warehouse, batch, shelf, unit, date: today, quantity: 0, waiting: quantity, ...NOT_IN_LEDGER }],
      check: async () => { [made] = await makeInspections(ctx, [{ goods: { item, warehouse, batch, shelf, unit }, quantity, kind: 'in_stock', plan: plan.id }]); },
    });
    const { inspection_number } = (await ctx.api.object('erp_inspection').findOne({ where: { id: made }, fields: ['id', 'inspection_number'] }))!;
    const beyond = await reservedBeyond(ctx, { item, warehouse }, Number(decimals), today);
    return { id: made, inspection: inspection_number, ...(beyond ? { outcome: 'reserved_beyond', beyond } : {}) };
  }, { require: true });
};
