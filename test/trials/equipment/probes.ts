import { LOCKS } from '../../../src/maintenance/locks';
import { tellAssigned } from '../../../src/maintenance/notices';
import { hoursSoFar } from '../../../src/maintenance/standstills';
import { refusals } from '../../../src/posting/refusals';

/**
 * The writes of rules that are not written yet, to measure what they cost and to race them. They check only what a trial is about:
 * ⛔ no rule is built from them, and no example is tested with them. Once cards 5 and 7 have landed, the trials press the real buttons
 * and this file goes.
 */

/** A row that the flow sends. The same thing for the same person has one key. */
const TELL = `
const tell = async (recipients, about, title, maintenance_job) => {
  for (const recipient of new Set(recipients.filter(Boolean)))
    await ctx.api.object('erp_maintenance_notice').insert({ key: about + '|' + recipient, recipient, title, message: title, maintenance_job });
};`;

/** In the place of the texts that let everything pass. */
export const TEXTS: [is: string, probe: string][] = [
  [tellAssigned, `${TELL}
await tell([ctx.result.assigned_to], ctx.result.id + '|assigned', ctx.result.job_number + ' is yours', ctx.result.id);`],
  // Rule 171: the hours of what still stands still.
  [hoursSoFar, `
for (const { id, started_at } of await ctx.api.object('erp_equipment_standstill').find({ where: { ended_at: null }, fields: ['id', 'started_at'], limit: 1000 }))
  await ctx.api.object('erp_equipment_standstill').update({ hours: Math.round(Math.floor((Date.now() - Date.parse(started_at)) / 60000) / 0.6) / 100 }, { multi: true, where: { id, ended_at: null } });`],
];

const press = (source: string) => ({ language: 'js' as const, capabilities: ['api.read', 'api.write', 'api.transaction'] as any, timeoutMs: 30_000, source });

/** Rule 169, *Stands Still* on the machine. */
const STANDS_STILL = `${LOCKS}
if (!ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
return ctx.api.transaction(async () => {
  const machine = await takeMachine(ctx.recordId);
  if (!machine) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (machine.standing_still_since) throw { code: 'STANDS_STILL_ALREADY', params: { machine: machineOf(machine), from: '-' } };
  const now = new Date(Math.floor(Date.now() / 60000) * 60000).toISOString();
  await ctx.api.object('erp_equipment_standstill').insert({ equipment: machine.id, started_at: now, cause: input.cause });
  await ctx.api.object('erp_equipment').update({ id: machine.id, standing_still_since: now });
  await ctx.api.object('erp_maintenance_job').update({ machine_stands_still: true }, { multi: true, where: { equipment: machine.id, status: { $in: ['open', 'in_progress'] } } });
}, { require: true });`;

/** Tells somebody, and only then refuses a job that is not done. */
const TELL_AND_FAIL = `${TELL}
return ctx.api.transaction(async () => {
  const job = await ctx.api.object('erp_maintenance_job').findOne({ where: { id: ctx.recordId } });
  await tell([ctx.user.id], 'rolled back ' + Date.now(), 'This must not arrive', job.id);
  if (job.status !== 'done') throw { code: 'JOB_NOT_CLOSED', params: { job: job.job_number } };
}, { require: true });`;

/** The buttons, as they are, with these bodies. */
export const BODIES: Record<string, { body: object; refusals: object }> = {
  erp_maintenance_stands_still: { body: press(STANDS_STILL), refusals: refusals('DOCUMENT_NOT_FOUND', 'STANDS_STILL_ALREADY', 'DOCUMENT_BUSY') },
  erp_reopen_maintenance: { body: press(TELL_AND_FAIL), refusals: refusals('JOB_NOT_CLOSED') },
};
