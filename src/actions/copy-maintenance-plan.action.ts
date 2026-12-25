import { defineAction } from '@objectstack/spec/ui';
import { JOB_BUTTON_REFUSALS, jobButtonBody } from '../maintenance/job-buttons.js';
import { refusals } from '../posting/refusals.js';

/** What a copy takes over of the plan itself. *First due at* is not copied: the hook of the plan takes the run of the other machine and once the interval (rule 155). */
const HEAD = ['name', 'instructions', 'every', 'every_unit', 'counted_from', 'days_before', 'every_run', 'run_before', 'technician', 'certificate_required', 'active'];

/**
 * *Copy to Other Equipment* of docs/stages/06-equipment/design.md, under Screens. A machine is left out when it already has a plan of this name, and for a plan by run also
 * when its meter counts in another unit or has never been read. The answer names them.
 *
 * It takes the machines one after the other in the order of their ids, so that two people who copy at once do not wait for each other in a circle. The steps and
 * parts come with their places and as `copied`, so they pass the hooks of these lines by (src/maintenance/guards.ts).
 */
const COPY = `
pressedBy('erp_manage_maintenance');
const chosen = [...new Set([].concat(input.machines ?? []))].sort();
return ctx.api.transaction(async () => {
  const Plans = ctx.api.object('erp_maintenance_plan');
  const original = await Plans.findOne({ where: { id: ctx.recordId } });
  if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (original.every != null && !input.first_due_on) throw { code: 'FIRST_DATE_MISSING', params: { plan: original.name } };
  const linesOf = (lines, ...fields) => ctx.api.object('erp_maintenance_plan_' + lines).find({ where: { maintenance_plan: original.id }, fields: ['id', 'position', ...fields], limit: 1000 });
  const steps = await linesOf('step', 'what');
  const parts = await linesOf('part', 'item', 'quantity', 'unit');
  // On PostgreSQL a machine takes about 80 milliseconds and a line 1.6, so this is about 13 of the 30 seconds that a button has.
  const lines = steps.length + parts.length;
  const most = Math.floor(8_000 / (50 + lines));
  if (chosen.length > most) throw { code: 'TOO_MANY_MACHINES', params: { plan: original.name, lines: String(lines), most: String(most) } };
  const head = Object.fromEntries(${JSON.stringify(HEAD)}.map((field) => [field, original[field]]));
  const places = (lines) => Math.max(-1, ...lines.map((line) => Number(line.position))) + 1;

  const made = [];
  const left = [];
  for (const id of chosen) {
    const machine = await takeMachine(id);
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
  const copyLines = async (lines, theirs) => {
    const all = made.flatMap((maintenance_plan) => theirs.map(({ id: _, ...line }) => ({ ...line, copied: true, maintenance_plan })));
    for (let i = 0; i < all.length; i += 500) await ctx.api.object('erp_maintenance_plan_' + lines).insert(all.slice(i, i + 500));
  };
  await copyLines('step', steps);
  await copyLines('part', parts);
  const copies = made.length;
  const left_out = left.sort().join(', ');
  return { copies, left_out, ...(left.length ? { outcome: copies ? 'some' : 'none' } : {}) };
}, { require: true });
`;

export const CopyMaintenancePlan = defineAction({
  name: 'erp_copy_maintenance_plan',
  label: 'Copy to Other Equipment',
  objectName: 'erp_maintenance_plan',
  icon: 'copy',
  type: 'script',
  order: 2,
  locations: ['record'],
  requiredPermissions: ['erp_manage_maintenance'],
  description: 'Makes the same plan, with its steps and parts, for other machines.',
  submitText: 'Copy',
  params: [
    {
      name: 'machines', label: 'Machines', type: 'lookup', reference: 'erp_equipment', multiple: true, required: true,
      helpText: 'A plan by run goes only to machines whose meter counts in the same unit and has been read.',
    },
    { name: 'first_due_on', label: 'First Due On', type: 'date', helpText: 'For a plan by time. A plan by run counts from what each machine has run now.' },
  ],
  successMessage: 'New plans: {{ result.copies }}.',
  outcomeMessages: {
    some: 'New plans: {{ result.copies }}. Left out, because they have a plan of this name already, or a meter that does not fit or was never read: {{ result.left_out }}.',
    none: 'Nothing was copied. These have a plan of this name already, or a meter that does not fit or was never read: {{ result.left_out }}.',
  },
  refusals: refusals(...JOB_BUTTON_REFUSALS, 'FIRST_DATE_MISSING', 'TOO_MANY_MACHINES'),
  body: jobButtonBody(COPY),
});
