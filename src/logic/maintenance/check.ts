import type { AppRecord } from '@objectstack/spec/data';
import type { JobContext } from '@objectstack/spec/system';
import { rowsOf, type Ctx } from '../context.js';
import { dayOf, dayText } from '../days.js';
import { inPages, mixed } from '../pages.js';
import { isDue } from './due.js';
import { UNFINISHED, type Job, type Machine, type Plan } from './machines.js';
import { readers, tell } from './notices.js';
import { hoursBetween } from './standstills.js';

/** What the hooks of a new job answer when somebody was faster: another server made the job, or a person changed or deleted the plan. The next check looks again. */
const SOMEBODY_WAS_FASTER = ['PLAN_HAS_JOB', 'PLAN_NOT_DUE', 'PLAN_INACTIVE', 'MACHINE_INACTIVE', 'DOCUMENT_NOT_FOUND', 'DUPLICATE_RECORD'];

const unfinished = { $in: UNFINISHED };
const isOverdue = { status: unfinished, overdue: true };

/**
 * The maintenance check: rules 159, 160 and 171. First it makes the jobs of the plans that are due, then it writes what is overdue, both ways, then the hours of
 * what still stands still, and at last which notices are over. ⛔ Keep that order: a job that is made late is told of at once, and the last can wait for the next hour.
 *
 * It only inserts a job, each by itself, and the hooks of a new job do the rest and decide whether there is one, in one transaction with it. So several servers may
 * check at the same time. Each goes through the due plans in an order of its own, so that they do not all
 * wait for the same machine, and leaves out a plan that has got its job meanwhile.
 *
 * A plan whose job cannot be made does not keep the others from theirs: it is in the log, and the run has failed in the end. Whatever is not made after eight of
 * the ten minutes waits for the next hour, so that what is overdue is still written.
 */
export const checkMaintenance = async (ctx: JobContext) => {
  const begun = Date.now();
  const today = dayOf(ctx, begun);
  const failure = await makeDueJobs(ctx, today, begun);
  await writeOverdue(ctx, today);
  await writeLostNoticesAgain(ctx);
  await tellOverdue(ctx);
  await writeHoursSoFar(ctx);
  await endNotices(ctx, begun);
  if (failure) throw failure;
};

type Checked = Pick<Machine, 'id' | 'active' | 'meter_run'>;
/** The machines of these plans or jobs, by id. ⛔ Never a condition on the machine: for a job the platform may ask for the machines first, and that ends at a thousand. */
const machinesOf = async (ctx: Ctx, rows: { equipment: string }[]): Promise<Map<string, Checked>> => {
  const ids = [...new Set(rows.map((row) => row.equipment))];
  const machines = ids.length ? await ctx.api.object('erp_equipment').find({ where: { id: { $in: ids } }, fields: ['id', 'active', 'meter_run'], limit: 1000 }) : [];
  return new Map(machines.map((machine) => [machine.id, machine]));
};

/** Whether a job that is due on this day or at this run is overdue, and what then stands on it. */
const isLate = (today: string, due_on: string | null, due_run: number | null, run: number | null | undefined) =>
  Boolean(due_on && dayText(due_on) < today) || (due_run != null && run != null && Number(run) > Number(due_run));
const written = (overdue: boolean) => ({ overdue, overdue_since: overdue ? new Date().toISOString() : null });

/** Answers why the first of the jobs that were not made was not, or undefined. */
const makeDueJobs = async (ctx: JobContext, today: string, begun: number): Promise<any> => {
  const Jobs = ctx.api.object('erp_maintenance_job');
  const due: (Plan & { late: boolean })[] = [];
  await inPages(ctx, 'erp_maintenance_plan', { active: true }, ['name', 'equipment', 'next_due_on', 'days_before', 'next_due_run', 'run_before'], async (plans) => {
    const machines = await machinesOf(ctx, plans);
    const now = plans.filter((plan) => machines.get(plan.equipment)?.active && isDue(plan, today, machines.get(plan.equipment)!.meter_run));
    if (!now.length) return;
    const theirs = await Jobs.find({ where: { plan: { $in: now.map((plan) => plan.id) }, status: unfinished }, fields: ['id', 'plan'], limit: 1000 });
    const haveOne = new Set(theirs.map((job) => job.plan));
    due.push(...now.filter((plan) => !haveOne.has(plan.id)).map((plan) => ({ ...plan, late: isLate(today, plan.next_due_on, plan.next_due_run, machines.get(plan.equipment)!.meter_run) })));
  });
  let failure: any;
  for (const { id: plan, name: subject, equipment, next_due_on, next_due_run, late } of mixed(due)) {
    if (Date.now() - begun > 480_000) break;
    if (await Jobs.findOne({ where: { plan, status: unfinished }, fields: ['id'] })) continue;
    try {
      // One that is made late is overdue at once. If its plan has changed meanwhile, the hook takes the new day, and what is wrong with this is put right below.
      await Jobs.insert({ plan, equipment, subject, due_on: next_due_on ? dayText(next_due_on) : null, due_run: next_due_run, ...written(late) });
    } catch (error: any) {
      if (SOMEBODY_WAS_FASTER.includes(error?.code)) continue;
      ctx.log.error('No maintenance job was made of the plan ' + subject + ' (' + plan + '): ' + (error?.message ?? error?.code));
      failure ??= error;
    }
  }
  return failure;
};

const writeOverdue = async (ctx: Ctx, today: string) => {
  const Jobs = ctx.api.object('erp_maintenance_job');
  // One job at a time, so that it never holds one while it waits for another that a standstill is writing. The condition is the whole rule: the job may have been finished since.
  for (const [overdue, due_on] of [[true, { due_on: { $lt: today } }], [false, { $or: [{ due_on: null }, { due_on: { $gte: today } }] }]] as const) {
    const wrong = { status: unfinished, overdue: !overdue, due_run: null, ...due_on };
    await inPages(ctx, 'erp_maintenance_job', wrong as any, [], async (jobs) => {
      for (const { id } of mixed(jobs)) await Jobs.update(written(overdue), { multi: true, where: { ...wrong, id } as any });
    });
  }
  // One that is due at a run is overdue once the machine has run more than that. A condition cannot compare it with its machine.
  await inPages(ctx, 'erp_maintenance_job', { status: unfinished, due_run: { $ne: null } }, ['equipment', 'due_on', 'due_run', 'overdue'], async (jobs) => {
    const machines = await machinesOf(ctx, jobs);
    for (const { id, equipment, due_on, due_run, overdue } of mixed(jobs)) {
      const now = isLate(today, due_on, due_run, machines.get(equipment)?.meter_run);
      if (now !== Boolean(overdue)) await Jobs.update(written(now), { multi: true, where: { id, status: unfinished, overdue: !now } });
    }
  });
};

const unlessThere = async (write: () => Promise<unknown>) => {
  try {
    await write();
  } catch (error: any) {
    if (error?.code !== 'DUPLICATE_RECORD') throw error; // another server was first
  }
};
const LOST = '|lost';
/**
 * A notice that was not sent within ten minutes is written again, whatever it is about, because it is sent when it is written (rule 25). The old row
 * first gives up its key, and only one server gets to do that. It goes last, so that a server which stops in between leaves something for the next check to find.
 */
const writeLostNoticesAgain = async (ctx: Ctx) => {
  const Notices = ctx.api.object('erp_maintenance_notice');
  const longAgo = new Date(Date.now() - 600_000).toISOString();
  await inPages(ctx, 'erp_maintenance_notice', { told: false, created_at: { $lt: longAgo } }, ['key', 'recipient', 'title', 'message', 'maintenance_job', 'stock_movement'], async (lost) => {
    for (const { id, key, recipient, title, message, maintenance_job, stock_movement } of lost) {
      const untold = { id: { $in: [id] }, told: false };
      if (!key.endsWith(LOST) && (await Notices.update({ key: key + LOST }, { multi: true, where: { ...untold, key } })) !== 1) continue;
      const [reader] = recipient ? await readers(ctx, [recipient], maintenance_job!) : [null]; // they may have left since
      await unlessThere(() => Notices.insert({ key: key.replace(LOST, ''), recipient: reader, title, message, maintenance_job, stock_movement }));
      await Notices.delete({ multi: true, where: untold });
    }
  });
};

/** What the notice that a job is overdue says it is about. It is told once for each time that the job became overdue. */
const aboutOverdue = ({ id, overdue_since }: Pick<Job, 'id' | 'overdue_since'>) => 'overdue|' + id + '|' + new Date(overdue_since!).toISOString();
/**
 * After what is overdue has been written. A job is told of once for each time it became overdue, so somebody who is given it later reads
 * only that it is theirs. It looks for what has no notice and not for what this check has written, so the next check makes up for a server that stopped.
 */
const tellOverdue = async (ctx: Ctx) => {
  const Jobs = ctx.api.object('erp_maintenance_job');
  const Notices = ctx.api.object('erp_maintenance_notice');
  await inPages(ctx, 'erp_maintenance_job', isOverdue, ['overdue_since', 'equipment'], async (jobs) => {
    const there = await Notices.find({ where: { key: { $in: jobs.map((job) => aboutOverdue(job) + '|1') } }, fields: ['id', 'key'], limit: 1000 });
    const known = new Set(there.map(({ key }) => key));
    const untold = jobs.filter((job) => !known.has(aboutOverdue(job) + '|1'));
    if (!untold.length) return;
    const machines = await ctx.api.object('erp_equipment').find({ where: { id: { $in: [...new Set(untold.map((job) => job.equipment))] } }, fields: ['id', 'responsible'], limit: 1000 });
    const responsibleFor = new Map(machines.map((machine) => [machine.id, machine.responsible]));
    for (const { id } of mixed(untold)) {
      const job = await Jobs.findOne({ where: { id, ...isOverdue } });
      if (!job) continue; // finished since
      if (await Notices.findOne({ where: { key: aboutOverdue(job) + '|1' }, fields: ['id'] })) continue; // another server was faster
      const { assigned_to, equipment, organization_id, job_number: title, subject: message } = job;
      await unlessThere(() => tell(ctx, [assigned_to, responsibleFor.get(equipment)], { about: aboutOverdue(job), organization_id, title: title!, message, maintenance_job: id }));
    }
  });
};

/**
 * The hours of every standstill that is going on, up to now (rule 171). Each is written by itself, and only while it still goes on: one that
 * ends in the same moment keeps the hours it ended with.
 */
const writeHoursSoFar = async (ctx: Ctx) => {
  const Standstills = ctx.api.object('erp_equipment_standstill');
  await inPages(ctx, 'erp_equipment_standstill', { ended_at: null }, ['started_at'], async (page) => {
    for (const { id, started_at } of page) await Standstills.update({ hours: hoursBetween(started_at, new Date()) }, { multi: true, where: { id, ended_at: null } });
  });
};

/**
 * At the very end: since when a notice is over. From then on nothing comes about with its key again, and 90 days later the platform deletes it
 * (src/objects/maintenance-notice.object.ts). Only what is overdue is looked for again, so such a notice counts as long as the job is overdue since the same moment. Every
 * other key names a moment that has passed, or a draft that is made once: the flow that sends such a notice says at once that it is over
 * (src/flows/maintenance-notice.flow.ts), and here come only those from before it did.
 *
 * What does not fit into the time of the check waits for the next one: nothing depends on it.
 */
const endNotices = async (ctx: Ctx, begun: number) => {
  const Notices = ctx.api.object('erp_maintenance_notice');
  await inPages(ctx, 'erp_maintenance_notice', { told: true, over_since: null }, ['key', 'maintenance_job'], async (sent) => {
    if (Date.now() - begun > 540_000) return;
    const about = sent.filter(({ key }) => key.startsWith('overdue|')).map((notice) => notice.maintenance_job!);
    const jobs = about.length
      ? await ctx.api.object('erp_maintenance_job').find({ where: { id: { $in: [...new Set(about)] }, ...isOverdue }, fields: ['id', 'overdue_since'], limit: 1000 }) : [];
    const counts = new Set(jobs.map(aboutOverdue));
    const over = sent.filter(({ key }) => !counts.has(key.slice(0, key.lastIndexOf('|')))).map(({ id }) => id);
    if (over.length) await Notices.update({ over_since: new Date().toISOString() }, { multi: true, where: { id: { $in: over }, over_since: null } });
  });
};
