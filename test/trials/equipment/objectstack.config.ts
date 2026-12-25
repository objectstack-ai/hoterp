import { defineStack } from '@objectstack/spec';
import hoterp from '../../kit/hoterp';
import { refusals } from '../../../src/posting/refusals';

/**
 * In the place of Reopen: tells the person who maintains the machine, and only then refuses a job that is not done. No button does it in this order, so the trial of a
 * notice in a transaction that is rolled back needs one that does. ⛔ Nothing is built from it.
 */
const TELL_AND_FAIL = `
return ctx.api.transaction(async () => {
  const job = await ctx.api.object('erp_maintenance_job').findOne({ where: { id: ctx.recordId } });
  const machine = await ctx.api.object('erp_equipment').findOne({ where: { id: job.equipment } });
  // As the function 'tell' of src/logic/maintenance/notices.ts writes it.
  await ctx.api.object('erp_maintenance_notice').insert({
    key: 'trial|' + job.id + '|' + Date.now() + '|1', recipient: machine.responsible, title: 'This must not arrive', message: job.subject, maintenance_job: job.id, stock_movement: null,
  });
  if (job.status !== 'done') throw { code: 'JOB_NOT_CLOSED', params: { job: job.job_number } };
}, { require: true });`;

/** The app as it is, except for that button, and with its maintenance check every three seconds. `defineStack` has already put each action on its object. */
export default defineStack({
  ...hoterp,
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  // The Chinese is keyed by what the action refuses today, so that stays declared.
  actions: hoterp.actions!.map((action) => (action.name === 'erp_reopen_maintenance'
    ? { ...action, refusals: { ...action.refusals, ...refusals('JOB_NOT_CLOSED') }, body: { language: 'js' as const, capabilities: ['api.read', 'api.write', 'api.transaction'], timeoutMs: 30_000, source: TELL_AND_FAIL } }
    : action)),
  jobs: hoterp.jobs!.map((job) => (job.name === 'erp_check_maintenance' ? { ...job, schedule: { type: 'interval' as const, intervalMs: 3_000 } } : job)),
} as typeof hoterp);
