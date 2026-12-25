import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { rowsOf } from '../context.js';
import { dayText } from '../days.js';
import { takeMachine } from '../locks.js';
import { pressedBy } from './job-buttons.js';
import { machineOf } from './machines.js';

/** What a copy takes over of the plan itself. *First due at* is not copied: the hook of the plan takes the run of the other machine and once the interval (rule 155). */
const HEAD = [
  'name', 'instructions', 'every', 'every_unit', 'counted_from', 'days_before', 'every_run', 'run_before', 'technician', 'certificate_required', 'active',
] as const satisfies (keyof AppRecord<'erp_maintenance_plan'>)[];

type Input = { machines: string[]; first_due_on?: string | null };
/**
 * *Copy to Other Equipment* of docs/stages/06-equipment/design.md, under Screens. A machine is left out when it already has a plan of this name, and for a plan by run also
 * when its meter counts in another unit or has never been read. The answer names them.
 *
 * It takes the machines one after the other in the order of their ids, so that two people who copy at once do not wait for each other in a circle. The steps and
 * parts come with their places and as `copied`, so they pass the hooks of these lines by (src/maintenance/written-by-hand.ts).
 */
export const copyPlan = async (input: Input, ctx: ActionContext<'erp_maintenance_plan', Input>) => {
  pressedBy(ctx, 'erp_manage_maintenance');
  const chosen = [...new Set(([] as string[]).concat(input.machines ?? []))].sort();
  return ctx.api.transaction(async () => {
    const Plans = ctx.api.object('erp_maintenance_plan');
    const original = await Plans.findOne({ where: { id: ctx.recordId } });
    if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
    if (original.every != null && !input.first_due_on) throw { code: 'FIRST_DATE_MISSING', params: { plan: original.name } };
    const linesOf = (lines: 'step' | 'part', ...fields: string[]) =>
      rowsOf(ctx, `erp_maintenance_plan_${lines}`).find({ where: { maintenance_plan: original.id }, fields: ['id', 'position', ...fields], limit: 1000 });
    const steps = await linesOf('step', 'what');
    const parts = await linesOf('part', 'item', 'quantity', 'unit');
    // On PostgreSQL a machine takes about 80 milliseconds and a line 1.6, so this is about 13 of the 30 seconds that a button has.
    const lines = steps.length + parts.length;
    const most = Math.floor(8_000 / (50 + lines));
    if (chosen.length > most) throw { code: 'TOO_MANY_MACHINES', params: { plan: original.name, lines: String(lines), most: String(most) } };
    const head = Object.fromEntries(HEAD.map((field) => [field, original[field]])) as Pick<typeof original, (typeof HEAD)[number]>;
    const places = (lines: { position: unknown }[]) => Math.max(-1, ...lines.map((line) => Number(line.position))) + 1;

    const made: string[] = [];
    const left: string[] = [];
    for (const id of chosen) {
      const machine = await takeMachine(ctx, id);
      if (!machine || machine.organization_id !== original.organization_id) throw { code: 'DOCUMENT_NOT_FOUND' };
      const fits = original.every_run == null || (machine.meter_unit === original.meter_unit && machine.meter_run != null);
      if (!fits || (await Plans.findOne({ where: { equipment: id, name: original.name }, fields: ['id'] }))) {
        left.push(machineOf(machine));
        continue;
      }
      const copy = await Plans.insert({
        ...head, equipment: id, first_due_on: original.every == null ? null : dayText(input.first_due_on), last_step: places(steps), last_part: places(parts),
      });
      made.push(copy.id);
    }
    // All lines together: one statement for hundreds of them is several times as fast as one for each plan.
    const copyLines = async (lines: 'step' | 'part', theirs: Record<string, unknown>[]) => {
      const all = made.flatMap((maintenance_plan) => theirs.map(({ id: _, ...line }) => ({ ...line, copied: true, maintenance_plan })));
      for (let i = 0; i < all.length; i += 500) await rowsOf(ctx, `erp_maintenance_plan_${lines}`).insert(all.slice(i, i + 500));
    };
    await copyLines('step', steps);
    await copyLines('part', parts);
    const copies = made.length;
    const left_out = left.sort().join(', ');
    return { copies, left_out, ...(left.length ? { outcome: copies ? 'some' : 'none' } : {}) };
  }, { require: true });
};
