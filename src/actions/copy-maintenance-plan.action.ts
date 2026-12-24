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
 * parts come with their places, so the hooks of these lines pass them by.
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
  const head = Object.fromEntries(${JSON.stringify(HEAD)}.map((field) => [field, original[field]]));
  const places = (lines) => Math.max(-1, ...lines.map((line) => Number(line.position))) + 1;

  let copies = 0;
  const left = [];
  for (const id of chosen) {
    const machine = await takeMachine(id);
    if (!machine) throw { code: 'DOCUMENT_NOT_FOUND' };
    const fits = original.every_run == null || (machine.meter_unit === original.meter_unit && machine.meter_run != null);
    if (!fits || (await Plans.findOne({ where: { equipment: id, name: original.name }, fields: ['id'] }))) {
      left.push(machineOf(machine));
      continue;
    }
    const copy = await Plans.insert({
      ...head, equipment: id, first_due_on: original.every == null ? null : dayText(input.first_due_on), last_step: places(steps), last_part: places(parts),
    });
    const copyLines = async (lines, theirs) => {
      if (theirs.length) await ctx.api.object('erp_maintenance_plan_' + lines).insert(theirs.map(({ id: _, ...line }) => ({ ...line, maintenance_plan: copy.id })));
    };
    await copyLines('step', steps);
    await copyLines('part', parts);
    copies++;
  }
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
  refusals: refusals(...JOB_BUTTON_REFUSALS, 'FIRST_DATE_MISSING', 'PLAN_TOO_LONG', 'SERVICE_NOT_IN_STOCK', 'UNIT_NOT_OF_ITEM'),
  body: jobButtonBody(COPY),
});
