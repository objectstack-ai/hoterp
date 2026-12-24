import { FinishMaintenance } from '../../../src/actions/finish-maintenance.action';
import { ReportMaintenanceFault } from '../../../src/actions/report-maintenance-fault.action';
import { DUE } from '../../../src/maintenance/due';
import { LOCKS } from '../../../src/maintenance/locks';
import { tellAssigned } from '../../../src/maintenance/notices';
import { hoursSoFar } from '../../../src/maintenance/standstills';
import { refusals } from '../../../src/posting/refusals';

/**
 * The writes of rules that are not written yet, to measure what they cost and to race them. They check only what a trial is about:
 * ⛔ no rule is built from them, and no example is tested with them. Once cards 4, 5 and 7 have landed, the trials press the real buttons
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

/** Rule 164: everything that is missing is named at once. The file of the certificate has to be there, and whoever attached it has to have uploaded it. */
const FINISH = `${LOCKS}${DUE}${TELL}
if (!ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
return ctx.api.transaction(async () => {
  const machine = await takeMachine(ctx.record.equipment);
  const job = await takeJob(ctx.recordId);
  if (!['open', 'in_progress'].includes(job.status)) throw { code: 'JOB_ALREADY_DONE', params: { job: job.job_number } };
  const plan = job.plan && (await takePlan(job.plan));
  const steps = await ctx.api.object('erp_maintenance_job_step').find({ where: { maintenance_job: job.id }, limit: 200 });
  const open = steps.filter(({ result }) => !result);
  const missing = open.length ? [{ reason: 'result', params: { steps: open.map(({ what }) => what).join(', ') } }] : [];
  const file = job.certificate && (await ctx.api.object('sys_file').findOne({ where: { id: typeof job.certificate === 'object' ? job.certificate.id : job.certificate } }));
  if (plan && plan.certificate_required && !file) missing.push({ reason: 'certificate', params: {} });
  if (missing.length) throw { code: 'JOB_INCOMPLETE', params: { job: job.job_number, steps: '' }, reasons: missing };
  const done_on = input.done_on || String(job.today).slice(0, 10);
  await ctx.api.object('erp_maintenance_job').update({ id: job.id, status: 'done', done_on, work_done: input.work_done ?? null, hours_worked: input.hours_worked ?? null });
  if (plan) await ctx.api.object('erp_maintenance_plan').update({ id: plan.id, ...(await whenNext(plan)) });
  const bad = steps.filter(({ result, repair }) => result === 'not_ok' && !repair);
  if (bad.length) {
    const repair = await ctx.api.object('erp_maintenance_job').insert({ equipment: machine.id, subject: bad[0].what, found_by: job.id, assigned_to: job.assigned_to, reported_by: ctx.user.id });
    await ctx.api.object('erp_maintenance_job_step').insert(bad.map(({ what, note }, i) => ({ maintenance_job: repair.id, position: i, what, note, copied: true })));
    for (const { id } of bad) await ctx.api.object('erp_maintenance_job_step').update({ id, repair: repair.id });
  }
  await tell([job.reported_by], job.id + '|done', job.job_number + ' is done', job.id);
  return { certificate: file ? { name: file.name, owner: file.owner_id === ctx.user.id } : null };
}, { require: true });`;

/** Rules 162 and 169. The machine is taken by the write that begins the standstill. */
const REPORT = `${LOCKS}
if (!ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
if (input.picture) {
  const file = await ctx.api.object('sys_file').findOne({ where: { id: input.picture } });
  if (!file || file.owner_id !== ctx.user.id) throw { code: 'PICTURE_NOT_FOUND' };
}
return ctx.api.transaction(async () => {
  const machine = await takeMachine(ctx.recordId);
  if (!machine) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!machine.active) throw { code: 'MACHINE_INACTIVE', params: { machine: machineOf(machine) } };
  const Jobs = ctx.api.object('erp_maintenance_job');
  const others = await Jobs.find({ where: { equipment: machine.id, kind: 'repair', status: { $in: ['open', 'in_progress'] } }, fields: ['job_number'], limit: 20 });
  const now = new Date(Math.floor(Date.now() / 60000) * 60000).toISOString();
  const begun = input.stands_still && !machine.standing_still_since;
  if (begun) {
    await ctx.api.object('erp_equipment_standstill').insert({ equipment: machine.id, started_at: input.since || now, cause: 'breakdown' });
    await ctx.api.object('erp_equipment').update({ id: machine.id, standing_still_since: input.since || now });
    await Jobs.update({ machine_stands_still: true }, { multi: true, where: { equipment: machine.id, status: { $in: ['open', 'in_progress'] } } });
  }
  const job = await Jobs.insert({
    equipment: machine.id, subject: input.what, picture: input.picture, assigned_to: machine.responsible, reported_by: ctx.user.id, reported_at: new Date().toISOString(),
    machine_stands_still: Boolean(begun || machine.standing_still_since),
  });
  return { job_number: job.job_number, id: job.id, others: others.map((other) => other.job_number).join(', '), outcome: others.length ? 'others' : undefined };
}, { require: true });`;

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
  [FinishMaintenance.name]: { body: press(FINISH), refusals: refusals('DOCUMENT_NOT_FOUND', 'JOB_ALREADY_DONE', 'JOB_INCOMPLETE', 'DOCUMENT_BUSY') },
  [ReportMaintenanceFault.name]: { body: press(REPORT), refusals: refusals('DOCUMENT_NOT_FOUND', 'PICTURE_NOT_FOUND', 'MACHINE_INACTIVE', 'DOCUMENT_BUSY') },
  erp_maintenance_stands_still: { body: press(STANDS_STILL), refusals: refusals('DOCUMENT_NOT_FOUND', 'STANDS_STILL_ALREADY', 'DOCUMENT_BUSY') },
  erp_reopen_maintenance: { body: press(TELL_AND_FAIL), refusals: refusals('JOB_NOT_CLOSED') },
};
