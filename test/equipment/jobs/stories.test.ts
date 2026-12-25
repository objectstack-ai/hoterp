import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createWorkshop, type Job, type RunsAgain, type Workshop } from '../../oracle/maintenance';
import { furnish, playWorkshop, workplace, workshopStory, type Name, type WorkshopStep } from '../../oracle/maintenance-story';
import type { Answer } from '../../kit/app';
import { dayOf, JOB, momentOf, openJobs, STEP, type Jobs } from './bench';

/** How many stories, and from which seed: `STORIES=40 FROM_SEED=100 DAYS=365 pnpm vitest run test/equipment/jobs/stories.test.ts` tells others. */
const SEEDS = Array.from({ length: Number(process.env.STORIES ?? 2) }, (_, i) => Number(process.env.FROM_SEED ?? 1) + i);
const DAYS = Number(process.env.DAYS ?? 30);
const TODAY = '2026-12-24';

/** Everything that people do to jobs and that a job meets: plans are changed in a story of their own, and parts are the matter of another. */
const KINDS = { parts: false, 'plan changes': false, 'machines that come and go': false } as const;
const ROLES: Record<Name, string> = { Emil: 'employee', Eva: 'Eva', Priya: 'technician', Tom: 'Tom', Dana: 'maintenanceManager', Marcus: 'clerk', Sofia: 'manager' };

const STEP_RESULTS = { ok: 'OK', put_right: 'put right', not_ok: 'not OK', does_not_apply: 'does not apply' } as const;
const inTheApp = <T extends string>(names: Record<string, T>, name: T) => Object.keys(names).find((value) => names[value] === name)!;
const iso = (moment: number) => new Date(moment).toISOString();
const runsAgain = (answer: RunsAgain | undefined) => {
  if (answer === undefined) return {};
  if (answer === true) return { runs_again: true };
  return typeof answer === 'number' ? { runs_again: true, runs_since: iso(answer) } : { runs_since: iso(answer.no) };
};

describe('Random stories of a workshop come out as the second calculation has them', () => {
  let room: Jobs;
  const people = {} as Record<Name, string>;
  let certificate: string;
  const engine = () => room.stack.kernel.getService<any>('objectql');
  const system = { context: { isSystem: true } };
  const as = (name: Name) => ROLES[name] as never;

  beforeAll(async () => {
    room = await openJobs();
    for (const [name, set] of [['Eva'], ['Tom', 'erp_technician']] as [Name, string?][]) {
      (room.tokens as Record<string, string>)[name] = await room.stack.signUp(`${name.toLowerCase()}@example.com`);
      const [{ id }] = await room.rows('sys_user', { email: `${name.toLowerCase()}@example.com` });
      if (set) await room.stack.seed('sys_user_permission_set', [{ user_id: id, permission_set: set }]);
    }
    for (const name of Object.keys(ROLES) as Name[]) people[name] = (await room.rows('sys_user', { email: `${ROLES[name].toLowerCase()}@example.com` }))[0].id;
    for (const code of ['PRESS', 'DRILL']) room.know(code, (await room.create('maintenanceManager', 'erp_equipment', { code, name: code, responsible: people.Dana })).id);
    // Nobody signs in again in a story of some weeks.
    for (const { id } of await room.rows('sys_session')) await engine().update('sys_session', { id, expires_at: '2099-01-01T00:00:00.000Z' }, system);
    certificate = await room.upload('technician', 'certificate.pdf', 'application/pdf');
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(() => vi.useRealTimers());

  /** One telling: the workplace in the app and in the model, and which is which. */
  const tell = async (seed: number) => {
    const places = workplace(TODAY);
    let moment = Date.parse(TODAY);
    const model = createWorkshop({ now: () => moment });
    furnish(model, places);
    vi.useFakeTimers({ toFake: ['Date'], now: moment });
    // `room.empty` does this only for the machines of the examples.
    for (const { code, responsible } of places.machines) await engine().update('erp_equipment', { id: room.idOf(code), responsible: people[responsible as Name], active: true, standing_still_since: null }, system);
    const plans = new Map<string, string>();
    for (const { id, equipment, name, every, unit, firstDue, countedFrom, daysBefore, technician, certificate: required, active, steps } of places.plans) {
      const plan = await room.plan({
        machine: equipment as never, name, every: [every!, unit!], first_due_on: firstDue, steps, days_before: daysBefore ?? 0, certificate_required: required ?? false, active: active ?? true,
        ...(countedFrom === 'fixed dates' ? { counted_from: 'fixed_dates' } : {}), ...(technician ? { technician: people[technician as Name] } : {}),
      });
      plans.set(id, plan.id);
    }
    const jobs = new Map<string, string>();
    const planCalled = (id: unknown) => [...plans].find(([, theirs]) => theirs === id)?.[0] ?? null;
    const jobCalled = (id: unknown) => [...jobs].find(([, theirs]) => theirs === id)?.[0] ?? null;
    const nameOf = (id: unknown) => (Object.keys(people) as Name[]).find((name) => people[name] === id) ?? null;

    const stepsOf = (job: string) => room.stepsOf(JOB, jobs.get(job)!);
    /** The id in the app of a step that the model calls by its number. Both have them in the same order. */
    const stepOf = async (job: string, step: number) => (await stepsOf(job))[model.job(job).steps.findIndex((one) => one.step === step)].id;
    const standstillOf = async (machine: string, from: number) =>
      (await room.rows('erp_equipment_standstill', { equipment: room.idOf(machine) })).find(({ started_at }) => momentOf(started_at) === from)!.id;

    /** Does a step in the app. */
    const act = async (step: WorkshopStep): Promise<Answer> => {
      const by = as(step.by);
      const pressed = (action: string, params: Record<string, unknown> = {}) => room.press(JOB, `erp_${action}_maintenance`, jobs.get((step as { job: string }).job)!, by, params);
      switch (step.do) {
        case 'check': {
          await room.check();
          return { ok: true } as Answer;
        }
        case 'report a fault':
          return room.report(step.equipment as never, {
            what: step.what, ...(step.standsStillSince === undefined ? {} : { stands_still: step.standsStill !== false, since: iso(step.standsStillSince) }),
          }, by);
        case 'save a job': {
          const { kind, equipment, what, plan, due, plannedFor, assignedTo, steps = [] } = step.job;
          const answer = await room.call(by, 'POST', `/data/${JOB}`, {
            kind, equipment: room.idOf(equipment), subject: what, ...(plan ? { plan: plans.get(plan) } : {}), ...(due ? { due_on: due } : {}), planned_for: plannedFor,
            ...(assignedTo ? { assigned_to: people[assignedTo as Name] } : {}),
          });
          if (answer.ok) for (const line of steps) await room.create(by, STEP, { maintenance_job: answer.data.record.id, what: line });
          return answer;
        }
        case 'make a job now': return room.press('erp_maintenance_plan', 'erp_make_maintenance_job_now', plans.get(step.plan)!, by);
        case 'edit a job': {
          const { due, plannedFor, assignedTo } = step.patch;
          return room.change(JOB, jobs.get(step.job)!, {
            ...(due === undefined ? {} : { due_on: due }), ...(plannedFor === undefined ? {} : { planned_for: plannedFor }),
            ...(assignedTo == null ? {} : { assigned_to: people[assignedTo as Name] }),
          }, by);
        }
        case 'set a step':
          return room.change(STEP, await stepOf(step.job, step.step), { result: step.result && inTheApp(STEP_RESULTS, step.result), note: step.note }, by);
        case 'add a step': return room.call(by, 'POST', `/data/${STEP}`, { maintenance_job: jobs.get(step.job), what: step.what });
        case 'remove a step': return room.call(by, 'DELETE', `/data/${STEP}/${await stepOf(step.job, step.step)}`);
        case 'start': return pressed('start', { stands_still: step.stops });
        case 'finish': {
          const { day, workDone, hoursWorked, certificate: attached } = step.how;
          // In the app the certificate is on the job before Finish is pressed. One that is refused leaves the model's job without it.
          const { certificate: before } = await room.one(JOB, jobs.get(step.job)!);
          if (attached) await engine().update(JOB, { id: jobs.get(step.job), certificate }, system);
          const answer = await pressed('finish', {
            ...(day ? { done_on: day } : {}), ...(workDone === undefined ? {} : { work_done: workDone }), ...(hoursWorked === undefined ? {} : { hours_worked: Number(hoursWorked) }),
            ...runsAgain(step.how.runsAgain),
          });
          if (!answer.ok) await engine().update(JOB, { id: jobs.get(step.job), certificate: before ? certificate : null }, system);
          return answer;
        }
        case 'cancel': return pressed('cancel', { ...(step.reason ? { reason: step.reason } : {}), ...runsAgain(step.runsAgain) });
        case 'reopen': return pressed('reopen');
        case 'stands still': return room.press('erp_equipment', 'erp_maintenance_stands_still', room.idOf(step.equipment), by, { cause: step.cause, since: iso(step.since) });
        case 'runs again': return room.press('erp_equipment', 'erp_maintenance_runs_again', room.idOf(step.equipment), by, { since: iso(step.since) });
        case 'enter a standstill':
          return room.call(by, 'POST', '/data/erp_equipment_standstill', { equipment: room.idOf(step.equipment), started_at: iso(step.from), ended_at: iso(step.to), cause: step.cause });
        case 'correct a standstill':
          return room.change('erp_equipment_standstill', await standstillOf(step.equipment, step.from), { ended_at: iso(step.to), cause: step.cause }, by);
        case 'delete a standstill': return room.call(by, 'DELETE', `/data/erp_equipment_standstill/${await standstillOf(step.equipment, step.from)}`);
        case 'switch a machine': return room.change('erp_equipment', room.idOf(step.equipment), { active: step.active }, by);
        default: throw new Error(`This story does not tell of *${step.do}*`);
      }
    };

    /** Finds the jobs that a step made. Those of a check there is one of for each plan. */
    const meet = async (about: string) => {
      const [made, theirs] = [model.jobs().filter((id) => !jobs.has(id)).map((id) => model.job(id)), (await room.rows(JOB)).filter(({ id }) => !jobCalled(id))];
      expect(theirs.map(({ plan }) => planCalled(plan)).sort(), about).toEqual(made.map(({ plan }) => plan).sort());
      for (const job of made) jobs.set(job.id, theirs.find(({ plan }) => planCalled(plan) === job.plan)!.id);
    };

    /** What both hold, in the words of the model. */
    const inModel = (workshop: Workshop) => ({
      equipment: places.machines.map(({ code }) => ({ code, active: workshop.equipment(code).active, standingSince: workshop.equipment(code).standingSince })),
      plans: places.plans.map(({ id }) => ({ id, nextDue: workshop.plan(id).nextDue, lastDone: workshop.plan(id).lastDone })),
      jobs: workshop.jobs().map((id) => workshop.job(id)).map((job: Job) => ({
        id: job.id, kind: job.kind, equipment: job.equipment, plan: job.plan, what: job.what, reportedBy: job.reportedBy, foundBy: job.foundBy, due: job.due, overdue: job.overdue,
        assignedTo: job.assignedTo, status: job.status, startedAt: job.startedAt, workDone: job.workDone, hoursWorked: job.hoursWorked === null ? null : Number(job.hoursWorked),
        certificate: job.certificate, certificateRequired: job.certificateRequired, doneOn: job.doneOn, cancelledOn: job.cancelledOn, cancelledWhenDue: job.cancelledWhenDue ?? false,
        skippedOn: job.skippedOn,
        reason: job.reason, plannedFor: job.plannedFor ?? 'any', stands: ['open', 'in progress'].includes(job.status) && job.machineStandsStill,
        steps: job.steps.map(({ what, result, note, repair, fromSystem }) => ({ what, result, note, repair, fromSystem })),
      })),
      standstills: workshop.standstills().map(({ equipment, from, to, hours, cause, job }) => ({ equipment, from, to, hours: hours === null ? null : Number(hours), cause, job })),
    });
    const inApp = async (): Promise<ReturnType<typeof inModel>> => {
      const byId = (rows: Record<string, any>[]) => new Map(rows.map((row) => [row.id, row]));
      const [machines, planRows, jobRows, stepRows] = [byId(await room.rows('erp_equipment')), byId(await room.rows('erp_maintenance_plan')), byId(await room.rows(JOB)), await room.rows(STEP)];
      const stepsIn = new Map<string, Record<string, any>[]>();
      for (const step of stepRows.sort((a, b) => a.position - b.position)) stepsIn.set(step.maintenance_job, [...(stepsIn.get(step.maintenance_job) ?? []), step]);
      return {
        equipment: places.machines.map(({ code }) => {
          const machine = machines.get(room.idOf(code))!;
          return { code, active: Boolean(machine.active), standingSince: momentOf(machine.standing_still_since) };
        }),
        plans: places.plans.map(({ id }) => ({ id, nextDue: dayOf(planRows.get(plans.get(id)!)!.next_due_on)!, lastDone: dayOf(planRows.get(plans.get(id)!)!.last_done_on) })),
        jobs: model.jobs().map((id) => {
          const job = jobRows.get(jobs.get(id)!)!;
          return {
            id, kind: job.kind, equipment: room.codeOf(job.equipment)!, plan: planCalled(job.plan), what: job.subject, reportedBy: nameOf(job.reported_by), foundBy: jobCalled(job.found_by),
            due: dayOf(job.due_on), overdue: Boolean(job.overdue), assignedTo: nameOf(job.assigned_to), status: job.status.replace('_', ' '), startedAt: momentOf(job.started_at),
            workDone: job.work_done ?? null, hoursWorked: job.hours_worked == null ? null : Number(job.hours_worked), certificate: job.certificate != null,
            certificateRequired: Boolean(job.certificate_required), doneOn: dayOf(job.done_on), cancelledOn: dayOf(job.cancelled_on), cancelledWhenDue: Boolean(job.cancelled_when_due), skippedOn: dayOf(job.skipped_on),
            reason: job.cancellation_reason ?? null, plannedFor: model.job(id).plannedFor === null ? 'any' : dayOf(job.planned_for)!,
            stands: Boolean(job.machine_stands_still),
            steps: (stepsIn.get(job.id) ?? []).map(({ what, result, note, repair, copied }) => ({
              what, result: STEP_RESULTS[result as keyof typeof STEP_RESULTS] ?? null, note: note ?? null, repair: jobCalled(repair), fromSystem: Boolean(copied),
            })),
          };
        }),
        standstills: (await room.rows('erp_equipment_standstill')).map((one) => ({
          equipment: room.codeOf(one.equipment)!, from: momentOf(one.started_at)!, to: momentOf(one.ended_at), hours: one.hours == null ? null : Number(one.hours), cause: one.cause,
          job: jobCalled(one.maintenance_job),
        })).sort((a, b) => (a.equipment < b.equipment ? -1 : a.equipment > b.equipment ? 1 : a.from - b.from)),
      };
    };

    const steps = workshopStory({ seed, today: TODAY, days: DAYS, kinds: KINDS });
    let finished = 0;
    for (const [index, step] of steps.entries()) {
      moment = step.at;
      vi.setSystemTime(moment);
      const answer = await act(step); // before the model, because its steps are named as they are before
      const wanted = playWorkshop(model, step);
      // A plan that has a job already: the model names it in its answer, the app in its refusal.
      const has = step.do === 'make a job now' && wanted.ok && !(wanted as { made?: string[] }).made?.length;
      const about = `step ${index}: ${JSON.stringify(step)}`;
      expect(answer.ok, `${about}: ${JSON.stringify(wanted)}, and the app ${answer.code} ${answer.message}`).toBe(wanted.ok && !has);
      if (!answer.ok) expect(answer.status, about).toBeLessThan(500);
      await meet(about);
      expect(await inApp(), about).toEqual(inModel(model));
      if (step.do === 'finish' && answer.ok) finished++;
    }
    return { steps: steps.length, finished };
  };

  it.each(SEEDS)('seed %i', async (seed) => {
    const { finished } = await tell(seed);
    expect(finished).toBeGreaterThan(DAYS / 5);
  }, 600_000);
});
