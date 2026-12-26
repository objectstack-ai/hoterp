import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MACHINES } from '../../fixtures/equipment';
import { UNITS, type Role } from '../../fixtures/stock-company';
import { createWorkshop, type Workshop } from '../../oracle/maintenance';
import { furnish, playWorkshop, workplace, workshopStory, type Name, type WorkshopStep } from '../../oracle/maintenance-story';
import { JOB, openPlans, PLAN, T, type Plans } from './bench';

/** How many stories, from which seed and of how many days: `STORIES=10 FROM_SEED=100 STORY_DAYS=365 pnpm vitest run test/equipment/plans/stories.test.ts` tells others. */
const SEEDS = Array.from({ length: Number(process.env.STORIES ?? 2) }, (_, i) => Number(process.env.FROM_SEED ?? 1) + i);
const DAYS = Number(process.env.STORY_DAYS ?? 60);

const ROLE: Record<Name, Role> = { Emil: 'employee', Eva: 'employee', Priya: 'technician', Tom: 'technician', Dana: 'maintenanceManager', Marcus: 'clerk', Sofia: 'manager' };
const UNIT: Record<string, string> = { gallon: UNITS.usGallon };
const unitOf = (item: string, unit?: string | null) => (unit ? UNIT[unit] : item === 'OIL' ? UNITS.litre : UNITS.piece);

/**
 * What this card is about, told as months in a workshop: the check, Make Job Now, plans that change and rest, machines that come, rest and go. What other
 * cards build is written as their buttons do it, whenever the second calculation takes it: Finish, Cancel, Reopen, Start, and what people change on a job.
 */
describe('Stories of plans and their jobs, in the app and in the second calculation', () => {
  const today = T();
  const places = workplace(today);
  let room: Plans;
  /** Who is who. There is one user for a permission set, so somebody else stands for Tom where a plan or a job names him. */
  let users: Record<string, string>;
  beforeAll(async () => {
    room = await openPlans();
    const [stranger] = await room.rows('sys_user', { email: 'employee@example.com' });
    users = { ...room.people, Tom: stranger.id };
    // A story is longer than anybody stays signed in.
    const later = new Date(Date.now() + 1000 * 86_400_000);
    await room.engine.update('sys_session', { expires_at: later }, { multi: true, where: { id: { $ne: null } }, context: { isSystem: true } });
  });
  afterAll(() => room?.close());
  afterEach(() => vi.useRealTimers());
  beforeEach(async () => {
    await room.empty();
    // A machine that the story before entered, or switched off, is not there yet in this one.
    for (const { id, code } of await room.rows('erp_equipment')) if (!(code in MACHINES)) await room.engine.delete('erp_equipment', { where: { id }, context: { isSystem: true } });
    for (const { code, responsible } of places.machines) {
      const [there] = await room.rows('erp_equipment', { code });
      if (there) await room.change('erp_equipment', there.id, { responsible: users[responsible] });
      else room.know(code, (await room.create('maintenanceManager', 'erp_equipment', { code, name: code, responsible: users[responsible] })).id);
    }
  });

  type StoryPlan = (typeof places.plans)[number];
  const planValues = ({ equipment, name, every, unit, countedFrom, firstDue, daysBefore = 0, technician, certificate = false, active = true }: StoryPlan) => ({
    equipment: room.idOf(equipment), name, every, every_unit: unit, counted_from: countedFrom === 'fixed dates' ? 'fixed_dates' : 'when_done', first_due_on: firstDue,
    days_before: daysBefore, technician: technician ? users[technician] : null, certificate_required: certificate, active,
  });

  it.each(SEEDS)('seed %i', async (seed) => {
    let moment = Date.now();
    const workshop: Workshop = createWorkshop({ timeZone: 'UTC', now: () => moment });
    furnish(workshop, places);
    const plans = new Map<string, string>();
    for (const plan of places.plans) {
      const { id } = await room.create('maintenanceManager', PLAN, planValues(plan));
      plans.set(plan.id, id);
      for (const what of plan.steps ?? []) await room.create('maintenanceManager', `${PLAN}_step`, { maintenance_plan: id, what });
      for (const { item, quantity, unit } of plan.parts ?? [])
        await room.create('maintenanceManager', `${PLAN}_part`, { maintenance_plan: id, item: room.idOf(item), quantity: Number(quantity), unit: unitOf(item, unit) });
    }
    /** The job of the app for one of the story. */
    const jobs = new Map<string, string>();
    const planOf = new Map([...plans].map(([name, id]) => [id, name]));
    const nameOf = new Map(Object.entries(users).map(([name, id]) => [id, name]));
    const jobId = (job: string) => ({ id: jobs.get(job)!, plan: plans.get(workshop.job(job).plan ?? '') });

    /** What a step answers in the app, or undefined when it is not of this card. Then what the second calculation has taken is written as the other cards do. */
    const act = async (step: WorkshopStep): Promise<{ ok: boolean; message?: string; made?: { id: string; plan: string | null }[] } | undefined> => {
      const by = ROLE[step.by];
      switch (step.do) {
        case 'check': return { ok: true, made: (await room.check()) as { id: string; plan: string }[] };
        case 'make a job now': {
          const pressed = await room.makeNow(plans.get(step.plan)!, by);
          if (pressed.code === 'PLAN_HAS_JOB') return { ok: true, made: [] }; // the second calculation takes it and answers the job that is there
          if (!pressed.ok) return pressed;
          return { ok: true, made: [await room.one(JOB, pressed.data.id) as any] };
        }
        case 'save a job': {
          const { kind, equipment, plan, what, due, plannedFor, assignedTo, steps = [] } = step.job;
          const saved = await room.call(by, 'POST', `/data/${JOB}`, {
            kind, equipment: room.idOf(equipment), subject: what, due_on: due, planned_for: plannedFor, assigned_to: assignedTo && users[assignedTo], ...(plan ? { plan: plans.get(plan) } : {}),
          });
          if (!saved.ok) return saved;
          for (const one of steps) await room.create(by, `${JOB}_step`, { maintenance_job: saved.data.record.id, what: one });
          return { ok: true, made: [{ id: saved.data.record.id, plan: null }] };
        }
        case 'change a plan': {
          const { equipment: _, ...values } = planValues(step.plan as StoryPlan);
          const id = plans.get(step.plan.id)!;
          const changed = await room.call(by, 'PATCH', `/data/${PLAN}/${id}`, values);
          if (!changed.ok) return changed;
          const old = await room.stepsOf(PLAN, id);
          const steps = step.plan.steps ?? [];
          if (old.map(({ what }) => what).join() !== steps.join()) {
            for (const line of old) await room.call(by, 'DELETE', `/data/${PLAN}_step/${line.id}`);
            for (const what of steps) await room.create(by, `${PLAN}_step`, { maintenance_plan: id, what });
          }
          return { ok: true };
        }
        case 'switch a machine': return room.call(by, 'PATCH', `/data/erp_equipment/${room.idOf(step.equipment)}`, { active: step.active });
        case 'enter a machine': {
          const saved = await room.call(by, 'POST', '/data/erp_equipment', { code: step.equipment, name: step.equipment, responsible: users[step.responsible] });
          if (saved.ok) room.know(step.equipment, saved.data.record.id);
          return saved;
        }
        case 'delete a machine': return room.call(by, 'DELETE', `/data/erp_equipment/${room.idOf(step.equipment)}`);
      }
    };
    /** After the second calculation has taken it. */
    const followOthers = async (step: WorkshopStep, repairs: string[]) => {
      if (!('job' in step) || typeof step.job !== 'string') return;
      const [now, it] = [workshop.job(step.job), jobId(step.job)];
      if (step.do === 'finish') {
        for (const repair of repairs) {
          const { equipment, what, plannedFor, assignedTo } = workshop.job(repair);
          const { id } = await room.asSystem(JOB, { equipment: room.idOf(equipment), subject: what, kind: 'repair', planned_for: plannedFor, assigned_to: assignedTo && users[assignedTo], found_by: it.id });
          await room.asSystem(`${JOB}_step`, workshop.job(repair).steps.map((line, position) => ({ maintenance_job: id, what: line.what, position, copied: true })) as any);
          jobs.set(repair, id);
        }
        await room.finish(it, now.doneOn!);
        await room.asSystem(JOB, { id: it.id, overdue: false, overdue_since: null });
      }
      if (step.do === 'cancel') {
        await room.cancel(it);
        await room.asSystem(JOB, { id: it.id, overdue: false, overdue_since: null });
      }
      if (step.do === 'reopen') {
        await room.asSystem(JOB, { id: it.id, status: now.status.replace(' ', '_'), done_on: null, cancelled_on: null, cancelled_when_due: false, skipped_on: null });
        if (it.plan) await room.workOut(it.plan);
      }
      if (step.do === 'start') await room.asSystem(JOB, { id: it.id, status: 'in_progress', assigned_to: users[now.assignedTo!] });
      if (step.do === 'edit a job')
        await room.asSystem(JOB, { id: it.id, assigned_to: now.assignedTo && users[now.assignedTo], planned_for: now.plannedFor, due_on: now.due });
    };

    const date = (value: unknown) => (value == null ? null : String(value).slice(0, 10));
    const byName = <Row,>(rows: [string, Row][]) => Object.fromEntries(rows.sort(([a], [b]) => (a < b ? -1 : 1)));
    /** Every job and plan, as the app has them and as the second calculation has them. */
    const same = async (told: string) => {
      const storyName = new Map([...jobs].map(([name, id]) => [id, name]));
      const inApp = {
        jobs: byName((await room.rows(JOB)).map((job) => [storyName.get(job.id) ?? job.id, {
          plan: job.plan ? planOf.get(job.plan) : null, equipment: room.codeOf(job.equipment), what: job.subject, kind: job.kind, status: job.status.replace('_', ' '), due: date(job.due_on),
          plannedFor: date(job.planned_for), overdue: job.overdue, sinceThen: job.overdue_since != null, assignedTo: job.assigned_to ? nameOf.get(job.assigned_to) : null,
          certificate: job.certificate_required, doneOn: date(job.done_on), cancelledWhenDue: job.cancelled_when_due,
        }])),
        plans: byName((await room.rows(PLAN)).map((plan) => [planOf.get(plan.id)!, { nextDue: date(plan.next_due_on), lastDone: date(plan.last_done_on) }])),
      };
      expect(inApp, told).toEqual({
        jobs: byName(workshop.jobs().map((id) => {
          const job = workshop.job(id);
          return [id, {
            plan: job.plan, equipment: job.equipment, what: job.what, kind: job.kind, status: job.status, due: job.due, plannedFor: job.plannedFor, overdue: job.overdue, sinceThen: job.overdue,
            assignedTo: job.assignedTo, certificate: job.certificateRequired, doneOn: job.doneOn, cancelledWhenDue: job.cancelledWhenDue ?? false,
          }];
        })),
        plans: byName(workshop.plans().map((id) => [id, { nextDue: workshop.plan(id).nextDue, lastDone: workshop.plan(id).lastDone }])),
      });
    };

    vi.useFakeTimers({ toFake: ['Date'], now: moment });
    const story = workshopStory({ seed, today, days: DAYS, kinds: { faults: false, standstills: false, parts: false, 'extra steps': false } });
    let made = 0;
    for (const [i, step] of story.entries()) {
      const told = `step ${i}, ${JSON.stringify(step)}`;
      vi.setSystemTime((moment = step.at));
      const inApp = await act(step);
      const expected = playWorkshop(workshop, step);
      const theirs = (expected.ok && 'made' in expected && expected.made) || [];
      if (!inApp) {
        if (!expected.ok) continue;
        await followOthers(step, 'repair' in expected && expected.repair ? [expected.repair as string] : []);
      } else {
        expect(inApp.ok, `${told}: ${inApp.message}. The second calculation says ${JSON.stringify(expected)}`).toBe(expected.ok);
        const ours = inApp.made ?? [];
        expect(ours.length, told).toBe(theirs.length);
        for (const id of theirs) {
          const { plan, steps, parts } = workshop.job(id);
          const mine = ours.find((job) => (job.plan ? planOf.get(job.plan) : null) === plan)!;
          expect(mine, `${told}: ${plan} has no job`).toBeDefined();
          jobs.set(id, mine.id);
          expect((await room.stepsOf(JOB, mine.id)).map(({ what }) => what), told).toEqual(steps.map(({ what }) => what));
          if (plan) expect((await room.partsOf(JOB, mine.id)).map(({ item, quantity, unit }) => [room.codeOf(item), Number(quantity), unit]), told)
            .toEqual(parts.map(({ item, quantity, unit }) => [item, Number(quantity), unitOf(item, unit)]));
          made++;
        }
      }
      await same(told);
    }
    expect(made).toBeGreaterThan(DAYS / 5);
  }, 600_000);
});
