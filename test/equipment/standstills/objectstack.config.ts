import { defineStack } from '@objectstack/spec';
import hoterp from '../../../objectstack.config';
import { LOCKS } from '../../../src/maintenance/locks';
import { hoursSoFar, STANDSTILLS } from '../../../src/maintenance/standstills';
import { refusals } from '../../../src/posting/refusals';

/**
 * The app with stand-ins for what other cards write: Report a Fault, Start and Finish (card 4) and the maintenance check (card 3). They do of their rules only what
 * begins, ends or measures a standstill, in the order of the design's *Order of writes*, and ⛔ nothing is built from them. A stand-in gives way by itself to what is
 * written: the tests then press the real buttons. The file goes when both cards have landed.
 */
const press = (what: string) => ({
  body: {
    language: 'js' as const,
    capabilities: ['api.read', 'api.write', 'api.transaction'] as ('api.read' | 'api.write' | 'api.transaction')[],
    timeoutMs: 30_000,
    source: `${LOCKS}${STANDSTILLS}
const Jobs = ctx.api.object('erp_maintenance_job');
return ctx.api.transaction(async () => {${what}}, { require: true });`,
  },
});
const STAND_INS: Record<string, ReturnType<typeof press>> = {
  erp_report_maintenance_fault: press(`
  const machine = await takeMachine(ctx.recordId);
  if (!machine.active) throw { code: 'NOT_ALLOWED' };
  const { id: standstill, begun } = input.stands_still ? await beginStandstill(machine, { since: input.since, cause: 'breakdown' }) : { begun: false };
  const job = await Jobs.insert({ equipment: machine.id, subject: input.what, assigned_to: machine.responsible });
  if (begun) await ctx.api.object('erp_equipment_standstill').update({ id: standstill, maintenance_job: job.id });
  return { id: job.id, job_number: job.job_number };
`),
  erp_start_maintenance: press(`
  const machine = await takeMachine(ctx.record.equipment);
  const job = await takeJob(ctx.recordId);
  const { id: standstill, begun } = input.stands_still ? await beginStandstill(machine, { cause: 'maintenance' }) : { begun: false };
  await Jobs.update({ id: job.id, status: 'in_progress' });
  if (begun) await ctx.api.object('erp_equipment_standstill').update({ id: standstill, maintenance_job: job.id });
`),
  erp_finish_maintenance: press(`
  const machine = await takeMachine(ctx.record.equipment);
  const job = await takeJob(ctx.recordId);
  if (!['open', 'in_progress'].includes(job.status)) throw { code: 'NOT_ALLOWED' };
  await Jobs.update({ id: job.id, status: 'done', done_on: String(job.today).slice(0, 10), work_done: input.work_done });
  if (input.runs_again) await endStandstill(machine, input.runs_since);
`),
};
const isWritten = (source = '') => !/NOT_BUILT_YET|This is not built yet/.test(source);

/** `defineStack` has already put each action on its object, and refuses to find it in both places. */
export default defineStack({
  ...hoterp,
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  actions: hoterp.actions!.map((action) =>
    STAND_INS[action.name] && !isWritten((action.body as { source: string }).source) ? { ...action, ...STAND_INS[action.name], refusals: { ...action.refusals, ...refusals('DOCUMENT_BUSY') } } : action),
  jobs: hoterp.jobs!.map((job) => {
    if (job.name !== 'erp_check_maintenance') return job;
    const body = isWritten((job.body as { source: string }).source) ? job.body : { language: 'js' as const, capabilities: ['api.read', 'api.write'], source: hoursSoFar };
    return { ...job, enabled: true, schedule: { type: 'interval' as const, intervalMs: 2_000 }, body };
  }),
} as typeof hoterp);
