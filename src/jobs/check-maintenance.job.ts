import { defineJob } from '@objectstack/spec';
import { DUE } from '../maintenance/due.js';
import { tellOverdue } from '../maintenance/notices.js';
import { hoursSoFar } from '../maintenance/standstills.js';
import { DAYS } from '../posting/days.js';

/** What the hooks of a new job answer when somebody was faster: another server made the job, or a person changed or deleted the plan. The next check looks again. */
const SOMEBODY_WAS_FASTER = ['PLAN_HAS_JOB', 'PLAN_NOT_DUE', 'PLAN_INACTIVE', 'MACHINE_INACTIVE', 'DOCUMENT_NOT_FOUND', 'DUPLICATE_RECORD'];

/**
 * The maintenance check: rules 159, 160 and 171. First it makes the jobs of the plans that are due, then it writes what is overdue, both ways, and at last the hours of
 * what still stands still. ⛔ Keep that order: a job that is made late is told of at once. `tellOverdue` and `hoursSoFar` stand in braces of their own.
 *
 * It only inserts a job, each by itself, and the hooks of a new job do the rest and decide whether there is one, in one transaction with it. So several servers may
 * check at the same time. Each goes through the due plans in an order of its own, so that they do not all
 * wait for the same machine, and leaves out a plan that has got its job meanwhile.
 *
 * A plan whose job cannot be made does not keep the others from theirs: it is in the log, and the run has failed in the end. Whatever is not made after eight of
 * the ten minutes waits for the next hour, so that what is overdue is still written. It runs a quarter past the hour, when the check of the reorder levels is done.
 */
export const CheckMaintenance = defineJob({
  name: 'erp_check_maintenance',
  label: 'Check Maintenance',
  description: 'Makes the maintenance jobs that are due and finds what is overdue, every hour.',
  schedule: { type: 'cron', expression: '15 * * * *' },
  timeoutMs: 600_000,
  body: {
    language: 'js',
    source: `${DAYS}${DUE}
      const begun = Date.now();
      const today = dayOf(begun);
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

      /** In an order of its own, so that several servers share the rows instead of waiting for each other at every one. */
      const mixed = (rows) => {
        for (let i = rows.length - 1; i > 0; i--) {
          const other = Math.floor(Math.random() * (i + 1));
          [rows[i], rows[other]] = [rows[other], rows[i]];
        }
        return rows;
      };
      /** How much the machines of these plans or jobs have run, by the id of the machine. */
      const runsOf = async (rows) => {
        const ids = [...new Set(rows.map((row) => row.equipment))];
        const machines = ids.length ? await ctx.api.object('erp_equipment').find({ where: { id: { $in: ids } }, fields: ['id', 'meter_run'], limit: 1000 }) : [];
        return new Map(machines.map((machine) => [machine.id, machine.meter_run]));
      };

      /** Whether a job that is due on this day or at this run is overdue, and what then stands on it. */
      const isLate = (due_on, due_run, run) => Boolean(due_on && String(due_on).slice(0, 10) < today) || (due_run != null && run != null && Number(run) > Number(due_run));
      const written = (overdue) => ({ overdue, overdue_since: overdue ? new Date().toISOString() : null });

      const due = [];
      await inPages('erp_maintenance_plan', { active: true }, ['name', 'equipment', 'next_due_on', 'days_before', 'next_due_run', 'run_before'], async (plans) => {
        // ⛔ Not as a condition on the machine in the read above: for a job the platform may ask for the machines first, and that ends at a thousand.
        const machines = { id: { $in: plans.map((plan) => plan.equipment) }, active: true };
        const atWork = new Set((await ctx.api.object('erp_equipment').find({ where: machines, fields: ['id'], limit: 1000 })).map(({ id }) => id));
        const runs = await runsOf(plans.filter((plan) => plan.next_due_run != null));
        const now = plans.filter((plan) => atWork.has(plan.equipment) && isDue(plan, today, runs.get(plan.equipment)));
        if (!now.length) return;
        const theirs = await Jobs.find({ where: { plan: { $in: now.map((plan) => plan.id) }, status: unfinished }, fields: ['id', 'plan'], limit: 1000 });
        const haveOne = new Set(theirs.map((job) => job.plan));
        due.push(...now.filter((plan) => !haveOne.has(plan.id)).map((plan) => ({ ...plan, late: isLate(plan.next_due_on, plan.next_due_run, runs.get(plan.equipment)) })));
      });
      let failure;
      for (const { id: plan, name: subject, equipment, next_due_on, next_due_run, late } of mixed(due)) {
        if (Date.now() - begun > 480_000) break;
        if (await Jobs.findOne({ where: { plan, status: unfinished }, fields: ['id'] })) continue;
        try {
          // One that is made late is overdue at once. If its plan has changed meanwhile, the hook takes the new day, and what is wrong with this is put right below.
          await Jobs.insert({ plan, equipment, subject, due_on: next_due_on ? String(next_due_on).slice(0, 10) : null, due_run: next_due_run, ...written(late) });
        } catch (error) {
          if (${JSON.stringify(SOMEBODY_WAS_FASTER)}.includes(error?.code)) continue;
          ctx.log.error('No maintenance job was made of the plan ' + subject + ' (' + plan + '): ' + (error?.message ?? error?.code));
          failure ??= error;
        }
      }

      // One job at a time, so that it never holds one while it waits for another that a standstill is writing. The condition is the whole rule: the job may have been finished since.
      for (const [overdue, due_on] of [[true, { due_on: { $lt: today } }], [false, { $or: [{ due_on: null }, { due_on: { $gte: today } }] }]]) {
        const wrong = { status: unfinished, overdue: !overdue, due_run: null, ...due_on };
        await inPages('erp_maintenance_job', wrong, [], async (jobs) => {
          for (const { id } of mixed(jobs)) await Jobs.update(written(overdue), { multi: true, where: { ...wrong, id } });
        });
      }
      // One that is due at a run is overdue once the machine has run more than that. A condition cannot compare it with its machine.
      await inPages('erp_maintenance_job', { status: unfinished, due_run: { $ne: null } }, ['equipment', 'due_on', 'due_run', 'overdue'], async (jobs) => {
        const runs = await runsOf(jobs);
        for (const { id, equipment, due_on, due_run, overdue } of mixed(jobs)) {
          const now = isLate(due_on, due_run, runs.get(equipment));
          if (now !== Boolean(overdue)) await Jobs.update(written(now), { multi: true, where: { id, status: unfinished, overdue: !now } });
        }
      });
      {${tellOverdue}}
      {${hoursSoFar}}
      if (failure) throw failure;
    `,
    capabilities: ['api.read', 'api.write', 'log'],
    memoryMb: 64,
  },
});
