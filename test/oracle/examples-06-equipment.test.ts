/** Every worked example of part 6E-1 of docs/stages/06-equipment/examples.md, by its number. */
import { beforeEach, describe, expect, it } from 'vitest';
import { hoursOf, type JobPatch, type Person, type Plan, type Workshop, type WorkshopSet } from './maintenance';
import {
  at, begin, bringBack, cancelled, changePlan, check, checkAndDo, CLERK, DANA, done, EMPLOYEE, inEveryOrder, issue, madeBy, makeNow, newWorkshop,
  nextDue, NOON, noticesTo, OK, plan, PRIYA, refusedBy, report, setClock, stock, T, TECHNICIAN, tryPlan, using, workshop, type Goods,
} from './maintenance-bench';

beforeEach(() => begin());

const FIXED = { countedFrom: 'fixed dates' } as const;
const repairs = () => workshop.jobs().map((id) => workshop.job(id)).filter(({ kind }) => kind === 'repair');
const ofPlan = (id: string) => workshop.jobs().map((job) => workshop.job(job)).filter((job) => job.plan === id);

describe('when something is due, by time', () => {
  it('EX-06-01 counted from when it was done', () => {
    plan('P', '1 months', '2026-03-10');
    expect(checkAndDo('2026-03-14').due).toBe('2026-03-10');
    expect(nextDue('P')).toBe('2026-04-14');
  });

  it('EX-06-02 done early', () => {
    plan('P', '1 months', '2026-03-10', { daysBefore: 7 });
    checkAndDo('2026-03-05');
    expect(nextDue('P')).toBe('2026-04-05');
  });

  it('EX-06-03 fixed dates, done late', () => {
    plan('P', '3 months', '2026-01-15', FIXED);
    checkAndDo('2026-02-20');
    expect(nextDue('P')).toBe('2026-04-15');
    checkAndDo('2026-08-01');
    expect(nextDue('P')).toBe('2026-10-15');
    expect(ofPlan('P').map(({ due }) => due)).toEqual(['2026-01-15', '2026-04-15']);
  });

  it('EX-06-04 fixed dates, done early', () => {
    plan('P', '3 months', '2026-04-15', { ...FIXED, daysBefore: 14 });
    checkAndDo('2026-04-10');
    expect(nextDue('P')).toBe('2026-07-15');
  });

  it('EX-06-05 the end of the month', () => {
    const nextThree = () => [1, 2, 3].map(() => {
      checkAndDo();
      return nextDue('P');
    });
    plan('P', '1 months', '2026-01-31', FIXED);
    expect(nextThree()).toEqual(['2026-02-28', '2026-03-31', '2026-04-30']);
    begin();
    plan('P', '1 months', '2026-01-31');
    expect(nextThree()).toEqual(['2026-02-28', '2026-03-28', '2026-04-28']);
  });

  it('EX-06-06 the 29th of February', () => {
    plan('P', '1 years', '2024-02-29', FIXED);
    const dates = [2024, 2025, 2026].map(() => {
      checkAndDo();
      return nextDue('P');
    });
    expect(dates).toEqual(['2025-02-28', '2026-02-28', '2027-02-28']);
    setClock(Date.UTC(2027, 1, 28, 12));
    checkAndDo();
    expect(nextDue('P')).toBe('2028-02-29');
  });

  it('EX-06-07 weeks and days', () => {
    plan('P', '2 weeks', '2026-02-20');
    checkAndDo('2026-02-20');
    expect(nextDue('P')).toBe('2026-03-06');
    begin();
    plan('P', '90 days', '2026-11-30');
    checkAndDo('2026-11-30');
    expect(nextDue('P')).toBe('2027-02-28');
  });

  it('EX-06-08 made some days before', () => {
    plan('first', '30 days', T(7), { daysBefore: 7 });
    plan('second', '30 days', T(8), { daysBefore: 7 });
    const made = check();
    expect(made.map((id) => workshop.job(id))).toEqual([
      expect.objectContaining({ plan: 'first', due: T(7), plannedFor: T(7), assignedTo: 'Dana' }),
    ]);
  });

  it('EX-06-09 never two at once', () => {
    plan('P', '1 days', T(-10));
    const made = [check(), check(), check()];
    expect(made).toEqual([[expect.any(String)], [], []]);
    expect(ofPlan('P')).toEqual([expect.objectContaining({ due: T(-10), plannedFor: T() })]);
    done(made[0][0], T());
    expect(nextDue('P')).toBe(T(1));
    expect(check()).toEqual([]);
  });

  it('EX-06-10 three servers', () => {
    const start = () => {
      const fresh = newWorkshop();
      using(fresh, () => {
        for (let n = 1; n <= 200; n++) plan(`P${n}`, '30 days', T(-(n % 7)));
      });
      return fresh;
    };
    const server = (on: Workshop) => void on.checkMaintenance();
    const plansOfJobs = (on: Workshop) => on.jobs().map((id) => on.job(id).plan).sort();
    const everyPlanOnce = Array.from({ length: 200 }, (_, n) => `P${n + 1}`).sort();
    expect(inEveryOrder(start, [server, server, server], plansOfJobs)).toEqual([everyPlanOnce]);
  });

  it('EX-06-11 overdue', () => {
    plan('today', '30 days', T(), { technician: 'Priya' });
    plan('yesterday', '30 days', T(-1), { technician: 'Priya' });
    const [today, yesterday] = check();
    check();
    expect([today, yesterday].map((id) => workshop.job(id).overdue)).toEqual([false, true]);
    expect(noticesTo('overdue', today)).toEqual([]);
    expect(noticesTo('overdue', yesterday)).toEqual(['Dana', 'Priya']);
  });

  it('EX-06-12 changing a plan', () => {
    for (const id of ['first', 'second']) {
      plan(id, '1 months', '2026-06-01');
      done(makeNow(id), '2026-06-01');
    }
    expect(nextDue('first')).toBe('2026-07-01');
    const job = makeNow('second');
    for (const id of ['first', 'second']) expect(changePlan(id, { every: 3 })).toEqual(OK);
    expect(nextDue('first')).toBe('2026-09-01');
    expect(workshop.job(job).due).toBe('2026-07-01');
  });

  it('EX-06-13 a plan that rested', () => {
    plan('P', '30 days', T(-400), { active: false });
    expect(check()).toEqual([]);
    changePlan('P', { active: true });
    expect(checkAndDo(T()).due).toBe(T(-400));
    expect(nextDue('P')).toBe(T(30));
    expect(ofPlan('P')).toHaveLength(1);
  });

  it('EX-06-17 what a plan may look like, by time', () => {
    const refused = refusedBy(155);
    expect(workshop.savePlan({ id: 'P', equipment: 'SAW', name: 'Service' })).toEqual(refused);
    expect(workshop.savePlan({ id: 'P', equipment: 'LIFT', name: 'Service', every: 1, unit: 'months' })).toEqual(refused);
    expect(workshop.plans()).toEqual([]);
    const made = (every: Parameters<typeof tryPlan>[1], daysBefore: number) => tryPlan(every, every, T(), { daysBefore });
    expect([made('1 months', 27), made('1 months', 28)]).toEqual([OK, refused]);
    expect([made('2 weeks', 13), made('2 weeks', 14)]).toEqual([OK, refused]);
    expect(made('1 days', 1)).toEqual(refused);
  });
});

describe('not this time', () => {
  const cancelBoth = (rest = {}) => {
    plan('past', '30 days', T(-3), { daysBefore: 7, ...rest });
    plan('coming', '30 days', T(5), { daysBefore: 7, ...rest });
    for (const job of check()) cancelled(job);
    return [nextDue('past'), nextDue('coming')];
  };

  it('EX-06-18 a cancelled job, by time', () => {
    expect(cancelBoth()).toEqual([T(30), T(35)]);
  });

  it('EX-06-19 a cancelled job, fixed dates', () => {
    expect(cancelBoth(FIXED)).toEqual([T(27), T(35)]);
  });
});

describe('jobs', () => {
  it('EX-06-25 what Finish asks for', () => {
    plan('P', '90 days', T(), { steps: ['Check the chain', 'Grease the mast'], certificate: true });
    const [job] = check();
    expect(workshop.startJob(job, {}, PRIYA)).toEqual(OK);
    const all = () => JSON.stringify([workshop.job(job), workshop.plan('P'), workshop.equipment('LIFT'), workshop.jobs()]);
    const refused = (how: Parameters<Workshop['finishJob']>[1], more = {}) => {
      const before = all();
      expect(workshop.finishJob(job, how, PRIYA)).toEqual(refusedBy(164, more));
      expect(all()).toBe(before);
    };
    refused({}, { missing: ['the result of step 1', 'the result of step 2', 'the certificate'] });
    for (const step of [1, 2]) workshop.setStep(job, step, { result: 'OK' }, PRIYA);
    refused({}, { missing: ['the certificate'] });
    workshop.editJob(job, { certificate: true }, PRIYA);
    refused({ day: T(1) });
    expect(workshop.finishJob(job, { day: T() }, PRIYA)).toEqual(OK);
    expect(nextDue('P')).toBe(T(90));
  });

  it('EX-06-26 a repair', () => {
    const job = report('LIFT');
    expect(workshop.finishJob(job, {})).toEqual(refusedBy(164, { missing: ['the work done'] }));
    expect(workshop.finishJob(job, { day: T(-1), workDone: 'Tightened' })).toEqual(refusedBy(164));
    expect(workshop.finishJob(job, { day: T(), workDone: 'Tightened' })).toEqual(OK);
    expect(noticesTo('done', job)).toEqual(['Emil']);
  });

  /** A planned job of LIFT for Priya with the steps A, B and C. */
  const inspected = (b: 'not OK' | 'put right', note?: string) => {
    plan('P', '30 days', T(), { technician: 'Priya', steps: ['A', 'B', 'C'] });
    const [job] = check();
    workshop.setStep(job, 1, { result: 'OK' }, PRIYA);
    workshop.setStep(job, 2, { result: b, note }, PRIYA);
    workshop.setStep(job, 3, { result: 'does not apply' }, PRIYA);
    return job;
  };
  it('EX-06-27 a step that is not OK', () => {
    const job = inspected('not OK', 'chain worn');
    const answer = workshop.finishJob(job, {}, PRIYA);
    expect(repairs()).toEqual([expect.objectContaining({
      equipment: 'LIFT', status: 'open', assignedTo: 'Priya', foundBy: job, what: 'B', plannedFor: T(), reportedBy: 'Priya',
      steps: [{ step: 1, what: 'B', result: null, note: 'chain worn', repair: null, fromSystem: true }],
    })]);
    expect(answer).toEqual({ ok: true, repair: repairs()[0].id });
    begin();
    expect(workshop.finishJob(inspected('put right', 'chain replaced'), {}, PRIYA)).toEqual(OK);
    expect(repairs()).toEqual([]);
    for (const result of ['not OK', 'put right'] as const) {
      begin();
      expect(workshop.finishJob(inspected(result), {}, PRIYA)).toEqual(refusedBy(164, { missing: ['the note of step 2'] }));
    }
  });

  it('EX-06-28 twenty people press Finish', () => {
    let answers: boolean[] = [];
    const start = () => {
      answers = [];
      const fresh = newWorkshop();
      using(fresh, () => {
        plan('P', '30 days', T());
        check();
      });
      return fresh;
    };
    const press = (on: Workshop) => void answers.push(on.finishJob(on.jobs()[0], { day: T() }, TECHNICIAN).ok);
    const read = (on: Workshop) => ({
      done: on.jobs().filter((id) => on.job(id).status === 'done').length, nextDue: on.plan('P').nextDue, succeeded: answers.filter(Boolean).length,
    });
    expect(inEveryOrder(start, Array(20).fill(press), read)).toEqual([{ done: 1, nextDue: T(30), succeeded: 1 }]);
  });

  it('EX-06-30 reopened too late', () => {
    plan('P', '30 days', T(-40));
    const first = checkAndDo(T(-40)).id;
    const [second] = check();
    const answer = workshop.reopenJob(first);
    expect(answer).toEqual(refusedBy(167, { job: second, says: expect.stringContaining(T(-10)) }));
  });

  it('EX-06-31 a day before the last time', () => {
    plan('P', '30 days', T(-40));
    checkAndDo(T(-40));
    const [second] = check();
    expect(workshop.finishJob(second, { day: T(-41) })).toEqual(refusedBy(164));
    expect(workshop.finishJob(second, { day: T(-35) })).toEqual(OK);
    expect(nextDue('P')).toBe(T(-5));
  });

  it('EX-06-32 equipment that rests', () => {
    const repair = report('LIFT');
    plan('P', '30 days', T(-1));
    const rest = () => workshop.saveEquipment({ code: 'LIFT', responsible: 'Dana', active: false });
    expect(rest()).toEqual(refusedBy(151, { job: repair }));
    cancelled(repair);
    expect(rest()).toEqual(OK);
    expect(check()).toEqual([]);
    expect(workshop.reportFault({ equipment: 'LIFT', what: 'It leaks' }, EMPLOYEE)).toEqual(refusedBy(151));
  });

  it('EX-06-47 cancelled before it was due', () => {
    plan('P', '90 days', T(60), { daysBefore: 30 });
    cancelled(makeNow('P'));
    expect(nextDue('P')).toBe(T(60));
    expect(check()).toEqual([]);
    changePlan('P', { daysBefore: 60 });
    const made = check();
    expect(made.map((id) => workshop.job(id))).toEqual([expect.objectContaining({ due: T(60), plannedFor: T(60) })]);
    cancelled(made[0]);
    expect(nextDue('P')).toBe(T(150));
  });

  it('EX-06-48 the day after a cancellation', () => {
    plan('P', '30 days', T(5), { daysBefore: 7 });
    cancelled(check()[0]);
    expect(nextDue('P')).toBe(T(35));
    const job = makeNow('P');
    expect(workshop.job(job).due).toBe(T(35));
    expect(workshop.finishJob(job, { day: T(-1) })).toEqual(refusedBy(164));
    expect(workshop.finishJob(job, { day: T() })).toEqual(OK);
    expect(nextDue('P')).toBe(T(30));
  });

  it('EX-06-51 Reopen', () => {
    plan('P', '30 days', T(-40));
    const first = checkAndDo(T(-40)).id;
    const [second] = check();
    cancelled(second);
    expect(nextDue('P')).toBe(T(30));
    expect(workshop.reopenJob(first)).toEqual(refusedBy(167));
    expect(workshop.reopenJob(second)).toEqual(OK);
    expect(workshop.job(second).status).toBe('open');
    expect(nextDue('P')).toBe(T(-10));
    cancelled(second);
    workshop.saveEquipment({ code: 'LIFT', responsible: 'Dana', active: false });
    expect(workshop.reopenJob(second)).toEqual(refusedBy(167));
  });

  it('EX-06-53 twenty press Make Job Now', () => {
    let told: unknown[] = [];
    const start = () => {
      told = [];
      const fresh = newWorkshop();
      using(fresh, () => plan('P', '30 days', T(-1), { steps: ['A', 'B'] }));
      return fresh;
    };
    const press = (on: Workshop) => {
      const answer = on.makeJobNow('P', TECHNICIAN);
      if (answer.ok && answer.made!.length === 0) told.push(...answer.there!);
    };
    const server = (on: Workshop) => void on.checkMaintenance();
    const read = (on: Workshop) => ({ jobs: on.jobs().map((id) => on.job(id).steps.map(({ what }) => what)), told: [...new Set(told)], untold: 20 - told.length });
    const one = { jobs: [['A', 'B']], told: ['J000001'] };
    const outcomes = inEveryOrder(start, [...Array(20).fill(press), server], read);
    expect(outcomes).toHaveLength(2);
    expect(outcomes).toEqual(expect.arrayContaining([{ ...one, untold: 1 }, { ...one, untold: 0 }]));
  });

  it('EX-06-55 at the moment it is closed', () => {
    let answers: [string, boolean][] = [];
    const says = (who: string, { ok }: { ok: boolean }) => void answers.push([who, ok]);
    const start = () => {
      answers = [];
      return newWorkshop();
    };
    const rest = (on: Workshop) => says('rest', on.saveEquipment({ code: 'LIFT', responsible: 'Dana', active: false }, DANA));
    const fault = (on: Workshop) => says('report', on.reportFault({ equipment: 'LIFT', what: 'It leaks' }, EMPLOYEE));
    const first = inEveryOrder(start, [rest, fault], (on) => ({ active: on.equipment('LIFT').active, jobs: on.jobs().length, ...Object.fromEntries(answers) }));
    expect(first).toEqual([{ active: false, jobs: 0, rest: true, report: false }, { active: true, jobs: 1, report: true, rest: false }]);

    const withJob = () => {
      const fresh = start();
      const job = madeBy(fresh.saveJob({ kind: 'maintenance', equipment: 'LIFT', what: 'Look', steps: ['A'] }));
      fresh.setStep(job, 1, { result: 'OK' });
      return fresh;
    };
    const finish = (on: Workshop) => says('finish', on.finishJob('J000001', {}, TECHNICIAN));
    const empty = (on: Workshop) => says('empty', on.setStep('J000001', 1, { result: null }, PRIYA));
    const read = (on: Workshop) => ({ status: on.job('J000001').status, result: on.job('J000001').steps[0].result, ...Object.fromEntries(answers) });
    expect(inEveryOrder(withJob, [finish, empty], read)).toEqual([
      { status: 'done', result: 'OK', finish: true, empty: false }, { status: 'open', result: null, empty: true, finish: false },
    ]);
  });

  it('EX-06-57 finished a second time', () => {
    const job = inspected('not OK', 'chain worn');
    workshop.finishJob(job, {}, PRIYA);
    expect(workshop.reopenJob(job)).toEqual(OK);
    expect(workshop.finishJob(job, {}, PRIYA)).toEqual(OK);
    expect(repairs()).toHaveLength(1);
  });

  it('EX-06-59 a second step after Reopen', () => {
    const job = inspected('not OK', 'chain worn');
    workshop.finishJob(job, {}, PRIYA);
    workshop.reopenJob(job);
    workshop.setStep(job, 3, { result: 'not OK', note: 'horn silent' }, PRIYA);
    expect(workshop.finishJob(job, {}, PRIYA)).toMatchObject(OK);
    expect(repairs().map(({ steps }) => steps.map(({ what, note }) => [what, note]))).toEqual([[['B', 'chain worn']], [['C', 'horn silent']]]);
  });
});

describe('standstills', () => {
  it('EX-06-33 two faults, one standstill', () => {
    setClock(at(T(-1), '10:00'));
    const jobs = [report('SAW', at(T(-1), '08:00')), report('SAW', at(T(-1), '09:30'))];
    setClock(NOON);
    done(jobs[0], T(), { workDone: 'New fuse' });
    expect(workshop.equipment('SAW').standingSince).toBe(at(T(-1), '08:00'));
    done(jobs[1], T(), { workDone: 'New belt', runsAgain: at(T(-1), '11:20') });
    expect(repairs()).toHaveLength(2);
    expect(workshop.standstills()).toEqual([
      expect.objectContaining({ equipment: 'SAW', from: at(T(-1), '08:00'), to: at(T(-1), '11:20'), hours: '3.33', cause: 'breakdown' }),
    ]);
  });

  it('EX-06-34 hours', () => {
    expect([5, 10, 50, 90, 200].map(hoursOf)).toEqual(['0.08', '0.17', '0.83', '1.5', '3.33']);
    let from = at('2026-06-01', '08:00');
    for (const minutes of [5, 10, 50, 90, 200]) {
      expect(workshop.enterStandstill({ equipment: 'SAW', from, to: from + minutes * 60_000, cause: 'other' }, DANA)).toEqual(OK);
      from += 86_400_000;
    }
    expect(workshop.standstillsByMonth()).toEqual([{ equipment: 'SAW', month: '2026-06', hours: '5.91', breakdowns: 0 }]);
  });

  it.each([
    ['09:00', '11:00', 'refused'],
    ['07:00', '08:01', 'refused'],
    ['07:00', '08:00', '1'],
    ['10:00', undefined, 'going on'],
    ['07:00', undefined, 'refused'],
    ['12:00', '12:00', 'refused'],
  ])('EX-06-35 no overlap: %s to %s', (from, to, expected) => {
    const enter = (from: string, to?: string) => workshop.enterStandstill({
      equipment: 'LIFT', from: at(T(-1), from), to: to === undefined ? undefined : at(T(-1), to), cause: 'other',
    }, DANA);
    expect(enter('08:00', '10:00')).toEqual(OK);
    const answer = enter(from, to);
    expect(answer).toEqual(expected === 'refused' ? refusedBy(169) : OK);
    const added = workshop.standstills().find((one) => one.from === at(T(-1), from) && one.from !== at(T(-1), '08:00'));
    if (expected === '1') expect(added!.hours).toBe('1');
    if (expected === 'going on') expect(added!.to).toBeNull();
    expect(workshop.standstills()).toHaveLength(expected === 'refused' ? 1 : 2);
  });

  it('EX-06-36 twenty reports at once', () => {
    const fault = (on: Workshop) => void on.reportFault({ equipment: 'SAW', what: 'It stopped', standsStillSince: NOON }, EMPLOYEE);
    const read = (on: Workshop) => ({ repairs: on.jobs().filter((id) => on.job(id).kind === 'repair').length, standstills: on.standstills().length });
    expect(inEveryOrder(newWorkshop, Array(20).fill(fault), read)).toEqual([{ repairs: 20, standstills: 1 }]);
  });

  it('EX-06-37 by month', () => {
    const enter = (from: number, to: number, cause: 'breakdown' | 'maintenance') => expect(workshop.enterStandstill({ equipment: 'SAW', from, to, cause })).toEqual(OK);
    enter(at('2026-06-10', '08:00'), at('2026-06-10', '09:30'), 'breakdown');
    enter(at('2026-06-20', '10:00'), at('2026-06-20', '12:00'), 'maintenance');
    enter(at('2026-06-30', '22:00'), at('2026-07-01', '04:00'), 'breakdown');
    expect(workshop.standstillsByMonth()).toEqual([{ equipment: 'SAW', month: '2026-06', hours: '9.5', breakdowns: 2 }]);
  });
});

describe('parts', () => {
  const onHand = (...items: string[]) => items.map((item) => workshop.onHand(item, 'MAIN'));

  it('EX-06-38 asked for, handed out, brought back', () => {
    stock(['FILTER', 10], ['BELT', 2]);
    plan('P', '30 days', T(), { equipment: 'SAW', parts: [{ item: 'FILTER', quantity: 2 }, { item: 'BELT', quantity: 1 }] });
    const [job] = check();
    const draft = madeBy(workshop.askForParts(job, 'MAIN', PRIYA));
    expect(workshop.usedOnJob(job)).toEqual({});
    expect(onHand('FILTER', 'BELT')).toEqual(['10', '2']);
    const { status: _, reverses: __, lines, equipment, job: named, ...head } = workshop.movement(draft);
    expect([equipment, named]).toEqual(['SAW', job]);
    expect(workshop.save({ ...head, job, lines: lines.map((line) => (line.item === 'FILTER' ? { ...line, quantity: 3 } : line)) }, ['clerk'])).toEqual(OK);
    expect(workshop.post(draft, ['clerk'])).toEqual(OK);
    bringBack([['FILTER', 1]], { job });
    expect(workshop.usedOnJob(job)).toEqual({ BELT: '1', FILTER: '2' });
    expect(workshop.usedOnEquipment('SAW')).toEqual({ BELT: '1', FILTER: '2' });
    expect(onHand('FILTER', 'BELT')).toEqual(['8', '1']);
    expect(workshop.ledger().slice(2).map(({ item, quantity }) => [item, quantity])).toEqual([['FILTER', '-3'], ['BELT', '-1'], ['FILTER', '1']]);
  });

  it('EX-06-39 reversed', () => {
    stock(['FILTER', 10]);
    const job = report('SAW');
    const five = issue([['FILTER', 5]], { job });
    expect(workshop.reverse(five, 'back')).toEqual(OK);
    issue([['FILTER', 2]], { job });
    expect(workshop.usedOnJob(job)).toEqual({ FILTER: '2' });
    expect(onHand('FILTER')).toEqual(['8']);
  });

  it('EX-06-40 in another unit', () => {
    stock(['OIL', 20]);
    const job = report('SAW');
    issue([['OIL', 1, 'US gallon']], { job });
    expect(workshop.usedOnJob(job)).toEqual({ OIL: '3.785' });
    expect(onHand('OIL')).toEqual(['16.215']);
  });

  it('EX-06-41 asking twice', () => {
    const job = report('SAW');
    const ask = () => workshop.askForParts(job, 'MAIN', PRIYA);
    const goods = (id: string) => workshop.movement(id).lines.map(({ item, quantity }): Goods => [item, quantity]);
    workshop.addPart(job, { item: 'BELT', quantity: 1 }, PRIYA);
    const first = madeBy(ask());
    expect(goods(first)).toEqual([['BELT', '1']]);
    expect(ask()).toEqual({ ok: true, made: [] });
    workshop.addPart(job, { item: 'FILTER', quantity: 2 }, PRIYA);
    expect(goods(madeBy(ask()))).toEqual([['FILTER', '2']]);
    expect(workshop.deleteMovement(first)).toEqual(OK);
    expect(goods(madeBy(ask()))).toEqual([['BELT', '1']]);
    expect(workshop.movements()).toHaveLength(2);
  });

  it('EX-06-42 without a job', () => {
    stock(['OIL', 20]);
    issue([['OIL', '0.5']], { equipment: 'SAW' });
    expect(workshop.usedOnEquipment('SAW')).toEqual({ OIL: '0.5' });
    const lines = [{ item: 'OIL', quantity: 1 }];
    workshop.save({ id: 'second', type: 'issue', reason: 'own use', from: 'MAIN', lines, job: report('LIFT'), equipment: 'SAW' });
    expect(workshop.movement('second').equipment).toBe('LIFT');
    workshop.save({ id: 'transfer', type: 'transfer', from: 'MAIN', to: 'SHOP', lines, equipment: 'SAW' });
    expect(workshop.movement('transfer')).toMatchObject({ equipment: null, job: null });
  });

  it('EX-06-49 a machine on the wrong movement', () => {
    stock(['OIL', 20]);
    const lines = [{ item: 'OIL', quantity: 5 }];
    workshop.save({ id: 'bought', type: 'receipt', reason: 'purchase', to: 'MAIN', lines, equipment: 'SAW' });
    workshop.post('bought');
    expect(workshop.movement('bought').equipment).toBeNull();

    const draft = { id: 'draft', lines: [{ item: 'OIL', quantity: 1 }], from: 'MAIN' };
    const equipmentThen = () => workshop.movement('draft').equipment ?? undefined;
    workshop.save({ ...draft, type: 'issue', reason: 'own use', equipment: 'SAW' });
    expect(equipmentThen()).toBe('SAW');
    workshop.save({ ...draft, type: 'transfer', to: 'SHOP', equipment: equipmentThen() });
    expect(equipmentThen()).toBeUndefined();
    workshop.save({ ...draft, type: 'issue', reason: 'own use', equipment: equipmentThen() });
    expect(equipmentThen()).toBeUndefined();
    expect(workshop.post('draft')).toEqual(OK);
    expect(workshop.usedOnEquipment('SAW')).toEqual({});
    expect(onHand('OIL')).toEqual(['24']);
  });

  it('EX-06-54 two ask for the same parts', () => {
    const start = () => {
      const fresh = newWorkshop();
      const job = madeBy(fresh.reportFault({ equipment: 'SAW', what: 'It slips' }, EMPLOYEE));
      fresh.addPart(job, { item: 'BELT', quantity: 1 });
      return fresh;
    };
    const ask = (on: Workshop) => void on.askForParts('J000001', 'MAIN', PRIYA);
    const read = (on: Workshop) => ({
      drafts: on.movements().map((id) => on.movement(id).lines.map(({ item, quantity }) => [item, quantity])),
      told: on.workshopNotices().filter(({ about }) => about === 'parts asked for').map(({ to }) => to),
    });
    expect(inEveryOrder(start, [ask, ask], read)).toEqual([{ drafts: [[['BELT', '1']]], told: ['Marcus'] }]);
  });
});

describe('cost and roles', () => {
  it('EX-06-43 the bill that came later', () => {
    const job = report('LIFT');
    done(job, T(), { workDone: 'By the workshop in town' });
    expect(workshop.enterCost(job, '125.505', DANA)).toEqual(refusedBy(168));
    expect(workshop.enterCost(job, '125.50', DANA)).toEqual(OK);
    expect(workshop.job(job, DANA)).toMatchObject({ cost: '125.5', status: 'done' });
    expect(workshop.job(job, TECHNICIAN)).not.toHaveProperty('cost');
  });

  describe('EX-06-44 the role table', () => {
    const with_ = (...sets: WorkshopSet[]): Person => ({ user: 'Someone', sets });
    const employee = with_('employee');
    const technician = with_('technician');
    const manager = with_('maintenance manager');
    const no = refusedBy('role');
    const yes = expect.objectContaining(OK);
    /** An unfinished job of a plan, and one that is done. */
    const planned = () => {
      plan('P', '30 days', T(-40));
      return check()[0];
    };
    /** A posted receipt of parts brought back, with a cost. */
    const receipt = () => {
      workshop.save({ id: 'back', type: 'receipt', reason: 'brought back', to: 'MAIN', lines: [{ item: 'BELT', quantity: 1, unitCost: 4 }], equipment: 'LIFT' });
      workshop.post('back');
    };

    it('employee', () => {
      workshop.uploadPicture('mine', employee);
      workshop.uploadPicture('theirs', PRIYA);
      const fault = (picture: string) => workshop.reportFault({ equipment: 'LIFT', what: 'It leaks', picture }, employee);
      expect(fault('mine')).toEqual(yes);
      expect([fault('theirs'), fault('nowhere')]).toEqual([refusedBy(162), refusedBy(162)]);
      expect(workshop.job('J000001', employee)).toMatchObject({ what: 'It leaks', status: 'open' });
      expect(workshop.startJob('J000001', {}, employee)).toEqual(no);
      expect(workshop.saveJob({ kind: 'repair', equipment: 'LIFT', what: 'It leaks' }, employee)).toEqual(no);
      expect(workshop.savePlan({ id: 'P', equipment: 'LIFT', name: 'P', every: 1, unit: 'days', firstDue: T() }, employee)).toEqual(no);
      expect(() => workshop.usedOnEquipment('LIFT', employee)).toThrow('may not read stock movements');
    });

    it('technician', () => {
      const others = report('LIFT');
      expect(workshop.job(others).assignedTo).toBe('Dana');
      expect(workshop.startJob(others, {}, technician)).toEqual(yes);
      expect(workshop.finishJob(others, { workDone: 'Tightened' }, technician)).toEqual(yes);
      expect(workshop.cancelJob(report('LIFT'), { reason: 'Twice' }, technician)).toEqual(yes);
      const job = planned();
      expect(workshop.cancelJob(job, { reason: 'Not now' }, technician)).toEqual(no);
      expect(workshop.reopenJob(others, technician)).toEqual(no);
      expect(workshop.savePlan({ id: 'P', equipment: 'LIFT', name: 'P', every: 1, unit: 'days', firstDue: T() }, technician)).toEqual(no);
      plan('Q', '30 days', T(20));
      expect(workshop.makeJobNow('Q', technician)).toEqual(yes);
      receipt();
      expect(workshop.usedOnEquipment('LIFT', technician)).toEqual({ BELT: '-1' });
      expect(workshop.movement('back', technician.sets).lines[0]).not.toHaveProperty('unitCost');
      const byHand = madeBy(workshop.saveJob({ kind: 'maintenance', equipment: 'LIFT', what: 'Extra', plan: 'P' }, technician));
      expect(workshop.job(byHand).plan).toBeNull();
      workshop.addPart(byHand, { item: 'BELT', quantity: 1 }, technician);
      expect(workshop.post(madeBy(workshop.askForParts(byHand, 'MAIN', technician)), technician.sets)).toEqual(no);
      workshop.enterStandstill({ equipment: 'LIFT', from: NOON - 7_200_000, to: NOON - 3_600_000, cause: 'other' });
      expect(workshop.correctStandstill(workshop.standstills()[0].id, { to: NOON }, technician)).toEqual(no);
      expect(workshop.enterCost(others, 1, technician)).toEqual(no);
    });

    it('maintenance manager', () => {
      const job = planned();
      expect(workshop.cancelJob(job, { reason: 'Not now' }, manager)).toEqual(yes);
      expect(workshop.reopenJob(job, manager)).toEqual(yes);
      plan('Q', '30 days', T(20));
      expect(workshop.makeJobNow('Q', manager)).toEqual(yes);
      expect(workshop.enterCost(job, 1, manager)).toEqual(yes);
      // There is nothing that deletes a job, for anybody.
      expect(Object.keys(workshop).filter((call) => /(delete|remove).*job/i.test(call))).toEqual([]);
      receipt();
      expect(workshop.movement('back', manager.sets).lines[0]).not.toHaveProperty('unitCost');
      workshop.addPart(job, { item: 'BELT', quantity: 1 }, manager);
      const draft = madeBy(workshop.askForParts(job, 'MAIN', manager));
      expect(workshop.post(draft, manager.sets)).toEqual(no);
      // The stock clerk's row.
      expect(workshop.finishJob(job, {}, CLERK)).toEqual(no);
      expect(workshop.post(draft, CLERK.sets)).toEqual(OK);
    });

    it('administrator', () => {
      const administrator: WorkshopSet[] = ['employee', 'clerk', 'manager', 'master data', 'technician', 'maintenance manager'];
      const by = with_(...administrator);
      const job = planned();
      expect(workshop.editJob(job, { status: 'done' } as JobPatch, by)).toEqual(no);
      expect(workshop.job(job).status).toBe('open');
      expect(changePlan('P', { nextDue: T(5) } as Partial<Plan>)).toEqual(no);
      expect(nextDue('P')).toBe(T(-40));
    });
  });
});

describe('answers to the skeleton', () => {
  const no = refusedBy('role');
  const stays = refusedBy('document');
  const machine = (code: string, active = true) => workshop.saveEquipment({ code, responsible: 'Dana', active }, DANA);

  it('EX-06-60 taking a line off a job', () => {
    stock(['BELT', 2], ['FILTER', 10]);
    plan('P', '90 days', T(30), { steps: ['Check the chain'], parts: [{ item: 'BELT', quantity: 1 }, { item: 'FILTER', quantity: 2 }] });
    const job = makeNow('P');
    workshop.startJob(job, {}, PRIYA);
    expect(workshop.addStep(job, 'Check the horn', PRIYA)).toEqual(OK);
    expect(workshop.removeStep(job, 2, TECHNICIAN)).toEqual(OK);
    expect([workshop.removeStep(job, 1, TECHNICIAN), workshop.removeStep(job, 1, DANA)]).toEqual([stays, stays]);
    expect(workshop.removePart(job, 2, TECHNICIAN)).toEqual(OK);
    const draft = madeBy(workshop.askForParts(job, 'MAIN', TECHNICIAN));
    expect(workshop.movement(draft).lines).toEqual([expect.objectContaining({ item: 'BELT', quantity: '1' })]);
    expect(workshop.removePart(job, 1, TECHNICIAN)).toEqual(refusedBy(172));
    expect(workshop.save({ id: draft, type: 'issue', reason: 'own use', from: 'MAIN', job, lines: [] }, CLERK.sets)).toEqual(OK);
    expect(workshop.removePart(job, 1, TECHNICIAN)).toEqual(OK);
    expect(workshop.askForParts(job, 'MAIN', TECHNICIAN)).toEqual({ ok: true, made: [] });
    workshop.setStep(job, 1, { result: 'does not apply' }, TECHNICIAN);
    expect(workshop.finishJob(job, {}, TECHNICIAN)).toEqual(OK);
    expect(workshop.job(job)).toMatchObject({ status: 'done', steps: [{ what: 'Check the chain' }], parts: [] });
    expect(workshop.job(makeNow('P'))).toMatchObject({
      steps: [{ what: 'Check the chain', result: null }], parts: [{ item: 'BELT', quantity: '1' }, { item: 'FILTER', quantity: '2' }],
    });
  });

  it('EX-06-61 a step that became a repair', () => {
    const job = madeBy(workshop.saveJob({ kind: 'repair', equipment: 'LIFT', what: 'It brakes badly', assignedTo: 'Priya' }, PRIYA));
    workshop.addStep(job, 'Check the brake', PRIYA);
    workshop.setStep(job, 1, { result: 'not OK', note: 'pads worn' }, PRIYA);
    const { repair } = workshop.finishJob(job, { workDone: 'Looked at it' }, PRIYA) as { repair: string };
    const theStep = [expect.objectContaining({ what: 'Check the brake', note: 'pads worn', result: null })];
    expect(repairs().map(({ id }) => id)).toEqual([job, repair]);
    expect(workshop.job(repair).steps).toEqual(theStep);
    expect(workshop.reopenJob(job, DANA)).toEqual(OK);
    expect(workshop.removeStep(job, 1, PRIYA)).toEqual(stays);
    expect(workshop.removeStep(repair, 1, PRIYA)).toEqual(stays);
    // Not changed, and not refused either.
    expect(workshop.setStep(repair, 1, { what: 'Check the horn' }, PRIYA)).toEqual(OK);
    expect(workshop.job(repair).steps).toEqual(theStep);
    expect(workshop.addStep(repair, 'Clean', PRIYA)).toEqual(OK);
    expect(workshop.removeStep(repair, 2, PRIYA)).toEqual(OK);
    expect(workshop.job(repair).steps).toEqual(theStep);
  });

  it('EX-06-62 deleting a machine', () => {
    const remove = () => workshop.deleteEquipment('PRESS', DANA);
    machine('PRESS');
    expect(remove()).toEqual(OK);
    expect(workshop.machines()).not.toContain('PRESS');

    machine('PRESS');
    plan('P', '1 months', T(30), { equipment: 'PRESS' });
    expect(remove()).toEqual(stays);
    expect(workshop.deletePlan('P', DANA)).toEqual(OK);
    expect(remove()).toEqual(OK);

    machine('PRESS');
    workshop.enterStandstill({ equipment: 'PRESS', from: at(T(-1), '08:00'), to: at(T(-1), '10:00'), cause: 'other' }, DANA);
    expect(remove()).toEqual(stays);
    expect(workshop.deleteStandstill(workshop.standstills()[0].id, DANA)).toEqual(OK);
    expect(remove()).toEqual(OK);

    machine('PRESS');
    stock(['OIL', 20]);
    issue([['OIL', '0.5']], { equipment: 'PRESS' });
    expect(remove()).toEqual(stays);
    expect(machine('PRESS', false)).toEqual(OK);
    expect(workshop.equipment('PRESS').active).toBe(false);
    expect(workshop.deleteEquipment('LIFT', TECHNICIAN)).toEqual(no);
  });

  it('EX-06-63 a machine that rests does not stand still', () => {
    const yesterday = (time: string) => at(T(-1), time);
    expect(machine('LIFT', false)).toEqual(OK);
    expect(workshop.standsStill('LIFT', { cause: 'breakdown' }, TECHNICIAN)).toEqual(refusedBy(151));
    expect(workshop.enterStandstill({ equipment: 'LIFT', from: yesterday('08:00'), to: yesterday('10:00'), cause: 'other' }, DANA)).toEqual(OK);
    expect(workshop.standstills()).toEqual([expect.objectContaining({ hours: '2' })]);
    expect(workshop.enterStandstill({ equipment: 'LIFT', from: yesterday('12:00'), cause: 'other' }, DANA)).toEqual(refusedBy(151));

    begin();
    expect(workshop.standsStill('LIFT', { cause: 'breakdown', since: yesterday('08:00') }, TECHNICIAN)).toEqual(OK);
    expect(machine('LIFT', false)).toEqual(OK);
    expect(workshop.standstills()).toEqual([expect.objectContaining({ from: yesterday('08:00'), to: NOON })]);
    expect(workshop.equipment('LIFT').standingSince).toBeNull();
    expect(workshop.reportFault({ equipment: 'LIFT', what: 'It leaks' }, EMPLOYEE)).toEqual(refusedBy(151));
  });

  it('EX-06-64 answers that do not apply', () => {
    const since = at(T(-1), '08:00');
    const fault = (answers = {}) => workshop.reportFault({ equipment: 'LIFT', what: 'It leaks', ...answers }, EMPLOYEE);
    const standstill = { equipment: 'LIFT', from: since, to: null as number | null, cause: 'breakdown' };
    expect(fault({ standsStill: false, standsStillSince: since })).toEqual(refusedBy(162));
    expect(workshop.jobs()).toEqual([]);

    const first = madeBy(fault());
    expect(workshop.equipment('LIFT').standingSince).toBeNull();
    done(first, T(), { workDone: 'Tightened', runsAgain: true });
    expect(workshop.standstills()).toEqual([]);

    const second = madeBy(fault({ standsStillSince: since }));
    expect(workshop.standstills()).toEqual([expect.objectContaining(standstill)]);
    expect(workshop.startJob(second, { stops: true }, PRIYA)).toEqual(OK);
    expect(workshop.job(second).status).toBe('in progress');
    done(second, T(), { workDone: 'New hose' });
    expect(workshop.standstills()).toEqual([expect.objectContaining(standstill)]);
    expect(workshop.equipment('LIFT').standingSince).toBe(since);
    expect(workshop.runsAgain('LIFT', { since: at(T(-1), '09:30') }, PRIYA)).toEqual(OK);
    expect(workshop.standstills()).toEqual([expect.objectContaining({ ...standstill, to: at(T(-1), '09:30'), hours: '1.5' })]);
  });

  /** Without the files: the model has no import. */
  it('EX-06-65 two plans of one name', () => {
    const yearly = (id: string, equipment: string) => tryPlan(id, '1 years', T(30), { equipment, name: 'Yearly service' });
    expect([yearly('of LIFT', 'LIFT'), yearly('of SAW', 'SAW')]).toEqual([OK, OK]);
    expect(yearly('second', 'LIFT')).toEqual(stays);
    expect(changePlan('of LIFT', { every: 2 })).toEqual(OK);
    expect(workshop.plans().map((id) => workshop.plan(id).every)).toEqual([2, 1]);
  });

  /** Without the file. */
  it('EX-06-66 a hundred steps', () => {
    const steps = Array.from({ length: 100 }, (_, index) => `Step ${index + 1}`);
    const parts = Array(50).fill({ item: 'BELT', quantity: 1 });
    plan('P', '30 days', T(30), { steps, parts });
    expect(changePlan('P', { steps: [...steps, 'One more'] })).toEqual(stays);
    expect(changePlan('P', { parts: [...parts, parts[0]] })).toEqual(stays);
    expect(changePlan('P', { steps: [...steps.filter((step) => step !== 'Step 37'), 'One more'] })).toEqual(OK);
    expect(workshop.plan('P').steps).toHaveLength(100);
    expect(workshop.plan('P').steps.at(-1)).toBe('One more');
  });

  it('EX-06-67 taken and brought back', () => {
    stock(['FILTER', 10], ['OIL', 20]);
    const job = madeBy(workshop.saveJob({ kind: 'maintenance', equipment: 'SAW', what: 'Look' }));
    issue([['FILTER', 3]], { job });
    issue([['FILTER', 2], ['OIL', 1, 'US gallon']], { equipment: 'SAW' });
    bringBack([['FILTER', 1]], { job });
    expect(workshop.reverse(issue([['FILTER', 5]], { job }), 'back')).toEqual(OK);
    expect(workshop.takenAndBroughtBackOnJob(job, PRIYA)).toEqual({ taken: { FILTER: '3' }, broughtBack: { FILTER: '1' } });
    expect(workshop.usedOnJob(job)).toEqual({ FILTER: '2' });
    expect(workshop.takenAndBroughtBackOnEquipment('SAW', PRIYA)).toEqual({ taken: { FILTER: '5', OIL: '3.785' }, broughtBack: { FILTER: '1' } });
    expect(workshop.usedOnEquipment('SAW')).toEqual({ FILTER: '4', OIL: '3.785' });
    expect(Object.fromEntries(workshop.balances().map(({ item, onHand }) => [item, onHand]))).toEqual({ FILTER: '6', OIL: '16.215' });
    expect(() => workshop.takenAndBroughtBackOnJob(job, EMPLOYEE)).toThrow('may not read stock movements');
  });
});
