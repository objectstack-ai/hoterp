/** Points of rules 151 to 174 that no worked example reaches, and the calendar that they count with. */
import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, addTime, dayAt, MINUTE, momentAt } from './calendar';
import type { Cause, JobPatch, Plan, Workshop } from './maintenance';
import {
  at, begin, bringBack, cancelled, changePlan, check, checkAndDo, CLERK, clockNow, DANA, done, EMPLOYEE, issue, madeBy, makeNow, nextDue, NOON, noticesTo, OK,
  plan, PRIYA, refusedBy, report, setClock, stock, T, TECHNICIAN, tryPlan, workshop,
} from './maintenance-bench';
import { amiss, amissAfterCheck, rewritten, workshopBooksOf, type WorkshopBooks } from './maintenance-holds';

beforeEach(() => begin());

const FIXED = { countedFrom: 'fixed dates' } as const;
const HOUR = 60 * MINUTE;
const rest = (code = 'LIFT', active = false) => workshop.saveEquipment({ code, responsible: 'Dana', active });
const enter = (equipment: string, from: number, to?: number, cause: Cause = 'other') => workshop.enterStandstill({ equipment, from, to, cause });
const stops = (equipment: string, since: number) => expect(workshop.standsStill(equipment, { cause: 'breakdown', since })).toEqual(OK);
const byHand = (more = {}) => madeBy(workshop.saveJob({ kind: 'maintenance', equipment: 'LIFT', what: 'Look', ...more }));
const FIXED_IT = { workDone: 'New part' };

describe('the calendar', () => {
  it('counts days as everybody does, over leap years and centuries', () => {
    const start = Date.UTC(1895, 0, 1);
    for (let n = 0; n < 200_000; n += 97) expect(addDays('1895-01-01', n)).toBe(new Date(start + n * 24 * HOUR).toISOString().slice(0, 10));
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29');
    expect(addDays('2027-01-01', -366)).toBe('2025-12-31');
  });

  it.each([
    ['2026-01-31', 1, 'months', '2026-02-28'],
    ['2023-12-31', 2, 'months', '2024-02-29'],
    ['2026-08-31', 1, 'months', '2026-09-30'],
    ['2026-11-30', 3, 'months', '2027-02-28'],
    ['2026-12-15', 1, 'months', '2027-01-15'],
    ['2026-01-15', 23, 'months', '2027-12-15'],
    ['2024-02-29', 4, 'years', '2028-02-29'],
    ['2024-02-29', 1, 'years', '2025-02-28'],
    ['2096-02-29', 4, 'years', '2100-02-28'],
    ['2026-12-23', 999, 'years', '3025-12-23'],
    ['2026-12-23', 2, 'weeks', '2027-01-06'],
  ] as const)('rule 158: %s and %i %s', (day, count, unit, expected) => {
    expect(addTime(day, count, unit)).toBe(expected);
  });

  it('refuses what is not a day', () => {
    for (const day of ['2026-02-29', '2026-13-01', '2026-00-10', '2026-04-31', '26-01-01']) expect(() => addDays(day, 1)).toThrow('Not a day');
  });

  it('knows the clock on the wall, also when it is changed', () => {
    const utc = (text: string) => Date.parse(`${text}:00Z`);
    expect(momentAt('2026-06-10', '08:00', 'UTC')).toBe(utc('2026-06-10T08:00'));
    expect(momentAt('2026-03-29', '01:59', 'Europe/Berlin')).toBe(utc('2026-03-29T00:59'));
    expect(momentAt('2026-03-29', '03:00', 'Europe/Berlin')).toBe(utc('2026-03-29T01:00'));
    // This time is left out, and that one comes twice.
    expect(momentAt('2026-03-29', '02:30', 'Europe/Berlin')).toBe(utc('2026-03-29T01:30'));
    expect(momentAt('2026-10-25', '02:30', 'Europe/Berlin')).toBe(utc('2026-10-25T00:30'));
    expect(momentAt('2026-10-25', '03:00', 'Europe/Berlin')).toBe(utc('2026-10-25T02:00'));
    expect(momentAt('2026-04-05', '03:00', 'Pacific/Auckland')).toBe(utc('2026-04-04T15:00'));
    expect(dayAt(utc('2026-07-01T03:59'), 'America/New_York')).toBe('2026-06-30');
    expect(dayAt(utc('2026-07-01T04:00'), 'America/New_York')).toBe('2026-07-01');
    expect(dayAt(utc('2026-01-01T04:59'), 'America/New_York')).toBe('2025-12-31');
  });
});

describe('when something is due', () => {
  /** What somebody would write into a calendar on the wall for 2026, when each job is done on the day it is planned for. */
  it('a year of plans gives the jobs of the hand-kept calendar', () => {
    setClock(at('2026-01-01', '06:00'));
    plan('month end', '1 months', '2026-01-31', FIXED);
    plan('quarter', '3 months', '2026-02-15', { daysBefore: 10 });
    plan('five weeks', '5 weeks', '2026-01-05');
    plan('100 days', '100 days', '2026-01-10', FIXED);
    plan('inspection', '1 years', '2025-06-20', { ...FIXED, daysBefore: 30 });
    const found: Record<string, string[]> = {};
    for (let day = '2026-01-01'; day <= '2026-12-31'; day = addDays(day, 1)) {
      setClock(at(day, '06:00'));
      check();
      for (const id of workshop.jobs()) {
        const { status, plannedFor, plan, due } = workshop.job(id);
        if (status !== 'open' || plannedFor !== day) continue;
        (found[plan!] ??= []).push(due!.slice(5));
        done(id, day);
      }
    }
    expect(found).toEqual({
      'month end': ['01-31', '02-28', '03-31', '04-30', '05-31', '06-30', '07-31', '08-31', '09-30', '10-31', '11-30', '12-31'],
      quarter: ['02-15', '05-15', '08-15', '11-15'],
      'five weeks': ['01-05', '02-09', '03-16', '04-20', '05-25', '06-29', '08-03', '09-07', '10-12', '11-16', '12-21'],
      '100 days': ['01-10', '04-20', '07-29', '11-06'],
      // That of 2025 was missed and is done on the first day; the date of 2026 is the next one.
      inspection: ['06-20', '06-20'],
    });
  });

  it('rule 159: today is the day in the organization, not in Greenwich', () => {
    begin('Pacific/Auckland');
    plan('P', '30 days', '2026-06-02');
    setClock(at('2026-06-01', '23:59'));
    expect(check()).toEqual([]);
    setClock(at('2026-06-02', '00:00'));
    expect(new Date(clockNow()).toISOString().slice(0, 10)).toBe('2026-06-01');
    expect(workshop.job(check()[0])).toMatchObject({ due: '2026-06-02', plannedFor: '2026-06-02', overdue: false });
    setClock(at('2026-06-03', '00:00'));
    check();
    expect(workshop.job('J000001').overdue).toBe(true);
    done('J000001');
    expect(nextDue('P')).toBe('2026-07-03');
  });

  it('rule 159: a job takes the plan over as it is, and later changes do not reach it', () => {
    plan('P', '30 days', T(3), { daysBefore: 3, technician: 'Priya', steps: ['A'], parts: [{ item: 'BELT', quantity: '1.0' }] });
    const [id] = check();
    changePlan('P', { name: 'Other', technician: undefined, steps: ['B', 'C'], parts: [], firstDue: T(9) });
    expect(workshop.job(id)).toMatchObject({
      kind: 'maintenance', equipment: 'LIFT', what: 'Service P', due: T(3), plannedFor: T(3), assignedTo: 'Priya', status: 'open', steps: [{ what: 'A', result: null }],
      parts: [{ item: 'BELT', quantity: '1', asked: null }],
    });
    expect(workshop.plan('P')).toMatchObject({ nextDue: T(9), unfinished: id, lastDone: null });
  });

  it('rule 159: Make Job Now makes one whatever is due, and names the one that is there', () => {
    plan('P', '30 days', T(60));
    const id = makeNow('P');
    expect(workshop.job(id)).toMatchObject({ due: T(60), plannedFor: T(60) });
    expect(workshop.makeJobNow('P')).toEqual({ ok: true, made: [], there: [id] });
    changePlan('P', { active: false });
    expect(workshop.makeJobNow('P')).toEqual(refusedBy(159));
    plan('Q', '30 days', T(), { equipment: 'VAN' });
    rest('VAN');
    expect(workshop.makeJobNow('Q')).toEqual(refusedBy(151));
  });

  it('rule 156: fixed dates are counted from the first one as the plan has it now', () => {
    plan('P', '1 months', '2026-01-10', FIXED);
    checkAndDo('2026-01-10');
    changePlan('P', { firstDue: '2026-03-31' });
    expect(nextDue('P')).toBe('2026-03-31');
    changePlan('P', { firstDue: '2025-12-31' });
    expect(nextDue('P')).toBe('2026-01-31');
    changePlan('P', { countedFrom: 'when it was done' });
    expect(nextDue('P')).toBe('2026-02-10');
  });

  it('rule 156: a job cancelled before it was due is passed over, and the one done before it counts', () => {
    plan('P', '30 days', T(-20));
    checkAndDo(T(-60));
    checkAndDo(T(-20));
    cancelled(makeNow('P'));
    expect(workshop.plan('P')).toMatchObject({ nextDue: T(10), lastDone: T(-20) });
  });

  it('rule 157: a cancelled job that was due moves on *next due* and not *last done on*', () => {
    plan('P', '1 months', T(-3), FIXED);
    checkAndDo(T(-3));
    changePlan('P', { firstDue: T(1), daysBefore: 1 });
    cancelled(check()[0]);
    expect(workshop.plan('P')).toMatchObject({ nextDue: addTime(T(1), 1, 'months'), lastDone: T(-3) });
  });

  it.each<[string, () => unknown]>([
    ['the plan rests', () => changePlan('P', { active: false })],
    ['the plan has become due on another day', () => changePlan('P', { firstDue: T(-60) })],
    ['the plan is made earlier now', () => changePlan('P', { firstDue: T(9), daysBefore: 9 })],
  ])('rule 157: a job is due by the plan as it is when it is cancelled: %s', (_, change) => {
    plan('P', '30 days', T(-1));
    const [id] = check();
    expect(change()).toEqual(OK);
    cancelled(id);
    expect(workshop.job(id)).toMatchObject({ due: T(-1), cancelledOn: T(), cancelledWhenDue: true });
    // T is later than the day on which the job was due.
    expect(nextDue('P')).toBe(T(30));
    changePlan('P', { active: true });
    expect(check()).toEqual([]);
  });

  it.each<[string, Partial<Plan>]>([
    ['became due later', { firstDue: T(1) }],
    ['is not made as early any more', { firstDue: T(3), daysBefore: 2 }],
    ['rests, and is not due', { firstDue: T(3), daysBefore: 2, active: false }],
  ])('rule 157: the *due on* of the job does not count when the plan %s', (_, patch) => {
    plan('P', '30 days', T(-1), { daysBefore: 5 });
    const [id] = check();
    changePlan('P', { daysBefore: 0, ...patch });
    cancelled(id);
    expect(workshop.job(id).cancelledWhenDue).toBe(false);
    expect(nextDue('P')).toBe(patch.firstDue);
    changePlan('P', { active: true });
    setClock(at(patch.firstDue!, '08:00'));
    expect(check()).toHaveLength(1);
  });

  it('rule 157: a job that was made early counts from the date of the plan, when that was made earlier', () => {
    plan('P', '90 days', T(-33));
    done(check()[0], T(-33));
    const id = makeNow('P');
    changePlan('P', { every: 30 });
    cancelled(id);
    expect(workshop.job(id)).toMatchObject({ due: T(57), cancelledWhenDue: true, skippedOn: T() });
    expect(nextDue('P')).toBe(T(30));
  });

  it('rule 157: whether it was due is written down, and a later change of the plan does not alter it', () => {
    plan('P', '30 days', T(-1));
    const [id] = check();
    cancelled(id);
    changePlan('P', { firstDue: T(20) });
    expect(workshop.job(id).cancelledWhenDue).toBe(true);
    expect(nextDue('P')).toBe(T(30));
    expect(workshop.reopenJob(id)).toEqual(OK);
    expect(workshop.job(id)).toMatchObject({ cancelledOn: null, cancelledWhenDue: null, skippedOn: null, reason: null });
    expect(nextDue('P')).toBe(T(20));
  });

  it('rule 155: a whole number from 1 to 999, and at most the interval less one day before', () => {
    const refused = refusedBy(155);
    for (const every of [0, -1, 1.5, 1000]) expect(tryPlan('P', `${every} days`, T())).toEqual(refused);
    expect(workshop.savePlan({ id: 'P', equipment: 'LIFT', name: 'P', every: 1, firstDue: T() })).toEqual(refused);
    expect(tryPlan('P', '999 years', T(), { daysBefore: 999 * 365 - 1 })).toEqual(OK);
    expect(tryPlan('P', '1 years', T(), { daysBefore: 365 })).toEqual(refused);
    expect(tryPlan('P', '3 months', T(), { daysBefore: 83 })).toEqual(OK);
    expect(tryPlan('P', '3 months', T(), { daysBefore: 84 })).toEqual(refused);
    for (const daysBefore of [-1, 0.5]) expect(tryPlan('P', '3 months', T(), { daysBefore })).toEqual(refused);
    const many = (count: number) => Array<string>(count).fill('A');
    expect(tryPlan('P', '1 days', T(), { steps: many(100), parts: many(50).map(() => ({ item: 'BELT', quantity: 1 })) })).toEqual(OK);
    expect(tryPlan('P', '1 days', T(), { steps: many(101) })).toEqual(refusedBy('document'));
    expect(tryPlan('P', '1 days', T(), { parts: many(51).map(() => ({ item: 'BELT', quantity: 1 })) })).toEqual(refusedBy('document'));
  });

  it('a machine has one plan of a name, active or not', () => {
    const named = (id: string, equipment: string) => tryPlan(id, '30 days', T(60), { equipment, name: 'Clean' });
    expect([named('P', 'LIFT'), named('Q', 'SAW')]).toEqual([OK, OK]);
    changePlan('P', { active: false });
    expect(named('R', 'LIFT')).toEqual(refusedBy('document'));
    // The plan itself is saved again.
    expect(changePlan('P', { active: true })).toEqual(OK);
    plan('R', '30 days', T(60));
    expect(changePlan('R', { name: 'Clean' })).toEqual(refusedBy('document'));
  });

  it('rule 161: a plan with jobs is not deleted, and no plan moves to another machine', () => {
    plan('P', '30 days', T(60));
    plan('Q', '30 days', T(60));
    expect(changePlan('P', { equipment: 'VAN' })).toEqual(refusedBy('document'));
    cancelled(makeNow('P'));
    expect(workshop.deletePlan('P')).toEqual(refusedBy(161));
    expect(workshop.deletePlan('Q')).toEqual(OK);
    expect(workshop.plans()).toEqual(['P']);
  });

  it('rule 160: a job without a plan is overdue by the date somebody entered, and by none without', () => {
    const [late, open] = [byHand({ due: T(-1) }), byHand()];
    expect(workshop.job(late).overdue).toBe(false);
    check();
    expect([late, open].map((id) => workshop.job(id).overdue)).toEqual([true, false]);
    workshop.editJob(late, { due: T() });
    check();
    expect(workshop.job(late).overdue).toBe(false);
    // One that is closed is not overdue, from that moment on.
    const [done_, dropped] = [byHand({ due: T(-1) }), byHand({ due: T(-1) })];
    check();
    done(done_);
    cancelled(dropped);
    expect([done_, dropped].map((id) => workshop.job(id).overdue)).toEqual([false, false]);
  });

  it('a job of a plan keeps its *due on* whoever writes to it', () => {
    plan('P', '30 days', T());
    const [id] = check();
    expect(workshop.editJob(id, { due: T(5), plannedFor: T(2) })).toEqual(OK);
    expect(workshop.job(id)).toMatchObject({ due: T(), plannedFor: T(2) });
  });
});

describe('a machine that rests', () => {
  it('may rest from the beginning, and begins no standstill then, but may have had one', () => {
    expect(workshop.saveEquipment({ code: 'OLD', responsible: 'Dana', active: false })).toEqual(OK);
    expect(workshop.standsStill('OLD', { cause: 'other' })).toEqual(refusedBy(151));
    expect(enter('OLD', NOON - HOUR)).toEqual(refusedBy(151));
    expect(enter('OLD', NOON - HOUR, NOON)).toEqual(OK);
  });

  it('rule 151: only becoming inactive asks for unfinished jobs and ends the standstill', () => {
    report('LIFT', NOON - HOUR);
    expect(workshop.saveEquipment({ code: 'LIFT', responsible: 'Priya' })).toEqual(OK);
    expect(workshop.equipment('LIFT')).toMatchObject({ code: 'LIFT', responsible: 'Priya', active: true, standingSince: NOON - HOUR });
  });

  it('rule 151: its standstill ends, its plans wait, and stock may still name it', () => {
    stops('LIFT', NOON - 3 * HOUR);
    plan('P', '30 days', T(-90));
    plan('Q', '30 days', T(-10));
    expect(rest()).toEqual(OK);
    expect(workshop.standstills()).toEqual([expect.objectContaining({ to: NOON, hours: '3' })]);
    expect(workshop.equipment('LIFT')).toMatchObject({ active: false, standingSince: null });
    expect(check()).toEqual([]);
    expect(workshop.saveJob({ kind: 'maintenance', equipment: 'LIFT', what: 'Look' })).toEqual(refusedBy(151));
    bringBack([['BELT', 1]], { equipment: 'LIFT' });
    expect(workshop.usedOnEquipment('LIFT')).toEqual({ BELT: '-1' });
    expect(rest('LIFT', true)).toEqual(OK);
    expect(check().map((id) => workshop.job(id).plan)).toEqual(['P', 'Q']);
    expect(check()).toEqual([]);
  });
});

describe('a machine that is deleted', () => {
  const entered = (code = 'PRESS') => expect(workshop.saveEquipment({ code, responsible: 'Dana' })).toEqual(OK);
  const remove = (code = 'PRESS') => workshop.deleteEquipment(code);

  it.each<[string, () => unknown]>([
    ['a job, also a cancelled one', () => cancelled(byHand({ equipment: 'PRESS' }))],
    ['a plan that rests', () => plan('P', '30 days', T(), { equipment: 'PRESS', active: false })],
    ['a standstill that is going on', () => stops('PRESS', NOON)],
    ['a draft', () => workshop.save({ id: 'M', type: 'issue', reason: 'own use', from: 'MAIN', lines: [], equipment: 'PRESS' })],
    ['a movement that was reversed', () => {
      stock(['BELT', 1]);
      workshop.reverse(issue([['BELT', 1]], { equipment: 'PRESS' }), 'back');
    }],
  ])('has nothing that names it, not even %s', (_, name) => {
    entered();
    name();
    expect(remove()).toEqual(refusedBy('document'));
    expect(workshop.machines()).toContain('PRESS');
  });

  it('is not held by what names another one, or by a draft that is gone', () => {
    entered();
    report('LIFT', NOON);
    plan('P', '30 days', T());
    workshop.save({ id: 'M', type: 'issue', reason: 'own use', from: 'MAIN', lines: [], equipment: 'PRESS' });
    workshop.deleteMovement('M');
    expect(remove()).toEqual(OK);
    expect(() => remove()).toThrow('PRESS');
  });
});

describe('the steps and parts of a job', () => {
  const steps = (id: string) => workshop.job(id).steps.map(({ step, what }) => [step, what]);

  it('a new step comes last, and the number of a deleted one is not given again', () => {
    const id = byHand({ steps: ['A', 'B'] });
    expect([workshop.addStep(id, 'C'), workshop.removeStep(id, 3), workshop.removeStep(id, 1), workshop.addStep(id, 'D')]).toEqual([OK, OK, OK, OK]);
    expect(steps(id)).toEqual([[2, 'B'], [4, 'D']]);
    expect(workshop.setStep(id, 4, { what: 'E' })).toEqual(OK);
    expect(steps(id)).toEqual([[2, 'B'], [4, 'E']]);
  });

  it('a step that a person added can still be put in other words after it went into a repair', () => {
    const id = byHand({ steps: ['A'] });
    workshop.setStep(id, 1, { result: 'not OK', note: 'worn' });
    done(id);
    workshop.reopenJob(id);
    expect(workshop.setStep(id, 1, { what: 'B' })).toEqual(OK);
    expect(workshop.removeStep(id, 1)).toEqual(refusedBy('document'));
  });

  it('a step of the plan keeps its words, and takes a result and a note', () => {
    plan('P', '30 days', T(), { steps: ['A'] });
    const [id] = check();
    expect(workshop.setStep(id, 1, { what: 'B', result: 'OK' })).toEqual(OK);
    expect(workshop.job(id).steps[0]).toMatchObject({ what: 'A', result: 'OK', fromSystem: true });
    expect(workshop.setStep(id, 1, { result: 'put right', note: 'loose' })).toEqual(OK);
  });

  it('a done job keeps its steps, and an employee takes none off', () => {
    const id = byHand({ steps: ['A'] });
    expect([workshop.addStep(id, 'B', EMPLOYEE), workshop.removeStep(id, 1, EMPLOYEE)]).toEqual([refusedBy('role'), refusedBy('role')]);
    workshop.setStep(id, 1, { result: 'OK' });
    done(id);
    expect([workshop.addStep(id, 'B'), workshop.removeStep(id, 1)]).toEqual([refusedBy('document'), refusedBy('document')]);
  });
});

describe('finishing and cancelling', () => {
  it('rule 164: not before the job before it, done or cancelled', () => {
    plan('P', '10 days', T(-30));
    checkAndDo(T(-12));
    cancelled(makeNow('P'));
    const id = makeNow('P');
    expect(workshop.finishJob(id, { day: T(-1) })).toEqual(refusedBy(164));
    expect(workshop.finishJob(id, { day: T() })).toEqual(OK);
    // The jobs of another plan, and those without one, do not hold it.
    const free = byHand();
    done(free, T(-300));
    expect(workshop.job(free).doneOn).toBe(T(-300));
  });

  it('rule 164: on the day of the report in the organization', () => {
    begin('America/New_York');
    setClock(at('2026-06-30', '22:00'));
    const id = report('SAW');
    expect(workshop.job(id).faultOn).toBe('2026-06-30');
    setClock(at('2026-07-02', '08:00'));
    expect(workshop.finishJob(id, { day: '2026-06-29', ...FIXED_IT })).toEqual(refusedBy(164));
    expect(workshop.finishJob(id, { day: '2026-06-30', ...FIXED_IT })).toEqual(OK);
  });

  it('rule 164: names all that is missing, and a blank does not count', () => {
    const id = byHand({ kind: 'repair', steps: ['A', 'B', 'C'] });
    workshop.setStep(id, 1, { result: 'put right', note: ' ' });
    workshop.setStep(id, 3, { result: 'not OK' });
    expect(workshop.finishJob(id, { workDone: ' ' })).toEqual(refusedBy(164, {
      missing: ['the note of step 1', 'the result of step 2', 'the note of step 3', 'the work done'],
    }));
  });

  it('rule 161: a certificate is asked for as the plan had it when the job was made', () => {
    plan('without', '30 days', T(-40));
    plan('with', '30 days', T(-40), { certificate: true });
    const [without, with_] = check();
    changePlan('without', { certificate: true });
    changePlan('with', { certificate: false });
    expect([without, with_].map((id) => workshop.job(id).certificateRequired)).toEqual([false, true]);
    done(without, T(-40));
    expect(workshop.finishJob(with_, { day: T(-40) })).toEqual(refusedBy(164, { missing: ['the certificate'] }));
    done(with_, T(-40), { certificate: true });
    expect(check().map((id) => workshop.job(id).certificateRequired)).toEqual([true, false]);
  });

  it('nobody writes the status of a job', () => {
    const id = byHand();
    for (const patch of [{ status: 'done' }, { doneOn: T() }, { overdue: true }]) expect(workshop.editJob(id, patch as JobPatch)).toEqual(refusedBy('role'));
    expect(workshop.job(id)).toMatchObject({ status: 'open', doneOn: null, overdue: false });
  });

  it('a job is finished from open, or started once and then finished once', () => {
    const [open, started] = [byHand(), byHand({ assignedTo: 'Tom' })];
    done(open);
    expect(workshop.startJob(started, {}, PRIYA)).toEqual(OK);
    expect(workshop.job(started)).toMatchObject({ status: 'in progress', assignedTo: 'Tom', startedAt: NOON });
    expect(workshop.job(open).startedAt).toBeNull();
    expect(workshop.startJob(started, {}, PRIYA)).toEqual(refusedBy(163));
    done(started);
    expect(workshop.finishJob(started)).toEqual(refusedBy(164));
    expect(workshop.cancelJob(started, { reason: 'Twice' })).toMatchObject({ ok: false });
    for (const answer of [workshop.setStep(open, 1, { result: 'OK' }), workshop.editJob(open, { what: 'Else' }), workshop.addPart(open, { item: 'BELT', quantity: 1 })]) {
      expect(answer).toMatchObject({ ok: false });
    }
  });

  it('rule 162: a report names the other unfinished repairs of the machine', () => {
    const [first, second] = [report('SAW'), report('SAW')];
    report('LIFT');
    byHand({ equipment: 'SAW' });
    done(second, T(), FIXED_IT);
    expect(workshop.reportFault({ equipment: 'SAW', what: 'It rattles again' }, EMPLOYEE)).toEqual({ ok: true, made: [expect.any(String)], there: [first], wentTo: 'Dana' });
  });

  it('rule 163: Start gives the job to who pressed it when nobody has it', () => {
    const id = byHand();
    workshop.startJob(id, {}, TECHNICIAN);
    expect(workshop.job(id).assignedTo).toBe('Tom');
    expect(noticesTo('assigned')).toEqual([]);
  });

  it('a job saved by hand has what was entered, and nothing else', () => {
    const id = byHand({ due: T(9), plannedFor: T(7), assignedTo: 'Tom', steps: ['A'] });
    expect(workshop.job(id)).toMatchObject({
      kind: 'maintenance', due: T(9), plannedFor: T(7), assignedTo: 'Tom', plan: null, reportedBy: null, faultOn: null, foundBy: null, status: 'open', reason: null,
      doneOn: null, cancelledOn: null, cancelledWhenDue: null, workDone: null, hoursWorked: null, cost: null, steps: [{ step: 1, what: 'A', result: null, note: null, repair: null, fromSystem: false }],
    });
  });

  it('hours worked are above zero with at most 2 decimals', () => {
    const id = byHand();
    for (const hoursWorked of [0, -1, '1.125']) expect(workshop.finishJob(id, { hoursWorked })).toEqual(refusedBy('document'));
    done(id, T(), { hoursWorked: '1.25' });
    expect(workshop.job(id).hoursWorked).toBe('1.25');
  });

  it('rule 165: one repair for all the steps, and for the person responsible when nobody has the job', () => {
    const id = byHand({ steps: ['A', 'B', 'C'] });
    workshop.setStep(id, 1, { result: 'OK', note: 'fine' });
    workshop.setStep(id, 2, { result: 'not OK', note: 'worn' });
    workshop.setStep(id, 3, { result: 'not OK', note: 'loose' });
    const { repair } = workshop.finishJob(id, { day: T(-3) }, TECHNICIAN) as { repair: string };
    expect(workshop.job(repair)).toMatchObject({
      what: 'B', plannedFor: T(), assignedTo: 'Dana', reportedBy: 'Tom', plan: null, due: null, foundBy: id,
      steps: [{ step: 1, what: 'B', note: 'worn', result: null }, { step: 2, what: 'C', note: 'loose', result: null }],
    });
    // It was not made by Report a Fault, so no day of a report holds it. A step of it that is not OK makes the next repair.
    workshop.setStep(repair, 1, { result: 'OK' });
    workshop.setStep(repair, 2, { result: 'not OK' });
    const answer = workshop.finishJob(repair, { day: T(-2), ...FIXED_IT }, PRIYA);
    expect(answer).toMatchObject({ ok: true, repair: expect.any(String) });
    expect(workshop.job((answer as { repair: string }).repair)).toMatchObject({ what: 'C', foundBy: repair });
  });

  it('rule 165: a step goes into a repair once, whatever its result was in between', () => {
    const id = byHand({ steps: ['A'] });
    const finishWith = (result: 'OK' | 'not OK') => {
      workshop.setStep(id, 1, { result, note: 'worn' });
      return workshop.finishJob(id);
    };
    const { repair } = finishWith('not OK') as { repair: string };
    workshop.reopenJob(id);
    expect(finishWith('OK')).toEqual(OK);
    workshop.reopenJob(id);
    expect(finishWith('not OK')).toEqual(OK);
    expect(workshop.job(id).steps[0].repair).toBe(repair);
    expect(workshop.jobs()).toEqual([id, repair]);
  });

  it('rule 166: a reason is needed, and the drafts for the job are named', () => {
    const id = byHand({ parts: [{ item: 'BELT', quantity: 1 }] });
    const draft = madeBy(workshop.askForParts(id, 'MAIN'));
    stock(['OIL', 5]);
    issue([['OIL', 1]], { job: id });
    workshop.save({ id: 'other', type: 'issue', reason: 'own use', from: 'MAIN', lines: [{ item: 'OIL', quantity: 1 }], equipment: 'LIFT' });
    expect(workshop.cancelJob(id, {})).toEqual(refusedBy(166));
    expect(workshop.cancelJob(id, { reason: ' ' })).toEqual(refusedBy(166));
    expect(workshop.cancelJob(id, { reason: 'Sold' })).toEqual({ ok: true, drafts: [draft] });
    expect(workshop.job(id)).toMatchObject({ status: 'cancelled', reason: 'Sold', cancelledOn: T(), cancelledWhenDue: null });
  });

  it('rule 167: in progress again if it had been started, and by the plan as it is now', () => {
    plan('P', '30 days', T(-40));
    const [id] = check();
    workshop.startJob(id);
    done(id, T(-40));
    changePlan('P', { firstDue: T(-50) });
    expect(workshop.reopenJob(id)).toEqual(OK);
    expect(workshop.job(id)).toMatchObject({ status: 'in progress', startedAt: NOON, doneOn: null, due: T(-40) });
    expect(workshop.plan('P')).toMatchObject({ nextDue: T(-50), lastDone: null });
    expect(workshop.reopenJob(id)).toEqual(refusedBy('document'));
  });

  it('rule 167: the repair and the end of the standstill stay', () => {
    const id = byHand({ steps: ['A'] });
    workshop.setStep(id, 1, { result: 'not OK', note: 'worn' });
    stops('LIFT', NOON - HOUR);
    done(id, T(), { runsAgain: true });
    workshop.reopenJob(id);
    expect(workshop.jobs()).toHaveLength(2);
    expect(workshop.equipment('LIFT').standingSince).toBeNull();
  });
});

describe('standstills', () => {
  const only = () => {
    expect(workshop.standstills()).toHaveLength(1);
    return workshop.standstills()[0];
  };

  it('rule 169: one that is going on stays as it is, whoever reports or starts', () => {
    stops('SAW', NOON - HOUR);
    report('SAW', NOON - 2 * HOUR);
    const job = byHand({ equipment: 'SAW' });
    expect(workshop.startJob(job, { stops: true })).toEqual(OK);
    expect(only()).toMatchObject({ from: NOON - HOUR, to: null, cause: 'breakdown', job: null });
  });

  it('rule 170: a time without the yes is refused, whether the machine stands still or runs', () => {
    const id = byHand();
    const answer = { reason: 'Twice', runsAgain: { no: NOON - HOUR } };
    for (const stand of [() => {}, () => stops('LIFT', NOON - 2 * HOUR)]) {
      stand();
      expect(workshop.finishJob(id, answer)).toEqual(refusedBy(170));
      expect(workshop.cancelJob(id, answer)).toEqual(refusedBy(170));
    }
    expect(workshop.job(id).status).toBe('open');
    expect(only().to).toBeNull();
  });

  it('rule 169: a manager who enters one minute as from and to is refused', () => {
    expect(enter('SAW', NOON - HOUR, NOON - HOUR + 59_999)).toEqual(refusedBy(169));
    stops('SAW', NOON - HOUR);
    expect(workshop.correctStandstill(only().id, { to: NOON - HOUR }, DANA)).toEqual(refusedBy(169));
    expect(only().to).toBeNull();
  });

  it('an unfinished job says what its machine says', () => {
    const [first, second] = [byHand(), byHand({ equipment: 'SAW' })];
    const say = () => [first, second].map((id) => workshop.job(id).machineStandsStill);
    stops('LIFT', NOON - HOUR);
    expect(say()).toEqual([true, false]);
    done(first);
    expect(say()).toEqual([false, false]);
    workshop.reopenJob(first);
    expect(say()).toEqual([true, false]);
    workshop.runsAgain('LIFT');
    expect(say()).toEqual([false, false]);
  });

  it('rule 169: Stands Still on a machine that stands still says since when', () => {
    stops('SAW', NOON - HOUR);
    expect(workshop.standsStill('SAW', { cause: 'other' })).toEqual(refusedBy(169, {
      says: 'SAW stands still since 2026-12-23T11:00:00.000Z', overlaps: { from: NOON - HOUR, to: null },
    }));
    expect(only()).toMatchObject({ from: NOON - HOUR, cause: 'breakdown' });
  });

  it('rule 169: a report that would overlap one that ended makes no repair', () => {
    expect(enter('SAW', NOON - 3 * HOUR, NOON - 2 * HOUR)).toEqual(OK);
    const answer = workshop.reportFault({ equipment: 'SAW', what: 'It smokes', standsStillSince: NOON - 2 * HOUR - MINUTE }, EMPLOYEE);
    expect(answer).toEqual(refusedBy(169, { overlaps: { from: NOON - 3 * HOUR, to: NOON - 2 * HOUR } }));
    expect(workshop.jobs()).toEqual([]);
    expect(workshop.workshopNotices()).toEqual([]);
    const id = report('SAW', NOON - 2 * HOUR);
    expect(workshop.standstills()[1]).toMatchObject({ from: NOON - 2 * HOUR, cause: 'breakdown', job: id });
    // On another machine nothing overlaps.
    expect(enter('VAN', NOON - 3 * HOUR, NOON)).toEqual(OK);
  });

  it('rule 162: a time without the yes is refused, also when the machine stands still already', () => {
    stops('SAW', NOON - HOUR);
    const answer = workshop.reportFault({ equipment: 'SAW', what: 'It smokes', standsStill: false, standsStillSince: NOON - HOUR }, EMPLOYEE);
    expect(answer).toEqual(refusedBy(162));
    expect(workshop.jobs()).toEqual([]);
  });

  it('rule 162: a report that says yes and no time means now', () => {
    setClock(NOON + 42_000);
    const id = madeBy(workshop.reportFault({ equipment: 'SAW', what: 'It smokes', standsStill: true }, EMPLOYEE));
    expect(only()).toMatchObject({ from: NOON, to: null, cause: 'breakdown', job: id });
  });

  it('rule 169: Start stops the machine for maintenance', () => {
    const id = byHand();
    workshop.startJob(id, { stops: true });
    expect(only()).toMatchObject({ equipment: 'LIFT', from: NOON, cause: 'maintenance', job: id });
    workshop.startJob(byHand({ equipment: 'SAW' }));
    only();
    workshop.enterStandstill({ equipment: 'SAW', from: NOON - HOUR, cause: 'other', job: id });
    expect(workshop.standstills()[1].job).toBe(id);
  });

  it('rule 169: kept to the minute, and not later than now', () => {
    setClock(NOON + 42_000);
    expect(enter('SAW', NOON - HOUR + 59_999, NOON - 1)).toEqual(OK);
    expect(only()).toMatchObject({ from: NOON - HOUR, to: NOON - MINUTE, hours: '0.98' });
    for (const [from, to] of [[NOON, NOON + MINUTE], [NOON + MINUTE, undefined]] as const) expect(enter('SAW', from, to)).toEqual(refusedBy(169));
    expect(workshop.standsStill('SAW', { cause: 'other', since: NOON + MINUTE })).toEqual(refusedBy(169));
    expect(workshop.standsStill('SAW', { cause: 'other' })).toEqual(OK);
    expect(workshop.runsAgain('SAW', { since: NOON + MINUTE })).toEqual(refusedBy(169));
    expect(workshop.runsAgain('SAW', { since: NOON - MINUTE })).toEqual(refusedBy(169));
  });

  it.each([
    ['Runs Again', (on: Workshop) => on.runsAgain('LIFT')],
    ['Finish', (on: Workshop) => on.finishJob('J000001', { runsAgain: true })],
    ['Cancel', (on: Workshop) => on.cancelJob('J000001', { reason: 'Wrong machine', runsAgain: true })],
    ['the machine that goes to rest', (on: Workshop) => (on.cancelJob('J000001', { reason: 'Wrong machine' }), on.saveEquipment({ code: 'LIFT', responsible: 'Dana', active: false }))],
  ])('rule 169: one that %s ends in the minute it began is deleted', (_, end) => {
    byHand();
    stops('LIFT', NOON);
    setClock(NOON + 59_000);
    expect(end(workshop)).toMatchObject(OK);
    expect(workshop.standstills()).toEqual([]);
  });

  it('rule 170: for an earlier day the moment has to be entered, and saying nothing leaves the machine standing', () => {
    stops('LIFT', NOON - 30 * HOUR);
    const [first, second] = [byHand(), byHand()];
    expect(workshop.finishJob(first, { day: T(-1), runsAgain: true })).toEqual(refusedBy(170));
    expect(workshop.finishJob(first, { day: T(-1), runsAgain: NOON - 31 * HOUR })).toEqual(refusedBy(169));
    expect(workshop.job(first).status).toBe('open');
    done(first, T(-1));
    expect(only().to).toBeNull();
    done(second, T(-1), { runsAgain: NOON - 20 * HOUR });
    expect(only()).toMatchObject({ to: NOON - 20 * HOUR, hours: '10' });
    // The machine runs: the answer to a question that is not asked ends nothing.
    done(byHand(), T(-1), { runsAgain: true });
    expect(workshop.runsAgain('LIFT')).toEqual(refusedBy(170));
  });

  it('rule 170: a manager corrects times and cause, within rule 169', () => {
    enter('SAW', NOON - 5 * HOUR, NOON - 4 * HOUR);
    enter('SAW', NOON - 3 * HOUR, NOON - 2 * HOUR);
    const [first] = workshop.standstills();
    const correct = (patch: { from?: number; to?: number; cause?: Cause }) => workshop.correctStandstill(first.id, patch, DANA);
    expect(correct({ to: NOON - 3 * HOUR })).toEqual(OK);
    expect(correct({ to: NOON - 3 * HOUR + MINUTE })).toEqual(refusedBy(169));
    expect(correct({ to: first.from })).toEqual(refusedBy(169));
    expect(correct({ from: NOON - 6 * HOUR, cause: 'breakdown' })).toEqual(OK);
    expect(workshop.standstills()[0]).toMatchObject({ from: NOON - 6 * HOUR, to: NOON - 3 * HOUR, hours: '3', cause: 'breakdown' });
    expect(workshop.deleteStandstill(first.id, DANA)).toEqual(OK);
    expect(workshop.standstills()).toHaveLength(1);
  });

  it('rule 171: one that is going on has the hours of the last check', () => {
    stops('SAW', NOON - 100 * MINUTE);
    expect(only().hours).toBeNull();
    check();
    expect(only().hours).toBe('1.67');
    setClock(NOON + 20 * MINUTE);
    expect(only().hours).toBe('1.67');
    expect(workshop.standstillsByMonth()).toEqual([{ equipment: 'SAW', month: '2026-12', hours: '1.67', breakdowns: 1 }]);
    workshop.runsAgain('SAW');
    expect(only().hours).toBe('2');
  });

  it('rule 171: the month is the one in the organization, and a night on which the clocks change has its real hours', () => {
    begin('America/New_York');
    enter('SAW', at('2026-06-30', '23:30'), at('2026-07-02', '01:30'));
    enter('SAW', at('2026-03-07', '20:00'), at('2026-03-08', '08:00'));
    enter('SAW', at('2026-10-31', '20:00'), at('2026-11-01', '08:00'), 'breakdown');
    expect(workshop.standstillsByMonth()).toEqual([
      { equipment: 'SAW', month: '2026-03', hours: '11', breakdowns: 0 },
      { equipment: 'SAW', month: '2026-06', hours: '26', breakdowns: 0 },
      { equipment: 'SAW', month: '2026-10', hours: '13', breakdowns: 1 },
    ]);
  });
});

describe('parts', () => {
  const asked = (id: string) => workshop.job(id).parts.map(({ asked }) => asked?.movement ?? null);

  it('rule 172: a part asked for stays as it is, until its line is gone or its issue taken back', () => {
    stock(['BELT', 9], ['FILTER', 9]);
    const id = byHand({ parts: [{ item: 'BELT', quantity: 1 }, { item: 'FILTER', quantity: 2 }] });
    const change = (part: number) => workshop.changePart(id, part, { item: 'BELT', quantity: 3 });
    const draft = madeBy(workshop.askForParts(id, 'MAIN'));
    expect([change(1), workshop.removePart(id, 1)]).toEqual([refusedBy(172), refusedBy(172)]);

    const { status: _, reverses: __, equipment: ___, lines, ...head } = workshop.movement(draft);
    workshop.save({ ...head, job: id, lines: lines.slice(1) });
    expect(asked(id)).toEqual([null, draft]);
    expect(change(1)).toEqual(OK);
    expect(workshop.post(draft)).toEqual(OK);
    const again = madeBy(workshop.askForParts(id, 'MAIN'));
    expect(workshop.movement(again).lines).toEqual([expect.objectContaining({ item: 'BELT', quantity: '3' })]);
    expect(workshop.reverse(draft, 'back')).toEqual(OK);
    expect(asked(id)).toEqual([again, null]);
    expect(workshop.removePart(id, 2)).toEqual(OK);
    expect(workshop.usedOnJob(id)).toEqual({});
  });

  it('rule 172: a draft that names another job by now, or is no issue any more, leaves the part free until it is pointed back', () => {
    const id = byHand({ parts: [{ item: 'BELT', quantity: 1 }] });
    const other = byHand();
    const draft = madeBy(workshop.askForParts(id, 'MAIN'));
    const { status: _, reverses: __, equipment: ___, ...issued } = workshop.movement(draft);
    const pointed = [{ job: other }, { job: undefined }, { type: 'transfer', reason: undefined, to: 'SHOP', job: undefined }] as const;
    for (const change of pointed) {
      expect(workshop.save({ ...issued, ...change })).toEqual(OK);
      expect(asked(id)).toEqual([null]);
      expect(workshop.save({ ...issued, job: id })).toEqual(OK);
      expect(asked(id)).toEqual([draft]);
    }
    workshop.save({ ...issued, job: other });
    const again = madeBy(workshop.askForParts(id, 'MAIN'));
    workshop.save({ ...issued, job: id });
    // The first draft is like one made by hand by now.
    expect(asked(id)).toEqual([again]);
    expect(workshop.deleteMovement(draft)).toEqual(OK);
    expect(asked(id)).toEqual([again]);
  });

  it('rule 168: the cost of outside work is below a trillion', () => {
    const id = byHand();
    expect(workshop.enterCost(id, '1000000000000')).toEqual(refusedBy(168));
    expect(workshop.enterCost(id, '999999999999.99')).toEqual(OK);
  });

  it('rule 172: one line for each part, in its own unit', () => {
    const id = byHand({ parts: [{ item: 'OIL', quantity: '0.5', unit: 'US gallon' }, { item: 'OIL', quantity: '0.5' }] });
    workshop.addPart(id, { item: 'BELT', quantity: 1 });
    expect(workshop.job(id).parts.map(({ part }) => part)).toEqual([1, 2, 3]);
    const { lines, reason, type, from } = workshop.movement(madeBy(workshop.askForParts(id, 'SHOP')));
    expect({ type, reason, from }).toEqual({ type: 'issue', reason: 'own use', from: 'SHOP' });
    expect(lines.map(({ line, item, quantity, unit }) => [line, item, quantity, unit])).toEqual([
      [1, 'OIL', '0.5', 'US gallon'], [2, 'OIL', '0.5', undefined], [3, 'BELT', '1', undefined],
    ]);
  });

  it('rule 172: only while the job is unfinished, and a draft that is deleted later frees the part of a done job', () => {
    const id = byHand({ parts: [{ item: 'BELT', quantity: 1 }] });
    const draft = madeBy(workshop.askForParts(id, 'MAIN'));
    done(id);
    expect(workshop.askForParts(id, 'MAIN')).toEqual(refusedBy(172));
    expect(asked(id)).toEqual([draft]);
    workshop.deleteMovement(draft);
    expect(asked(id)).toEqual([null]);
    stock(['BELT', 1]);
    expect(workshop.deleteMovement('movement 1')).toEqual(refusedBy(8));
  });

  it('a part is a stock item with a quantity by rule 1', () => {
    workshop.saveItem({ code: 'HELP', unit: 'hour', decimals: 2, kind: 'service' });
    const id = byHand();
    for (const quantity of [0, -1, '0.000001']) expect(workshop.addPart(id, { item: 'BELT', quantity })).toEqual(refusedBy(1));
    expect(workshop.addPart(id, { item: 'HELP', quantity: 1 })).toEqual(refusedBy('document'));
    // Rule 2 waits for the posting.
    expect(workshop.addPart(id, { item: 'BELT', quantity: '0.5' })).toEqual(OK);
    expect(workshop.post(madeBy(workshop.askForParts(id, 'MAIN')))).toEqual(refusedBy(2));
  });

  it('rule 173: a job in any state, by job and by machine, without what was taken back', () => {
    stock(['BELT', 20], ['OIL', 20]);
    const [closed, other] = [byHand(), byHand()];
    done(closed);
    issue([['BELT', 3], ['BELT', 1], ['OIL', '0.5']], { job: closed });
    issue([['BELT', 2]], { job: other });
    issue([['OIL', 1]], { equipment: 'LIFT' });
    const back = bringBack([['BELT', 1]], { job: closed });
    expect(workshop.usedOnJob(closed)).toEqual({ BELT: '3', OIL: '0.5' });
    expect(workshop.usedOnEquipment('LIFT')).toEqual({ BELT: '5', OIL: '1.5' });
    workshop.reverse(back, 'back again');
    expect(workshop.usedOnJob(closed)).toEqual({ BELT: '4', OIL: '0.5' });
    expect(workshop.usedOnEquipment('SAW')).toEqual({});
    expect(workshop.movement('back again')).toMatchObject({ equipment: null, job: null });
  });

  it.each([
    ['issue', 'sample'], ['issue', 'scrap'], ['issue', 'used in making'], ['receipt', 'made'], ['receipt', 'found'],
  ] as const)('rule 173: an %s with the reason *%s* names no machine', (type, reason) => {
    const place = type === 'issue' ? { from: 'MAIN' } : { to: 'MAIN' };
    workshop.save({ id: 'M', type, reason, ...place, lines: [], equipment: 'SAW', job: byHand() });
    expect(workshop.movement('M')).toMatchObject({ equipment: null, job: null });
  });
});

describe('notices', () => {
  it('rule 174: whoever is given a job is told, unless they did it themselves', () => {
    const id = madeBy(workshop.saveJob({ kind: 'maintenance', equipment: 'LIFT', what: 'Look', assignedTo: 'Priya' }, PRIYA));
    expect(noticesTo('assigned')).toEqual([]);
    workshop.editJob(id, { assignedTo: 'Tom' }, PRIYA);
    expect(noticesTo('assigned')).toEqual(['Tom']);
    workshop.editJob(id, { plannedFor: T(3) }, PRIYA);
    workshop.editJob(id, { assignedTo: 'Priya' }, PRIYA);
    expect(noticesTo('assigned')).toEqual(['Tom']);
  });

  it('rule 174: who reported a fault is told when it is cancelled, and nobody of a job without a reporter', () => {
    cancelled(report('SAW'));
    cancelled(byHand());
    done(byHand());
    expect([noticesTo('cancelled'), noticesTo('done')]).toEqual([['Emil'], []]);
  });

  it('rule 174: who reported a fault is told that it is done again after a Reopen, as the first news was taken back', () => {
    const id = report('SAW');
    done(id, T(), FIXED_IT);
    workshop.reopenJob(id);
    done(id);
    expect(noticesTo('done')).toEqual(['Emil', 'Emil']);
  });

  it('rule 174: one notice for one person, and another one when it becomes overdue again', () => {
    plan('P', '30 days', T(-1));
    const [id] = check();
    expect(noticesTo('overdue')).toEqual(['Dana']);
    check();
    done(id);
    workshop.reopenJob(id);
    check();
    expect(noticesTo('overdue')).toEqual(['Dana', 'Dana']);
  });
});

describe('what must hold', () => {
  /** A workshop with a bit of everything, and nothing amiss. */
  const lived = (): WorkshopBooks => {
    stock(['BELT', 9]);
    plan('P', '30 days', T(-70), { steps: ['A', 'B'], parts: [{ item: 'BELT', quantity: 1 }] });
    plan('F', '1 months', T(-40), { ...FIXED, equipment: 'VAN' });
    const [first, fixed] = check();
    workshop.setStep(first, 1, { result: 'OK' });
    workshop.setStep(first, 2, { result: 'not OK', note: 'worn' });
    done(first, T(-35));
    done(fixed, T(-20));
    for (const id of check()) cancelled(id);
    const late = makeNow('P');
    workshop.askForParts(late, 'MAIN');
    issue([['BELT', 1]], { job: first });
    stops('SAW', NOON - HOUR);
    enter('SAW', NOON - 5 * HOUR, NOON - 4 * HOUR);
    expect(rest('VAN')).toEqual(OK);
    check();
    const books = workshopBooksOf(workshop, clockNow());
    expect([amiss(books), amissAfterCheck(books), rewritten(books, books)]).toEqual([[], [], []]);
    return books;
  };
  const jobOf = (books: WorkshopBooks, wanted: string) => books.jobs.find(({ status, plan, foundBy }) =>
    wanted === 'repair' ? foundBy !== null : status === wanted && plan === 'P')!;

  it.each<[string, (books: WorkshopBooks) => unknown, RegExp]>([
    ['an unfinished job on a machine that rests', (b) => (b.equipment.find(({ code }) => code === 'LIFT')!.active = false), /rule 151: LIFT/],
    ['a standstill of a machine that rests', (b) => (b.equipment.find(({ code }) => code === 'SAW')!.active = false), /rule 151: SAW .* stands still/],
    ['two standstills going on', (b) => (b.standstills[0].to = null), /rule 169: SAW has 2/],
    ['standstills that overlap', (b) => (b.standstills[0].to = NOON - MINUTE), /overlap/],
    ['a standstill that ends before it begins', (b) => (b.standstills[0].to = NOON - 6 * HOUR), /does not end after/],
    ['a standstill of tomorrow', (b) => (b.standstills[1].from = NOON + HOUR), /later than now/],
    ['a standstill with seconds', (b) => (b.standstills[0].to! += 1), /to the minute/],
    ['wrong hours', (b) => (b.standstills[0].hours = '1.01'), /rule 171/],
    ['a machine that stands still without a standstill', (b) => (b.equipment.find(({ code }) => code === 'LIFT')!.standingSince = NOON), /LIFT stands still since/],
    ['an unfinished job that says its machine runs', (b) => b.jobs.push({ ...jobOf(b, 'open'), id: 'J9', number: 9, plan: null, equipment: 'SAW' }), /J9 says that its machine runs/],
    ['an unfinished job that says its machine stands still', (b) => (jobOf(b, 'open').machineStandsStill = true), /says that its machine stands still/],
    ['a done job that says its machine stands still', (b) => (jobOf(b, 'done').machineStandsStill = true), /is done and says that its machine stands still/],
    ['a job of a machine that is gone', (b) => (jobOf(b, 'open').equipment = 'PRESS'), /is for PRESS, which is gone/],
    ['a standstill of a machine that is gone', (b) => (b.standstills[0].equipment = 'PRESS'), /is for PRESS, which is gone/],
    ['a plan of a machine that is gone', (b) => (b.equipment = b.equipment.filter(({ code }) => code !== 'VAN')), /F is for VAN, which is gone/],
    ['two plans of one name', (b) => b.plans.push({ ...b.plans[0], id: 'Z' }), /LIFT has two plans \*Service P\*/],
    ['two unfinished jobs of a plan', (b) => Object.assign(jobOf(b, 'cancelled'), { status: 'open', cancelledOn: null }), /rule 159: P has two/],
    ['a wrong *next due*', (b) => (b.plans[0].nextDue = T(1)), /rule 156: P/],
    ['a wrong *next due* on fixed dates', (b) => (b.plans[1].nextDue = addTime(T(-40), 3, 'months')), /rule 156: F/],
    ['a day that is none of the fixed dates', (b) => (b.plans[1].nextDue = addDays(b.plans[1].nextDue!, 1)), /rule 156: F/],
    ['a wrong *last done on*', (b) => (b.plans[0].lastDone = T()), /P was last done/],
    ['jobs done out of order', (b) => (jobOf(b, 'cancelled').cancelledOn = T(-36)), /rule 164: the jobs of P/],
    ['a done job without a day', (b) => (jobOf(b, 'done').doneOn = null), /is done, done on null/],
    ['a done job of tomorrow', (b) => (jobOf(b, 'done').doneOn = T(1)), /later than today/],
    ['a done job without a result', (b) => (jobOf(b, 'done').steps[0].result = null), /no result/],
    ['a done job without a note', (b) => (jobOf(b, 'done').steps[1].note = null), /no note/],
    ['a done job that is overdue', (b) => (jobOf(b, 'done').overdue = true), /rule 160/],
    ['a done repair without work done', (b) => Object.assign(jobOf(b, 'repair'), { status: 'done', doneOn: T() }), /without work done/],
    ['a repair done before it was reported', (b) => Object.assign(jobOf(b, 'repair'), { status: 'done', doneOn: T(-1), faultOn: T() }), /before it was reported/],
    ['a step that is not OK without a repair', (b) => (jobOf(b, 'done').steps[1].repair = null), /went into no repair/],
    ['a second repair for a step', (b) => b.jobs.push({ ...jobOf(b, 'repair'), id: 'J9', number: 9 }), /J9 is from no step/],
    ['a step in a repair that it is not from', (b) => (jobOf(b, 'repair').foundBy = null), /which is not from/],
    ['a repair for another machine', (b) => (jobOf(b, 'repair').equipment = 'SAW'), /rule 165/],
    ['a job for another machine than its plan', (b) => (b.plans[0].equipment = 'SAW'), /its plan is not/],
    ['a part on a movement that is gone', (b) => (b.movements = b.movements.filter(({ status }) => status !== 'draft')), /rule 172/],
    ['a machine on a purchase', (b) => (b.movements.find(({ reason }) => reason === 'purchase')!.equipment = 'SAW'), /rule 173/],
    ['another machine than the job has', (b) => (b.movements.find(({ status, job }) => status === 'posted' && job !== null)!.equipment = 'SAW'), /rule 173/],
  ])('finds %s', (_, spoil, says) => {
    const books = structuredClone(lived());
    spoil(books);
    expect(amiss(books).filter((one) => says.test(one))).not.toEqual([]);
  });

  it.each<[string, (books: WorkshopBooks) => unknown, RegExp]>([
    ['a plan that is due without a job', (b) => (b.plans[1].nextDue = T(), b.equipment.forEach((one) => (one.active = true))), /rule 159: F/],
    ['a job that is not marked overdue', (b) => (jobOf(b, 'open').due = T(-1)), /rule 160/],
    ['a job that is marked overdue', (b) => (jobOf(b, 'open').overdue = true), /rule 160/],
    ['a standstill whose hours stopped', (b) => (b.now += HOUR), /rule 171/],
  ])('finds after a check %s', (_, spoil, says) => {
    const books = structuredClone(lived());
    spoil(books);
    expect(amissAfterCheck(books).filter((one) => says.test(one))).not.toEqual([]);
  });

  it.each<[string, (books: WorkshopBooks) => unknown]>([
    ['is gone', (b) => b.jobs.shift()],
    ['has another number', (b) => (b.jobs[0].number = 7)],
    ['has another machine', (b) => (b.jobs[0].equipment = 'VAN')],
    ['was done on another day', (b) => (jobOf(b, 'done').doneOn = T(-34))],
    ['was done with another result', (b) => (jobOf(b, 'done').steps[0].result = 'put right')],
    ['has a step that went into another repair', (b) => Object.assign(jobOf(b, 'done'), { status: 'open', doneOn: null }).steps[1].repair = null],
    ['was started at another moment', (b) => (jobOf(b, 'open').startedAt = NOON + MINUTE)],
    ['was never started after all', (b) => (jobOf(b, 'open').startedAt = null)],
    ['asks for a certificate all at once', (b) => (jobOf(b, 'open').certificateRequired = true)],
    ['lost a step of the plan', (b) => jobOf(b, 'open').steps.shift()],
    ['has a step of the plan that is not marked as one', (b) => (jobOf(b, 'open').steps[0].fromSystem = false)],
    ['has a step of the plan in other words', (b) => (jobOf(b, 'open').steps[0].what = 'Z')],
    ['of a plan is due on another day', (b) => (jobOf(b, 'open').due = T(1))],
  ])('finds that a job %s', (_, spoil) => {
    const books = lived();
    jobOf(books, 'open').startedAt = NOON;
    const after = structuredClone(books);
    spoil(after);
    expect(rewritten(books, after)).toHaveLength(1);
  });

  it.each<[string, (steps: WorkshopBooks['jobs'][number]['steps']) => unknown, number]>([
    ['nothing when the repair has them all', () => {}, 0],
    ['one that is left out', (steps) => steps.pop(), 1],
    ['one of two with the same words', (steps) => steps.shift(), 1],
    ['one with another note', (steps) => (steps[2].note = null), 1],
    ['one in other words', (steps) => (steps[2].what = 'C'), 1],
  ])('finds of the steps that went into a repair: %s', (_, spoil, count) => {
    const id = byHand({ steps: ['A', 'A', 'B'] });
    for (const step of [1, 2, 3]) workshop.setStep(id, step, { result: 'not OK', note: 'worn' });
    const before = workshopBooksOf(workshop, clockNow());
    done(id);
    const after = structuredClone(workshopBooksOf(workshop, clockNow()));
    spoil(after.jobs[1].steps);
    expect(rewritten(before, after)).toHaveLength(count);
    expect(rewritten(after, after)).toEqual([]);
  });

  it('finds that a step is gone which a person added and which went into a repair', () => {
    const id = byHand({ steps: ['A'] });
    workshop.setStep(id, 1, { result: 'not OK', note: 'worn' });
    done(id);
    workshop.reopenJob(id);
    const books = workshopBooksOf(workshop, clockNow());
    const after = structuredClone(books);
    after.jobs[0].steps = [];
    expect(rewritten(books, after)).toEqual([`${id} was rewritten`]);
  });

  it('lets two machines have a plan of the same name', () => {
    for (const equipment of ['LIFT', 'SAW']) plan(equipment, '30 days', T(9), { equipment, name: 'Clean' });
    expect(amiss(workshopBooksOf(workshop, clockNow()))).toEqual([]);
  });

  it('lets a job be reopened, and an unfinished one be worked on', () => {
    const books = lived();
    const after = structuredClone(books);
    Object.assign(jobOf(after, 'done'), { status: 'open', doneOn: null });
    jobOf(after, 'repair').steps[0].result = 'OK';
    expect(rewritten(books, after)).toEqual([]);
  });
});

it('who may do what, beyond the worked example', () => {
  const no = refusedBy('role');
  const id = byHand();
  const plans: Plan = { id: 'P', equipment: 'LIFT', name: 'P', every: 1, unit: 'days', firstDue: T() };
  expect(workshop.savePlan(plans, DANA)).toEqual(OK);
  expect(workshop.deletePlan('P', PRIYA)).toEqual(no);
  expect(workshop.saveEquipment({ code: 'LIFT', responsible: 'Tom' }, PRIYA)).toEqual(no);
  for (const by of [EMPLOYEE, CLERK]) {
    expect(workshop.makeJobNow('P', by)).toEqual(no);
    expect(workshop.editJob(id, { what: 'Else' }, by)).toEqual(no);
    expect(workshop.cancelJob(id, { reason: 'No' }, by)).toEqual(no);
    expect(workshop.askForParts(id, 'MAIN', by)).toEqual(no);
    expect(workshop.standsStill('LIFT', { cause: 'other' }, by)).toEqual(no);
    expect(workshop.runsAgain('LIFT', {}, by)).toEqual(no);
  }
  expect(workshop.standsStill('LIFT', { cause: 'other' }, PRIYA)).toEqual(OK);
  expect(workshop.runsAgain('LIFT', {}, PRIYA)).toEqual(OK);
  expect(workshop.enterStandstill({ equipment: 'LIFT', from: NOON - HOUR, to: NOON, cause: 'other' }, PRIYA)).toEqual(no);
  enter('LIFT', NOON - HOUR, NOON);
  expect(workshop.deleteStandstill(workshop.standstills()[0].id, PRIYA)).toEqual(no);
  expect(workshop.reportFault({ equipment: 'LIFT', what: 'It leaks' }, CLERK)).toEqual(no);
});
