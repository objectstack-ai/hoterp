/**
 * A year in a workshop, the same for the same seed. `workshopStory()` returns plain steps; a test plays each one on the model
 * (`playWorkshop`) and on the app, and compares the answers and what both hold afterwards.
 *
 * Each step has its moment, `at`: the test puts its clock there before it does the step. The hourly check runs only where a step says
 * so, about once a day. Jobs are named as the model names them: the first is J000001, in the order in which they are made; the
 * README says how to match them with the app's.
 *
 * With `meters` some machines have a meter, and `meters-story.ts` tells what belongs to that. Without, a story is the same as before for
 * the same seed.
 */
import { addDays, addTime, dayAt, MINUTE, momentAt, numberOf } from './calendar';
import {
  createWorkshop, type Cause, type Finishing, type Job, type JobPatch, type NewJob, type PartWanted, type Person, type Plan, type Result, type RunsAgain,
  type Workshop, type WorkshopAnswer, type WorkshopMovement,
} from './maintenance';
import { ANOTHER_SAW, isMeterStep, meterTellers, plansByMeter, playMeters, withMeter, type MeterStep } from './meters-story';
import type { Answer, Day, Item } from './stock';
import { dice, nameOnFailure } from './story';

// ---- The workshop a story starts from ----

/** Everybody by name, with the permission sets they hold. */
export const PEOPLE = {
  Emil: ['employee'],
  Eva: ['employee'],
  Priya: ['technician'],
  Tom: ['technician'],
  Dana: ['maintenance manager'],
  Marcus: ['clerk'],
  Sofia: ['manager'],
} satisfies Record<string, Person['sets']>;
export type Name = keyof typeof PEOPLE;
const personCalled = (user: Name): Person => ({ user, sets: PEOPLE[user] });

export interface Workplace {
  machines: { code: string; responsible: string; meter?: string }[];
  items: (Item & { units?: Record<string, string> })[];
  warehouses: { code: string; keeper: string }[];
  plans: Plan[];
}
/** `meters`: for a story with `meters`. */
export const workplace = (today: Day, meters = false): Workplace => {
  let the31st = today;
  while (!the31st.endsWith('-31')) the31st = addDays(the31st, 1);
  const withoutMeters: Workplace = {
    machines: [
      { code: 'SAW', responsible: 'Dana' }, { code: 'PRESS', responsible: 'Priya' }, { code: 'LIFT', responsible: 'Dana' },
      { code: 'VAN', responsible: 'Tom' }, { code: 'DRILL', responsible: 'Tom' },
    ],
    items: [
      { code: 'FILTER', unit: 'piece', decimals: 0 }, { code: 'BELT', unit: 'piece', decimals: 0, units: { box: '5' } },
      { code: 'OIL', unit: 'litre', decimals: 3, units: { gallon: '3.78541' } },
    ],
    warehouses: [{ code: 'MAIN', keeper: 'Marcus' }, { code: 'SHOP', keeper: 'Sofia' }],
    plans: [
      { id: 'P01', equipment: 'SAW', name: 'Clean the saw', every: 1, unit: 'weeks', firstDue: addDays(today, 2), steps: ['Blow out the dust', 'Check the guard'] },
      { id: 'P02', equipment: 'SAW', name: 'Change the filter', every: 1, unit: 'months', firstDue: the31st, daysBefore: 5, parts: [{ item: 'FILTER', quantity: '2' }], technician: 'Priya' },
      { id: 'P03', equipment: 'LIFT', name: 'Look over the chain', every: 1, unit: 'months', firstDue: the31st, countedFrom: 'fixed dates', steps: ['Chain', 'Mast', 'Horn'], technician: 'Tom' },
      { id: 'P04', equipment: 'LIFT', name: 'Yearly inspection', every: 1, unit: 'years', firstDue: addDays(today, 40), countedFrom: 'fixed dates', daysBefore: 30, certificate: true, steps: ['Load test', 'Brakes'] },
      { id: 'P05', equipment: 'PRESS', name: 'Oil the press', every: 3, unit: 'months', firstDue: addDays(today, 10), daysBefore: 14, parts: [{ item: 'OIL', quantity: '1.5' }, { item: 'FILTER', quantity: '1' }] },
      { id: 'P06', equipment: 'PRESS', name: 'Check the pressure', every: 2, unit: 'weeks', firstDue: addDays(today, -20), countedFrom: 'fixed dates', daysBefore: 3, steps: ['Pressure', 'Leaks'] },
      { id: 'P07', equipment: 'VAN', name: 'Tyres and lights', every: 45, unit: 'days', firstDue: addDays(today, -5), daysBefore: 44, steps: ['Tyres', 'Lights'] },
      { id: 'P08', equipment: 'VAN', name: 'Official test', every: 6, unit: 'months', firstDue: addTime(today, -4, 'months'), countedFrom: 'fixed dates', certificate: true },
      { id: 'P09', equipment: 'DRILL', name: 'Grease the drill', every: 10, unit: 'days', firstDue: addDays(today, 4), daysBefore: 9, parts: [{ item: 'OIL', quantity: '0.1', unit: 'gallon' }] },
      { id: 'P10', equipment: 'DRILL', name: 'Measure the play', every: 3, unit: 'days', firstDue: today, countedFrom: 'fixed dates' },
      { id: 'P11', equipment: 'SAW', name: 'Align the fence', every: 60, unit: 'days', firstDue: addDays(today, -100), active: false, steps: ['Fence'] },
    ],
  };
  if (!meters) return withoutMeters;
  const { machines, plans, ...rest } = withoutMeters;
  return { machines: [...machines, ANOTHER_SAW].map(withMeter), plans: [...plans, ...plansByMeter(today)], ...rest };
};

/** Puts the workplace into a model. The app's test creates the same records in the app. */
export function furnish(workshop: Workshop, { machines, items, warehouses, plans }: Workplace) {
  const answers = [
    ...machines.map((machine) => workshop.saveEquipment(machine)),
    ...items.flatMap(({ units = {}, ...item }) => [workshop.saveItem(item), ...Object.entries(units).map(([unit, holds]) => workshop.saveUnit(item.code, unit, holds))]),
    ...warehouses.map(({ code }) => workshop.saveWarehouse(code)),
    ...plans.map((plan) => workshop.savePlan(plan)),
  ];
  for (const { code, keeper } of warehouses) workshop.saveKeeper(code, keeper);
  const refused = answers.find((answer) => !answer.ok);
  if (refused) throw new Error(`The workplace was refused: ${JSON.stringify(refused)}`);
}

// ---- Steps ----

type Deed =
  /** A run of the hourly check. */
  | { do: 'check' }
  /** With `standsStill: false` there is a time, and no tick beside it. */
  | { do: 'report a fault'; equipment: string; what: string; standsStillSince?: number; standsStill?: boolean }
  | { do: 'save a job'; job: NewJob }
  | { do: 'make a job now'; plan: string }
  | { do: 'edit a job'; job: string; patch: JobPatch }
  | { do: 'set a step'; job: string; step: number; result: Result | null; note: string | null }
  | { do: 'add a step'; job: string; what: string }
  | { do: 'remove a step'; job: string; step: number }
  | { do: 'add a part'; job: string; part: PartWanted }
  | { do: 'remove a part'; job: string; part: number }
  | { do: 'start'; job: string; stops: boolean }
  | { do: 'finish'; job: string; how: Finishing }
  | { do: 'cancel'; job: string; reason?: string; runsAgain?: RunsAgain }
  | { do: 'reopen'; job: string }
  | { do: 'stands still'; equipment: string; cause: Cause; since: number }
  | { do: 'runs again'; equipment: string; since: number }
  | { do: 'enter a standstill'; equipment: string; from: number; to: number; cause: Cause }
  /** `from` says which: the one of this machine that begins then. */
  | { do: 'correct a standstill'; equipment: string; from: number; to: number; cause: Cause }
  | { do: 'delete a standstill'; equipment: string; from: number }
  /** Everything a plan has, also what stays. */
  | { do: 'change a plan'; plan: Plan }
  | { do: 'switch a machine'; equipment: string; active: boolean }
  /** A machine that nothing names yet. */
  | { do: 'enter a machine'; equipment: string; responsible: string; meter?: string }
  | { do: 'delete a machine'; equipment: string }
  | { do: 'ask for parts'; job: string; warehouse: string }
  /** The whole movement. The model names the drafts of Ask for Parts J000007-1, J000007-2 and so on. */
  | { do: 'save a movement'; movement: WorkshopMovement & { date: Day } }
  | { do: 'post'; movement: string }
  | { do: 'reverse'; movement: string; as: string }
  | { do: 'delete a movement'; movement: string }
  | MeterStep;
export type WorkshopStep = Deed & {
  /** In milliseconds. Later than the step before. */
  at: number;
  by: Name;
};

/** Plays one step on a model, whose clock stands at `step.at`. */
export function playWorkshop(workshop: Workshop, step: WorkshopStep): WorkshopAnswer | Answer {
  const by = personCalled(step.by);
  if (isMeterStep(step)) return playMeters(workshop, step, by);
  const standstill = (equipment: string, from: number) => workshop.standstills().find((one) => one.equipment === equipment && one.from === from)!.id;
  switch (step.do) {
    case 'check': return workshop.checkMaintenance();
    case 'report a fault': return workshop.reportFault(step, by);
    case 'save a job': return workshop.saveJob(step.job, by);
    case 'make a job now': return workshop.makeJobNow(step.plan, by);
    case 'edit a job': return workshop.editJob(step.job, step.patch, by);
    case 'set a step': return workshop.setStep(step.job, step.step, step, by);
    case 'add a step': return workshop.addStep(step.job, step.what, by);
    case 'remove a step': return workshop.removeStep(step.job, step.step, by);
    case 'add a part': return workshop.addPart(step.job, step.part, by);
    case 'remove a part': return workshop.removePart(step.job, step.part, by);
    case 'start': return workshop.startJob(step.job, step, by);
    case 'finish': return workshop.finishJob(step.job, step.how, by);
    case 'cancel': return workshop.cancelJob(step.job, step, by);
    case 'reopen': return workshop.reopenJob(step.job, by);
    case 'stands still': return workshop.standsStill(step.equipment, step, by);
    case 'runs again': return workshop.runsAgain(step.equipment, step, by);
    case 'enter a standstill': return workshop.enterStandstill(step, by);
    case 'correct a standstill': return workshop.correctStandstill(standstill(step.equipment, step.from), { to: step.to, cause: step.cause }, by);
    case 'delete a standstill': return workshop.deleteStandstill(standstill(step.equipment, step.from), by);
    case 'change a plan': return workshop.savePlan(step.plan, by);
    case 'switch a machine': {
      const { responsible, meter } = workshop.equipment(step.equipment);
      return workshop.saveEquipment({ code: step.equipment, responsible, meter, active: step.active }, by);
    }
    case 'enter a machine': return workshop.saveEquipment({ code: step.equipment, responsible: step.responsible, meter: step.meter }, by);
    case 'delete a machine': return workshop.deleteEquipment(step.equipment, by);
    case 'ask for parts': return workshop.askForParts(step.job, step.warehouse, by);
    case 'save a movement': return workshop.save(step.movement, by.sets);
    case 'post': return workshop.post(step.movement, by.sets);
    case 'reverse': return workshop.reverse(step.movement, step.as, { by: PEOPLE[step.by] as never[] });
    case 'delete a movement': return workshop.deleteMovement(step.movement);
  }
}

// ---- The generator ----

export const WORKSHOP_KINDS = [
  'faults', 'by hand', 'make now', 'cancel', 'reopen', 'standstills', 'parts', 'plan changes', 'machines that rest', 'machines that come and go',
  'extra steps',
  /** With `meters` only. */
  'corrected readings', 'deleted readings', 'new meters', 'copied plans',
  /** Not things that people do, but how they do the others. */
  'days in the past', 'refusals',
] as const;
export type WorkshopKind = (typeof WORKSHOP_KINDS)[number];

export interface WorkshopStoryOptions {
  seed: number;
  /** The first day. */
  today: Day;
  /** A year when left out. */
  days?: number;
  /** Everything is on unless switched off. */
  kinds?: Partial<Record<WorkshopKind, boolean>>;
  /** The organization's. The days of a story are days there. */
  timeZone?: string;
  /** Machines with a meter, and plans that go by it. Give `workplace` the same. */
  meters?: boolean;
}

/**
 * With `refusals`, the story also holds steps that break a rule, by accident or on purpose. Without, every step is accepted. The seed is
 * printed when the test fails.
 */
export function workshopStory(options: WorkshopStoryOptions): WorkshopStep[] {
  nameOnFailure(options, 'workshopStory');
  const { seed, today: firstDay, days = 365, kinds = {}, timeZone = 'UTC', meters = false } = options;
  const { between, chance, pick } = dice(seed);
  const on = (kind: WorkshopKind) => kinds[kind] !== false;
  /** Now and then something goes wrong, if the story may hold refusals. */
  const slip = (share: number) => on('refusals') && chance(share);
  const places = workplace(firstDay, meters);

  // The story is played while it is written, so that most of it makes sense.
  let moment = momentAt(firstDay, '00:00', timeZone);
  let day = firstDay;
  const steps: WorkshopStep[] = [];
  const workshop = createWorkshop({ timeZone, now: () => moment });
  furnish(workshop, places);

  /** Some time later on the same day. */
  const wait = (most = 40) => {
    const next = moment + between(1, most * 60) * 1000;
    if (dayAt(next, timeZone) === day) moment = next;
    else moment += 1;
  };
  /** Adds the step, or leaves it out when it is refused and refusals are switched off. */
  const tell = (by: Name, deed: Deed) => {
    wait();
    const step: WorkshopStep = { ...deed, at: moment, by };
    const answer = playWorkshop(workshop, step);
    if (answer.ok || on('refusals')) steps.push(step);
    return answer;
  };

  const byMeter = meters ? meterTellers({ between, chance, pick, workshop, firstDay, today: () => day, slip, on, tell }) : null;

  const technician = () => pick(['Priya', 'Tom', 'Tom', 'Dana'] as const);
  const allJobs = () => workshop.jobs().map((id) => workshop.job(id));
  const isUnfinished = ({ status }: Job) => status === 'open' || status === 'in progress';
  const unfinished = () => allJobs().filter(isUnfinished);
  const running = () => places.machines.map(({ code }) => workshop.equipment(code)).filter(({ active }) => active);
  const standing = () => running().filter(({ standingSince }) => standingSince !== null);
  /** A moment since then, up to now. */
  const since = (from: number) => between(Math.ceil(from / MINUTE), Math.floor(moment / MINUTE)) * MINUTE;
  const daysSince = (earlier: Day) => numberOf(day) - numberOf(earlier);

  // ---- Working on a job ----

  const answerFor = (equipment: string, workDay: Day): RunsAgain | undefined => {
    const from = workshop.equipment(equipment).standingSince;
    if (slip(0.02)) return { no: moment };
    // For a machine that runs the answer changes nothing.
    if (from === null) return chance(0.1) ? true : undefined;
    if (chance(0.25)) return undefined;
    if (slip(0.05)) return from - between(1, 60) * MINUTE;
    return workDay === day && chance(0.5) ? true : since(from);
  };
  const setSteps = (job: Job) => {
    for (const { step, result } of job.steps) {
      if (result !== null && !(job.startedAt !== null && chance(0.2))) continue;
      if (slip(0.03)) continue;
      const found = pick(['OK', 'OK', 'OK', 'OK', 'OK', 'OK', 'does not apply', 'put right', 'not OK', 'not OK'] as const);
      const note = (found === 'put right' || found === 'not OK') && !slip(0.05) ? pick(['worn', 'loose', 'cracked']) : null;
      tell(technician(), { do: 'set a step', job: job.id, step, result: found, note });
    }
  };
  /** A plan with a run asks for a reading; for any other job of a machine with a meter it may be given. */
  const readingFor = ({ equipment, plan }: Job, workDay: Day): Finishing => {
    if (!byMeter) return {};
    // One cannot be kept, and is refused.
    if (workshop.equipment(equipment).meter === undefined) return slip(0.03) ? { reading: '12' } : {};
    const isAskedFor = plan !== null && workshop.plan(plan).run !== undefined;
    return (isAskedFor ? slip(0.04) : chance(0.7)) ? {} : { reading: byMeter.valueOn(equipment, workDay) };
  };
  const finish = (job: Job) => {
    setSteps(job);
    const before = job.plan === null ? undefined : allJobs().filter(({ plan, number }) => plan === job.plan && number < job.number).at(-1);
    const earliest = [addDays(day, -12), job.faultOn, before?.doneOn ?? before?.cancelledOn].filter((one) => one != null).sort().at(-1)!;
    const inThePast = on('days in the past') && chance(0.25);
    const workDay = slip(0.03) ? addDays(day, 1) : slip(0.04) ? addDays(earliest, -1) : inThePast ? addDays(day, -between(0, daysSince(earliest))) : day;
    const how: Finishing = {
      ...(workDay === day && chance(0.5) ? {} : { day: workDay }),
      ...(slip(0.05) ? {} : { workDone: pick(['Cleaned', 'New part', 'Adjusted']), certificate: true }),
      ...(chance(0.6) ? { hoursWorked: (between(1, 32) / 4).toFixed(2) } : {}),
      ...(chance(0.9) ? { runsAgain: answerFor(job.equipment, workDay) } : {}),
      ...readingFor(job, workDay),
    };
    if (how.runsAgain === undefined) delete how.runsAgain;
    tell(slip(0.02) ? 'Emil' : technician(), { do: 'finish', job: job.id, how });
  };
  /** Rule 157 looks at the plan as it is now, so jobs whose plan rests or was changed are cancelled more often. */
  const planMoved = ({ plan, due, dueAt }: Job) => {
    if (plan === null) return false;
    const { active, nextDue, nextDueAt } = workshop.plan(plan);
    return active === false || nextDue !== due || nextDueAt !== dueAt;
  };
  const cancel = (job: Job) => {
    const runsAgain = answerFor(job.equipment, day);
    const reason = slip(0.05) ? undefined : pick(['Not this time', 'Reported twice', 'No time']);
    const by = job.plan !== null && !slip(0.1) ? 'Dana' : technician();
    tell(by, { do: 'cancel', job: job.id, ...(reason && { reason }), ...(runsAgain !== undefined && { runsAgain }) });
  };
  /** Rule 157, where a plan has a run: of a job that is due by one of the two, and of a plan that was made shorter while its job waits. */
  const notThisTime = () => {
    for (const job of unfinished()) if (job.plan !== null && byMeter!.isDue(workshop.plan(job.plan)) && chance(0.05)) cancel(job);
  };
  const makeShorter = () => {
    const waiting = unfinished().filter((job) => job.plan !== null && !planMoved(job));
    if (waiting.length === 0) return;
    const job = pick(waiting);
    const { nextDue: _, nextDueAt: __, lastDone: ___, unfinished: ____, ...plan } = workshop.plan(job.plan!);
    const { ok } = tell('Dana', { do: 'change a plan', plan: { ...plan, ...byMeter!.shorter(plan) } });
    if (ok && on('cancel') && chance(0.5)) cancel(job);
  };
  const start = (job: Job) => tell(technician(), { do: 'start', job: job.id, stops: on('standstills') && chance(0.3) });
  const changeSteps = (job: Job) => {
    const removable = job.steps.filter(({ fromSystem, repair }) => (!fromSystem && repair === null) || slip(0.3));
    if (removable.length > 0 && chance(0.5)) tell(technician(), { do: 'remove a step', job: job.id, step: pick(removable).step });
    else tell(technician(), { do: 'add a step', job: job.id, what: pick(['Sweep the floor', 'Check the horn']) });
  };
  const work = () => {
    for (const { id } of unfinished()) {
      const job = workshop.job(id);
      const early = job.plannedFor !== null && job.plannedFor > day;
      if (chance(early ? 0.05 : 0.25)) finish(job);
      else if (job.status === 'open' && chance(early ? 0.02 : 0.1)) start(job);
      else if (on('cancel') && chance(planMoved(job) ? 0.15 : job.dueAt !== null ? 0.06 : 0.02)) cancel(job);
      else if (on('extra steps') && chance(0.03)) changeSteps(job);
      else if (chance(0.02)) {
        tell(technician(), { do: 'edit a job', job: id, patch: pick([{ assignedTo: pick(['Priya', 'Tom']) }, { plannedFor: addDays(day, between(0, 5)) }, { due: addDays(day, between(-3, 3)) }]) });
      }
    }
    if (slip(0.03) && steps.length > 0) {
      const closed = allJobs().filter((job) => !isUnfinished(job));
      if (closed.length > 0) pick([finish, start])(pick(closed));
    }
  };

  // ---- What else happens ----

  const reportFault = () => {
    const machine = slip(0.05) ? { code: pick(places.machines).code } : pick(running());
    const stands = on('standstills') && chance(0.6);
    const noTick = stands && slip(0.05);
    tell(pick(['Emil', 'Eva', 'Tom'] as const), {
      do: 'report a fault', equipment: machine.code, what: pick(['It rattles', 'It leaks', 'It does not start']),
      ...(stands ? { standsStillSince: moment - between(0, 200) * MINUTE } : {}), ...(noTick ? { standsStill: false } : {}),
    });
  };
  const saveByHand = () => tell(technician(), {
    do: 'save a job',
    job: {
      kind: pick(['maintenance', 'repair']), equipment: pick(running()).code, what: 'Paint the housing', plan: chance(0.2) ? 'P01' : undefined,
      due: chance(0.6) ? addDays(day, between(-2, 14)) : undefined, plannedFor: day, assignedTo: chance(0.5) ? 'Tom' : undefined,
      steps: chance(0.5) ? ['Sand it', 'Paint it'] : [], parts: chance(0.3) ? [{ item: 'BELT', quantity: '1', unit: 'box' }] : [],
    },
  });
  const allPlans = () => workshop.plans().map((id) => workshop.plan(id));
  const makeNow = () => {
    const plans = allPlans().filter(({ id, equipment }) => slip(0.1) || (workshop.plan(id).active !== false && workshop.equipment(equipment).active));
    if (plans.length > 0) tell(technician(), { do: 'make a job now', plan: pick(plans).id });
  };
  const reopen = () => {
    const closed = allJobs().filter((job) => !isUnfinished(job));
    const last = closed.filter((job) => job.plan === null || !allJobs().some(({ plan, number }) => plan === job.plan && number > job.number));
    const from = slip(0.2) ? closed : last.filter(({ equipment }) => workshop.equipment(equipment).active);
    if (from.length > 0) tell(slip(0.1) ? 'Tom' : 'Dana', { do: 'reopen', job: pick(from.slice(-15)).id });
  };
  const standstill = () => {
    const quiet = running().filter(({ standingSince }) => standingSince === null);
    const ended = workshop.standstills().filter(({ to }) => to !== null);
    const cause = pick(['breakdown', 'maintenance', 'other'] as const);
    pick([
      () => {
        const from = slip(0.1) ? places.machines : quiet;
        return from.length > 0 && tell(technician(), { do: 'stands still', equipment: pick(from).code, cause, since: moment - between(0, 90) * MINUTE });
      },
      () => {
        const from = moment - between(60, 20 * 1440) * MINUTE;
        return tell('Dana', { do: 'enter a standstill', equipment: pick(places.machines).code, from, to: Math.min(moment, from + between(slip(0.1) ? 0 : 1, 600) * MINUTE), cause });
      },
      () => {
        if (ended.length === 0) return;
        const { equipment, from, to } = pick(ended.slice(-10));
        return chance(0.2)
          ? tell('Dana', { do: 'delete a standstill', equipment, from })
          : tell(slip(0.1) ? 'Tom' : 'Dana', { do: 'correct a standstill', equipment, from, to: to! + between(-30, 30) * MINUTE, cause });
      },
    ])();
  };
  const runAgain = () => {
    for (const { code, standingSince } of standing()) {
      if (chance(0.2)) tell(technician(), { do: 'runs again', equipment: code, since: chance(0.6) ? moment : since(standingSince!) });
    }
  };
  /** A plan is changed also while it has a job, which stays as it is. */
  const changePlan = () => {
    const { nextDue: _, nextDueAt: __, lastDone: ___, unfinished: ____, ...plan } = pick(allPlans());
    const { every, firstDue } = plan;
    const patch: Partial<Plan>[] = [
      { active: plan.active === false }, { active: true }, { technician: pick(['Priya', 'Tom', undefined]) },
      ...(every === undefined || firstDue === undefined ? [] : [{ every: Math.max(1, every + between(-1, 2)) }, { firstDue: addDays(firstDue, between(-5, 5)) }, { daysBefore: between(0, slip(0.5) ? 60 : 1) }]),
      { steps: ['Look', 'Listen'] }, { certificate: !plan.certificate },
      ...(plan.run === undefined || slip(0.2) ? [{ countedFrom: plan.countedFrom === 'fixed dates' ? 'when it was done' : 'fixed dates' } as const] : []),
      ...(byMeter ? byMeter.planPatches(plan) : []),
    ];
    tell(slip(0.05) ? 'Tom' : 'Dana', { do: 'change a plan', plan: { ...plan, ...pick(patch) } });
  };
  const switchMachine = () => {
    for (const { code } of places.machines) {
      const { active } = workshop.equipment(code);
      if (!active) {
        if (chance(0.15)) tell('Dana', { do: 'switch a machine', equipment: code, active: true });
        continue;
      }
      const busy = unfinished().some(({ equipment }) => equipment === code);
      if (chance(busy ? (slip(0.05) ? 0.2 : 0) : 0.04) && running().length > 2) tell('Dana', { do: 'switch a machine', equipment: code, active: false });
    }
  };

  /** One more machine than the workplace has: now it is there, now it is not. Those with a plan are never deleted. */
  const comeAndGo = () => {
    const code = slip(0.2) ? pick(places.machines).code : 'SPARE';
    if (workshop.machines().includes(code)) tell(slip(0.05) ? 'Tom' : 'Dana', { do: 'delete a machine', equipment: code });
    else tell('Dana', { do: 'enter a machine', equipment: code, responsible: 'Tom', ...(byMeter && chance(0.5) ? { meter: 'hours' } : {}) });
  };

  // ---- Parts ----

  let movements = 0;
  const newId = () => `M${String(++movements).padStart(5, '0')}`;
  const saveAndPost = (movement: Omit<WorkshopMovement, 'id' | 'date'>, by: Name = 'Marcus') => {
    const id = newId();
    if (tell(by, { do: 'save a movement', movement: { id, date: day, ...movement } }).ok) tell(by, { do: 'post', movement: id });
  };
  const some = (): PartWanted => pick([
    { item: 'FILTER', quantity: String(between(1, 3)) }, { item: 'BELT', quantity: '1' }, { item: 'BELT', quantity: '1', unit: 'box' },
    { item: 'OIL', quantity: (between(1, 400) / 100).toFixed(2) }, { item: 'OIL', quantity: '0.25', unit: 'gallon' },
  ]);
  const refill = () => saveAndPost({
    type: 'receipt', reason: 'purchase', to: 'MAIN', lines: [{ item: 'FILTER', quantity: 40 }, { item: 'BELT', quantity: 30 }, { item: 'OIL', quantity: '40.5' }],
    // Emptied, as a purchase names no machine (rule 173).
    ...(chance(0.3) ? { equipment: 'SAW' } : {}),
  });
  const askForParts = () => {
    for (const job of unfinished()) {
      if (chance(0.03)) tell(technician(), { do: 'add a part', job: job.id, part: some() });
      const removable = job.parts.filter(({ asked }) => asked === null || slip(0.3));
      if (removable.length > 0 && chance(0.03)) tell(technician(), { do: 'remove a part', job: job.id, part: pick(removable).part });
      if (job.parts.length > 0 && chance(0.15)) tell(technician(), { do: 'ask for parts', job: job.id, warehouse: slip(0.05) ? 'SHOP' : 'MAIN' });
    }
  };
  const handOut = () => {
    for (const id of workshop.movements()) {
      const { status, lines, type, reason, from, to, date, job, equipment } = workshop.movement(id);
      if (status !== 'draft' || !chance(0.4)) continue;
      if (chance(0.15)) {
        tell('Marcus', { do: 'delete a movement', movement: id });
        continue;
      }
      if (chance(0.3)) {
        // One line is handed out in another quantity, left out, or joined by another.
        const [first, ...rest] = lines;
        const changed = pick([[{ ...first, quantity: String(between(1, 4)) }, ...rest], ...(rest.length > 0 ? [rest] : []), [...lines, some()]]);
        tell('Marcus', { do: 'save a movement', movement: { id, type, reason, from, to, date, lines: changed, ...(job !== null ? { job } : equipment !== null ? { equipment } : {}) } });
      }
      tell('Marcus', { do: 'post', movement: id });
    }
  };
  const bringBack = () => {
    const used = allJobs().slice(-30).map(({ id }) => ({ id, parts: Object.entries(workshop.usedOnJob(id)).filter(([, quantity]) => Number(quantity) >= 1) })).filter(({ parts }) => parts.length > 0);
    if (used.length === 0) return;
    const { id, parts } = pick(used);
    saveAndPost({ type: 'receipt', reason: 'brought back', to: 'MAIN', lines: [{ item: pick(parts)[0], quantity: 1 }], job: id });
  };
  const useWithoutJob = () => {
    const { code } = pick(places.machines);
    const shapes: Omit<WorkshopMovement, 'id' | 'date' | 'lines'>[] = [
      { type: 'issue', reason: 'own use', from: 'MAIN' }, { type: 'issue', reason: 'own use', from: 'MAIN' }, { type: 'issue', reason: 'sample', from: 'MAIN' },
      { type: 'transfer', from: 'MAIN', to: 'SHOP' },
    ];
    saveAndPost({ ...pick(shapes), lines: [some()], equipment: code });
  };
  const reverse = () => {
    const posted = workshop.movements().map((id) => workshop.movement(id)).filter(({ status, type }) => status === 'posted' && (type === 'issue' || slip(0.1)));
    if (posted.length > 0) tell(slip(0.1) ? 'Marcus' : 'Sofia', { do: 'reverse', movement: pick(posted.slice(-20)).id, as: newId() });
  };

  // ---- A year, day by day ----

  for (let n = 0; n < days; n++) {
    day = addDays(firstDay, n);
    moment = momentAt(day, chance(0.5) ? '00:00' : '05:30', timeZone);
    byMeter?.aDayGoesBy();
    // On some days no server is up.
    if (!chance(0.05)) tell('Dana', { do: 'check' });
    moment = Math.max(moment, momentAt(day, '07:00', timeZone));
    if (on('parts') && n % 40 === 0) refill();
    const happenings: [share: number, happens: () => unknown, kind?: WorkshopKind][] = [
      [1, work],
      [0.08, reportFault, 'faults'],
      [0.03, saveByHand, 'by hand'],
      [0.03, makeNow, 'make now'],
      [0.04, reopen, 'reopen'],
      [0.08, standstill, 'standstills'],
      [1, runAgain, 'standstills'],
      [0.06, changePlan, 'plan changes'],
      [0.3, switchMachine, 'machines that rest'],
      [0.03, comeAndGo, 'machines that come and go'],
      [0.6, askForParts, 'parts'],
      [0.6, handOut, 'parts'],
      [0.05, bringBack, 'parts'],
      [0.04, useWithoutJob, 'parts'],
      [0.03, reverse, 'parts'],
      ...(byMeter ? [
        [1, byMeter.enterReadings], [1, byMeter.putRight], [0.08, byMeter.correct, 'corrected readings'], [0.06, byMeter.takeBack, 'deleted readings'],
        [0.03, byMeter.replaceMeter, 'new meters'], [0.03, byMeter.copyPlan, 'copied plans'],
        [1, notThisTime, 'cancel'], [0.05, makeShorter, 'plan changes'],
      ] as [number, () => unknown, WorkshopKind?][] : []),
    ];
    while (happenings.length > 0) {
      const [[share, happens, kind]] = happenings.splice(between(0, happenings.length - 1), 1);
      if (chance(share) && (kind === undefined || on(kind))) happens();
    }
    if (chance(0.15)) tell('Dana', { do: 'check' });
  }
  return steps;
}
