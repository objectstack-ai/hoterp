import { FinishMaintenance } from '../../../src/actions/finish-maintenance.action';
import { ReportMaintenanceFault } from '../../../src/actions/report-maintenance-fault.action';
import { LOCKS } from '../../../src/maintenance/locks';
import { tellAssigned } from '../../../src/maintenance/notices';
import { jobOfPlan, linesOfPlan, planSaved, roomOnPlan } from '../../../src/maintenance/plans';
import { DAYS } from '../../../src/posting/days';
import { refusals } from '../../../src/posting/refusals';

/**
 * The writes of rules that are not written yet, to measure what they cost and to race them. They check only what a trial is about:
 * ⛔ no rule is built from them, and no example is tested with them. Once cards 3, 4, 5 and 7 have landed, the trials press the real buttons
 * and this file goes.
 */

/** A row that the flow sends. The same thing for the same person has one key. */
const TELL = `
const tell = async (recipients, about, title, maintenance_job) => {
  for (const recipient of new Set(recipients.filter(Boolean)))
    await ctx.api.object('erp_maintenance_notice').insert({ key: about + '|' + recipient, recipient, title, message: title, maintenance_job });
};`;

/** For a plan that counts in months from when it was done, which is all that a trial has. */
const NEXT = `
const dayAfter = (day, months) => { const date = new Date(day + 'T00:00:00Z'); date.setUTCMonth(date.getUTCMonth() + months); return date.toISOString().slice(0, 10); };
const nextDue = async (plan) => {
  const [last] = await ctx.api.object('erp_maintenance_job').find({ where: { plan: plan.id, status: 'done' }, orderBy: [{ field: 'plan_job_number', order: 'desc' }], limit: 1 });
  const day = last && String(last.done_on).slice(0, 10);
  return last ? { next_due_on: dayAfter(day, plan.every), last_done_on: day } : { next_due_on: String(plan.first_due_on).slice(0, 10), last_done_on: null };
};`;

/** In the place of the texts that let everything pass. A job names the due date it was made for, unless *Make Job Now* made it. */
export const TEXTS: [is: string, probe: string][] = [
  [jobOfPlan, `
const its = ctx.input.plan && (await ctx.api.object('erp_maintenance_plan').findOne({ where: { id: ctx.input.plan } }));
const machine = await takeMachine(its ? its.equipment : ctx.input.equipment);
if (machine && !machine.active) throw { code: 'MACHINE_INACTIVE', params: { machine: machineOf(machine) } };
if (its) {
  const plan = await takePlan(its.id);
  if (!plan.active) throw { code: 'PLAN_INACTIVE', params: { plan: plan.name } };
  const Jobs = ctx.api.object('erp_maintenance_job');
  const [last] = await Jobs.find({ where: { plan: plan.id }, orderBy: [{ field: 'plan_job_number', order: 'desc' }], limit: 1 });
  if (last && ['open', 'in_progress'].includes(last.status)) throw { code: 'PLAN_HAS_JOB', params: { plan: plan.name, machine: machineOf(machine), job: last.job_number, due_on: '-' } };
  const due = String(plan.next_due_on).slice(0, 10);
  if (ctx.input.due_on && ctx.input.due_on !== due) throw { code: 'PLAN_NOT_DUE', params: { plan: plan.name, machine: machineOf(machine), due_on: due } };
  Object.assign(ctx.input, {
    equipment: machine.id, subject: plan.name, details: plan.instructions, kind: 'maintenance', due_on: due, planned_for: due,
    assigned_to: plan.technician || machine.responsible, plan_job_number: (last ? last.plan_job_number : 0) + 1, machine_stands_still: Boolean(machine.standing_still_since),
  });
}`],
  [linesOfPlan, `
if (ctx.input.plan) {
  const copy = async (lines, fields) => {
    const found = await ctx.api.object('erp_maintenance_plan_' + lines).find({ where: { maintenance_plan: ctx.input.plan }, orderBy: [{ field: 'position', order: 'asc' }], limit: 200 });
    if (found.length) await ctx.api.object('erp_maintenance_job_' + lines).insert(found.map((line, i) => (
      { maintenance_job: ctx.result.id, position: i, copied: true, ...Object.fromEntries(fields.map((field) => [field, line[field]])) })));
  };
  await copy('step', ['what']);
  await copy('part', ['item', 'quantity', 'unit']);
}`],
  [tellAssigned, `${TELL}
await tell([ctx.result.assigned_to], ctx.result.id + '|assigned', ctx.result.job_number + ' is yours', ctx.result.id);`],
  // A new plan takes its machine. Whoever changes a plan takes its row first and reads it and its jobs only then.
  [planSaved, `${NEXT}
if (ctx.event === 'beforeInsert') {
  await takeMachine(ctx.input.equipment);
  ctx.input.next_due_on = String(ctx.input.first_due_on).slice(0, 10);
}
if (ctx.event === 'beforeUpdate' && byPerson) {
  const plan = await takePlan(ctx.previous.id);
  Object.assign(ctx.input, await nextDue({ ...plan, ...ctx.input, id: plan.id }));
}`],
  ...([['steps', 100], ['parts', 50]] as const).map(([lines, most]): [string, string] => [roomOnPlan(lines), `
const plan = ctx.result.maintenance_plan;
if ((await ctx.api.object('erp_maintenance_plan_${lines.slice(0, -1)}').count({ where: { maintenance_plan: plan } })) > ${most})
  throw { code: 'PLAN_TOO_LONG', params: { plan }${lines === 'parts' ? ", reason: 'parts'" : ''} };`]),
];

/** Rules 159, 160 and 171: makes what is due, then writes what is overdue, both ways, and the hours of what stands still. */
export const CHECK = {
  language: 'js' as const,
  capabilities: ['api.read', 'api.write', 'log'] as ('api.read' | 'api.write' | 'log')[],
  source: `${DAYS}
const today = (await dayWhereTheCompanyIs())(new Date());
const daysFrom = (day, days) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
const Jobs = ctx.api.object('erp_maintenance_job');
const unfinished = { $in: ['open', 'in_progress'] };
const inPages = async (object, where, fields, each) => {
  for (let last = ''; ;) {
    const rows = await ctx.api.object(object).find({ where: { ...where, id: { $gt: last } }, fields: ['id', ...fields], orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 });
    if (!rows.length) return;
    last = rows[rows.length - 1].id;
    await each(rows);
  }
};
let [made, late] = [0, 0];
await inPages('erp_maintenance_plan', { active: true, equipment: { active: true }, next_due_on: { $lte: daysFrom(today, 366) } }, ['next_due_on', 'days_before'], async (plans) => {
  const due = plans.filter((plan) => daysFrom(String(plan.next_due_on).slice(0, 10), -(plan.days_before || 0)) <= today);
  if (!due.length) return;
  const at_work = new Set((await Jobs.find({ where: { plan: { $in: due.map(({ id }) => id) }, status: unfinished }, fields: ['plan'], limit: 1000 })).map(({ plan }) => plan));
  for (const plan of due) {
    if (at_work.has(plan.id)) continue;
    try {
      await Jobs.insert({ plan: plan.id, due_on: String(plan.next_due_on).slice(0, 10), equipment: '-', subject: '-' });
      made++;
    } catch (error) {
      if (!['PLAN_HAS_JOB', 'PLAN_NOT_DUE', 'PLAN_INACTIVE', 'MACHINE_INACTIVE'].includes(error && error.code)) throw error;
    }
  }
});
for (const [overdue, due_on] of [[false, { due_on: { $lt: today } }], [true, { $or: [{ due_on: null }, { due_on: { $gte: today } }] }]])
  await inPages('erp_maintenance_job', { status: unfinished, overdue, ...due_on }, [], async (jobs) => {
    for (const { id } of jobs) late += await Jobs.update({ overdue: !overdue, overdue_since: overdue ? null : new Date().toISOString() }, { multi: true, where: { id, overdue } });
  });
await inPages('erp_equipment_standstill', { ended_at: null }, ['started_at'], async (standstills) => {
  for (const { id, started_at } of standstills)
    await ctx.api.object('erp_equipment_standstill').update({ hours: Math.round(Math.floor((Date.now() - Date.parse(started_at)) / 60000) / 0.6) / 100 }, { multi: true, where: { id, ended_at: null } });
});
ctx.log.info('PROBE made ' + made + ', overdue changed ' + late);`,
};

const press = (source: string) => ({ language: 'js' as const, capabilities: ['api.read', 'api.write', 'api.transaction'] as any, timeoutMs: 30_000, source });

/** Rule 164: everything that is missing is named at once. The file of the certificate has to be there, and whoever attached it has to have uploaded it. */
const FINISH = `${LOCKS}${NEXT}${TELL}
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
  if (plan) await ctx.api.object('erp_maintenance_plan').update({ id: plan.id, ...(await nextDue(plan)) });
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
  erp_make_maintenance_job_now: {
    body: press(`const { job_number, id } = await ctx.api.object('erp_maintenance_job').insert({ plan: ctx.recordId, equipment: '-', subject: '-' }); return { job_number, id };`),
    refusals: refusals('PLAN_INACTIVE', 'PLAN_HAS_JOB', 'MACHINE_INACTIVE', 'DOCUMENT_BUSY'),
  },
  erp_reopen_maintenance: { body: press(TELL_AND_FAIL), refusals: refusals('JOB_NOT_CLOSED') },
};
