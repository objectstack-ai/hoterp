import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Answer } from '../../kit/app';
import { createWorkshop, type Workshop } from '../../oracle/maintenance';
import { furnish, playWorkshop, workplace, workshopStory, type Name, type WorkshopStep } from '../../oracle/maintenance-story';
import { dayOf, JOB, STEP } from '../jobs/bench';
import { MACHINE, openMeters, PLAN, READING, type Meters } from './bench';

/** How many stories, from which seed and of how many days: `STORIES=10 FROM_SEED=100 DAYS=365 pnpm vitest run test/equipment/meters/stories.test.ts` tells others. */
const SEEDS = Array.from({ length: Number(process.env.STORIES ?? 2) }, (_, i) => Number(process.env.FROM_SEED ?? 1) + i);
const DAYS = Number(process.env.DAYS ?? 45);
const TODAY = '2026-12-24';

/** What people do to machines, plans, jobs and readings. Faults, standstills and parts are told in the stories of their own cards. */
const KINDS = { faults: false, standstills: false, parts: false, 'extra steps': false, 'machines that come and go': false } as const;
const ROLES: Record<Name, string> = { Emil: 'employee', Eva: 'Eva', Priya: 'technician', Tom: 'Tom', Dana: 'maintenanceManager', Marcus: 'clerk', Sofia: 'manager' };
const UNITS: Record<string, string> = { hours: 'HUR', pieces: 'H87', kilometres: 'KMT' };
const RESULTS = { OK: 'ok', 'put right': 'put_right', 'not OK': 'not_ok', 'does not apply': 'does_not_apply' } as const;
const size = (number: unknown) => (number == null ? null : Number(number));

describe('Random stories of meters come out as the second calculation has them', () => {
  let room: Meters;
  const people = {} as Record<Name, string>;
  let certificate: string;
  const system = { context: { isSystem: true } };
  const places = workplace(TODAY, true);
  beforeAll(async () => {
    room = await openMeters();
    for (const [name, set] of [['Eva'], ['Tom', 'erp_technician']] as [Name, string?][]) {
      (room.tokens as Record<string, string>)[name] = await room.stack.signUp(`${name.toLowerCase()}@example.com`);
      const [{ id }] = await room.rows('sys_user', { email: `${name.toLowerCase()}@example.com` });
      if (set) await room.stack.seed('sys_user_permission_set', [{ user_id: id, permission_set: set }]);
    }
    for (const name of Object.keys(ROLES) as Name[]) people[name] = (await room.rows('sys_user', { email: `${ROLES[name].toLowerCase()}@example.com` }))[0].id;
    for (const { code } of places.machines) {
      if ((await room.rows(MACHINE, { code })).length) continue;
      room.know(code, (await room.create('maintenanceManager', MACHINE, { code, name: code, responsible: people.Dana })).id);
    }
    // Nobody signs in again in a story of some weeks.
    for (const { id } of await room.rows('sys_session')) await room.engine.update('sys_session', { id, expires_at: '2099-01-01T00:00:00.000Z' }, system);
    certificate = await room.upload('technician', 'certificate.pdf', 'application/pdf');
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(() => vi.useRealTimers());

  /** One telling: the workplace in the app and in the model, and which is which. */
  const tell = async (seed: number) => {
    let moment = Date.parse(TODAY);
    const model = createWorkshop({ now: () => moment });
    furnish(model, places);
    vi.useFakeTimers({ toFake: ['Date'], now: moment });
    for (const { code, responsible, meter } of places.machines) {
      const values = { responsible: people[responsible as Name], active: true, meter_unit: meter ? UNITS[meter] : null, meter_value: null, meter_run: null, meter_read_on: null, last_reading: 0 };
      await room.engine.update(MACHINE, { id: room.idOf(code), ...values }, system);
    }
    type StoryPlan = (typeof places.plans)[number];
    /** Everything a plan has. What it does not have is empty. */
    const planValues = ({ name, every, unit, countedFrom, firstDue, daysBefore, run, firstDueAt, runBefore, technician, certificate: required, active }: StoryPlan) => ({
      name, counted_from: countedFrom === 'fixed dates' ? 'fixed_dates' : 'when_done', technician: technician ? people[technician as Name] : null, certificate_required: required ?? false, active: active ?? true,
      every: every ?? null, every_unit: unit ?? null, first_due_on: every === undefined ? null : (firstDue ?? null), days_before: every === undefined ? 0 : (daysBefore ?? 0),
      every_run: size(run), first_due_run: run === undefined ? null : size(firstDueAt), run_before: run === undefined ? null : size(runBefore),
    });
    const plans = new Map<string, string>();
    for (const plan of places.plans) {
      const { id } = await room.create('maintenanceManager', PLAN, { equipment: room.idOf(plan.equipment), ...planValues(plan) });
      for (const what of plan.steps ?? []) await room.create('maintenanceManager', `${PLAN}_step`, { maintenance_plan: id, what });
      plans.set(plan.id, id);
    }
    const [jobs, readings] = [new Map<string, string>(), new Map<string, string>()];
    const called = (names: Map<string, string>, id: unknown) => [...names].find(([, theirs]) => theirs === id)?.[0] ?? null;

    /** Does a step in the app. */
    const act = async (step: WorkshopStep): Promise<Answer> => {
      const by = ROLES[step.by] as never;
      const pressed = (action: string, params: Record<string, unknown> = {}) => room.press(JOB, `erp_${action}`, jobs.get((step as { job: string }).job)!, by, params);
      switch (step.do) {
        case 'check':
          await room.check();
          return { ok: true } as Answer;
        case 'make a job now': return room.press(PLAN, 'erp_make_maintenance_job_now', plans.get(step.plan)!, by);
        case 'save a job': {
          const { kind, equipment, what, plan, due, plannedFor, assignedTo, steps = [] } = step.job;
          const answer = await room.call(by, 'POST', `/data/${JOB}`, {
            kind, equipment: room.idOf(equipment), subject: what, ...(plan ? { plan: plans.get(plan) } : {}), ...(due ? { due_on: due } : {}), planned_for: plannedFor,
            ...(assignedTo ? { assigned_to: people[assignedTo as Name] } : {}),
          });
          if (answer.ok) for (const line of steps) await room.create(by, STEP, { maintenance_job: answer.data.record.id, what: line });
          return answer;
        }
        case 'edit a job': {
          const { due, plannedFor, assignedTo } = step.patch;
          return room.change(JOB, jobs.get(step.job)!, {
            ...(due === undefined ? {} : { due_on: due }), ...(plannedFor === undefined ? {} : { planned_for: plannedFor }), ...(assignedTo == null ? {} : { assigned_to: people[assignedTo as Name] }),
          }, by);
        }
        case 'set a step': {
          const { id } = (await room.stepsOf(JOB, jobs.get(step.job)!))[model.job(step.job).steps.findIndex((one) => one.step === step.step)];
          return room.change(STEP, id, { result: step.result && RESULTS[step.result], note: step.note }, by);
        }
        case 'start': return pressed('start_maintenance', { stands_still: step.stops });
        case 'finish': {
          const { day, workDone, hoursWorked, certificate: attached, reading, runsAgain } = step.how;
          // In the app the certificate is on the job before Finish is pressed. One that is refused leaves the model's job without it.
          const { certificate: before } = await room.one(JOB, jobs.get(step.job)!);
          const hold = (value: string | null) => room.engine.update(JOB, { id: jobs.get(step.job), certificate: value }, system);
          if (attached) await hold(certificate);
          const since = typeof runsAgain === 'object' ? { runs_since: new Date(runsAgain.no).toISOString() } : runsAgain === undefined ? {} : { runs_again: true };
          const answer = await pressed('finish_maintenance', {
            ...(day ? { done_on: day } : {}), ...(workDone === undefined ? {} : { work_done: workDone }), ...(hoursWorked === undefined ? {} : { hours_worked: Number(hoursWorked) }),
            ...(reading === undefined ? {} : { reading: Number(reading) }), ...since,
          });
          if (!answer.ok) await hold(before ? certificate : null);
          return answer;
        }
        case 'cancel': {
          const since = typeof step.runsAgain === 'object' ? { runs_since: new Date(step.runsAgain.no).toISOString() } : step.runsAgain === undefined ? {} : { runs_again: true };
          return pressed('cancel_maintenance', { ...(step.reason ? { reason: step.reason } : {}), ...since });
        }
        case 'reopen': return pressed('reopen_maintenance');
        case 'switch a machine': return room.change(MACHINE, room.idOf(step.equipment), { active: step.active }, by);
        case 'change a plan': {
          const id = plans.get(step.plan.id)!;
          const changed = await room.call(by, 'PATCH', `/data/${PLAN}/${id}`, planValues(step.plan));
          if (!changed.ok) return changed;
          const [old, steps] = [await room.stepsOf(PLAN, id), step.plan.steps ?? []];
          if (old.map(({ what }) => what).join() !== steps.join()) {
            for (const line of old) await room.call(by, 'DELETE', `/data/${PLAN}_step/${line.id}`);
            for (const what of steps) await room.create(by, `${PLAN}_step`, { maintenance_plan: id, what });
          }
          return changed;
        }
        case 'enter a reading': return room.read(step.equipment, Number(step.value), step.day, by);
        case 'replace a meter': return room.replace(step.equipment as never, Number(step.last), Number(step.first), by);
        case 'delete a reading': return room.remove(readings.get(step.reading)!, by);
        case 'correct a reading': {
          const { equipment } = await room.one(READING, readings.get(step.reading)!);
          const { job } = model.readings(room.codeOf(equipment)!).find(({ id }) => id === step.reading)!;
          // Correct Reading stands on a job, so nobody finds it for a reading that no job wrote.
          return job === null ? ({ ok: false, status: 404 } as Answer) : room.correct(jobs.get(job)!, Number(step.value), by);
        }
        case 'copy a plan': return room.copy(plans.get(step.plan)!, step.to, step.firstDue, by);
        default: throw new Error(`This story does not tell of *${step.do}*`);
      }
    };

    /** Finds what a step made: jobs by their plan, copies by machine and name, and readings in the order of entry. */
    const meet = async (about: string) => {
      for (const id of model.plans().filter((one) => !plans.has(one))) {
        const { equipment, name } = model.plan(id);
        const [copy] = await room.rows(PLAN, { equipment: room.idOf(equipment), name });
        expect(copy, `${about}: ${id}`).toBeDefined();
        plans.set(id, copy.id);
      }
      expect((await room.rows(PLAN)).length, about).toBe(plans.size);
      const [made, theirs] = [model.jobs().filter((id) => !jobs.has(id)).map((id) => model.job(id)), (await room.rows(JOB)).filter(({ id }) => !called(jobs, id))];
      expect(theirs.map(({ plan }) => called(plans, plan)).sort(), about).toEqual(made.map(({ plan }) => plan).sort());
      for (const job of made) jobs.set(job.id, theirs.find(({ plan }) => called(plans, plan) === job.plan)!.id);
      for (const { code } of places.machines) {
        const fresh = model.readings(code).filter(({ id }) => !readings.has(id)).sort((a, b) => (a.id < b.id ? -1 : 1));
        const found = (await room.readings(code)).filter(({ id }) => !called(readings, id)).sort((a, b) => a.entry - b.entry);
        expect(found.length, `${about}: readings of ${code}`).toBe(fresh.length);
        for (const [i, { id }] of fresh.entries()) readings.set(id, found[i].id);
      }
    };

    /** What both hold about meters, runs and days, in the words of the model. */
    const inModel = (workshop: Workshop) => ({
      machines: places.machines.map(({ code }) => {
        const newest = workshop.readings(code).at(-1);
        return { code, value: size(newest?.value), run: size(newest?.run), on: newest?.day ?? null };
      }),
      readings: places.machines.flatMap(({ code }) => workshop.readings(code).map(({ id, day, value, run, carried, newMeter, job }) => ({ id, day, value: Number(value), run: Number(run), carried: Number(carried), newMeter, job }))),
      plans: workshop.plans().map((id) => workshop.plan(id)).map(({ id, nextDue, nextDueAt, lastDone }) => ({ id, nextDue, nextDueAt: size(nextDueAt), lastDone })),
      jobs: workshop.jobs().map((id) => workshop.job(id)).map(({ id, status, due, dueAt, overdue, plannedFor, doneOn, cancelledWhenDue, skippedOn, skippedAt, reading }) => ({
        id, status, due, dueAt: size(dueAt), overdue, plannedFor: plannedFor ?? 'any', doneOn, cancelledWhenDue: cancelledWhenDue ?? false, skippedOn, skippedAt: size(skippedAt), reading: size(reading),
      })),
    });
    const inApp = async (): Promise<ReturnType<typeof inModel>> => {
      const byId = async (object: string) => new Map((await room.rows(object)).map((row) => [row.id as string, row]));
      const [planRows, jobRows] = [await byId(PLAN), await byId(JOB)];
      return {
        machines: await Promise.all(places.machines.map(async ({ code }) => ({ code, ...(await room.shows(code)) }))),
        readings: (await Promise.all(places.machines.map(({ code }) => room.readings(code)))).flat().map(({ id, read_on, value, run, carried_over, new_meter, maintenance_job }) => ({
          id: called(readings, id)!, day: read_on, value, run, carried: carried_over, newMeter: new_meter, job: called(jobs, maintenance_job),
        })),
        plans: model.plans().map((id) => {
          const plan = planRows.get(plans.get(id)!)!;
          return { id, nextDue: dayOf(plan.next_due_on), nextDueAt: size(plan.next_due_run), lastDone: dayOf(plan.last_done_on) };
        }),
        jobs: model.jobs().map((id) => {
          const job = jobRows.get(jobs.get(id)!)!;
          return {
            id, status: job.status.replace('_', ' '), due: dayOf(job.due_on), dueAt: size(job.due_run), overdue: Boolean(job.overdue),
            plannedFor: model.job(id).plannedFor === null ? 'any' : dayOf(job.planned_for)!, doneOn: dayOf(job.done_on), cancelledWhenDue: Boolean(job.cancelled_when_due),
            skippedOn: dayOf(job.skipped_on), skippedAt: size(job.skipped_at), reading: size(job.end_reading),
          };
        }),
      };
    };

    const happened = new Map<string, number>();
    for (const [index, step] of workshopStory({ seed, today: TODAY, days: DAYS, kinds: KINDS, meters: true }).entries()) {
      moment = step.at;
      vi.setSystemTime(moment);
      const answer = await act(step); // before the model, because its steps are named as they are before
      const wanted = playWorkshop(model, step);
      // A plan that has a job already: the model names it in its answer, the app in its refusal.
      const has = step.do === 'make a job now' && wanted.ok && !(wanted as { made?: string[] }).made?.length;
      const about = `step ${index}: ${JSON.stringify(step)}`;
      expect(answer.ok, `${about}: ${JSON.stringify(wanted)}, and the app ${answer.code} ${answer.message}`).toBe(wanted.ok && !has);
      if (!answer.ok) expect(answer.status, about).toBeLessThan(500);
      if (step.do === 'delete a reading' && answer.ok) {
        const left = new Set(places.machines.flatMap(({ code }) => model.readings(code).map(({ id }) => id)));
        for (const id of [...readings.keys()]) if (!left.has(id)) readings.delete(id);
      }
      if (step.do === 'copy a plan' && answer.ok) {
        const left = String((answer.data as Record<string, any>).left_out).split(', ').filter(Boolean).map((one) => /\((.+)\)$/.exec(one)?.[1] ?? one);
        expect(left.sort(), about).toEqual([...(wanted as { leftOut: string[] }).leftOut].sort());
      }
      await meet(about);
      expect(await inApp(), about).toEqual(inModel(model));
      if (answer.ok) happened.set(step.do, (happened.get(step.do) ?? 0) + 1);
    }
    return happened;
  };

  it.each(SEEDS)('seed %i', async (seed) => {
    const happened = await tell(seed);
    console.log(`seed ${seed}`, JSON.stringify(Object.fromEntries(happened)));
    expect(happened.get('enter a reading')).toBeGreaterThan(DAYS / 5);
    expect(happened.get('finish')).toBeGreaterThan(DAYS / 5);
  }, 900_000);
});
