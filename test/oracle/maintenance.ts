/**
 * Maintenance, rules 151 to 173 of docs/stages/06-equipment/design.md, by time and by meter, a second time, to check the app against.
 * Written from the design alone. ⛔ A card that writes the app's maintenance does not edit it.
 *
 * *Last done on*, whether a part has been asked for and what was used are kept nowhere: each is worked out from the jobs and movements
 * when it is asked for. *Next due* is kept, because it is worked out only at certain moments (rules 154 and 156): a reading that no job
 * wrote does not move it. One call runs after the other, and a refused call changes nothing.
 */
import { addDays, addTime, dayAt, MINUTE, type TimeUnit } from './calendar';
import { formatDecimal, parseDecimal, PLACES } from './decimal';
import { mayInWorkshop, WORKSHOP_ADMINISTRATOR, type WorkshopAct, type WorkshopSet } from './maintenance-roles';
import { createMaking } from './making';
import { createQuality } from './quality';
import { createMeters, meterNumber, type Reading } from './meters';
import type { ModelOptions } from './model';
import { ADMINISTRATOR, type PermissionSet } from './roles';
import { compare, createStock, type Answer, type Broken, type Day, type Decimal, type Movement, type Stock } from './stock';
import { createTrade } from './trade';

export type { WorkshopSet } from './maintenance-roles';
export type { Reading } from './meters';

/** Who does something. Notices go to people, so a name is needed beside the permission sets. */
export interface Person { user: string; sets: WorkshopSet[] }
const ADMIN: Person = { user: 'Administrator', sets: WORKSHOP_ADMINISTRATOR };

export interface Equipment {
  code: string;
  responsible: string;
  /** The unit of its meter: `hours`, `kilometres`. Left out when it has none. */
  meter?: string;
  active?: boolean;
}
export interface PartWanted { item: string; quantity: Decimal; unit?: string }
export interface Plan {
  id: string;
  equipment: string;
  /** The jobs are called so too. */
  name: string;
  every?: number;
  unit?: TimeUnit;
  /** *When it was done* when left out. */
  countedFrom?: 'when it was done' | 'fixed dates';
  firstDue?: Day;
  daysBefore?: number;
  /** *Or every* so much run. */
  run?: Decimal;
  /** Left out, it is the machine's run plus the interval at the moment at which the plan is saved. */
  firstDueAt?: Decimal;
  runBefore?: Decimal;
  technician?: string;
  certificate?: boolean;
  steps?: string[];
  parts?: PartWanted[];
  active?: boolean;
}
export type Result = 'OK' | 'put right' | 'not OK' | 'does not apply';
export type JobStatus = 'open' | 'in progress' | 'done' | 'cancelled';
export type Cause = 'breakdown' | 'maintenance' | 'other';

/** A job somebody saves by hand. A plan that it names is ignored. */
export interface NewJob {
  kind: 'maintenance' | 'repair';
  equipment: string;
  plan?: string;
  what: string;
  due?: Day;
  plannedFor?: Day;
  assignedTo?: string;
  steps?: string[];
  parts?: PartWanted[];
}
/** What a person can change on an unfinished job. `due` is ignored on a job with a plan. */
export type JobPatch = Partial<{ what: string; due: Day | null; plannedFor: Day; assignedTo: string | null; workDone: string; hoursWorked: Decimal; certificate: boolean }>;

export interface JobStep {
  step: number;
  what: string;
  result: Result | null;
  note: string | null;
  /** The repair it went into (rule 165). */
  repair: string | null;
  /** From the plan, or from the job that found the repair. Such a step stays, with its words. */
  fromSystem: boolean;
}
export interface JobPart {
  part: number;
  item: string;
  quantity: string;
  unit: string | null;
  /** The line of the movement on which it was asked for, while that is in force or can still be posted. */
  asked: { movement: string; line: number } | null;
}
export interface Job {
  id: string;
  /** In the order in which the jobs were made. */
  number: number;
  kind: 'maintenance' | 'repair';
  equipment: string;
  plan: string | null;
  what: string;
  /** Only where the rules say who it is: Report a Fault, and the repair from a step that is not OK. */
  reportedBy: string | null;
  /** The day of a Report a Fault. */
  faultOn: Day | null;
  foundBy: string | null;
  due: Day | null;
  /** *Due at*, a run. */
  dueAt: string | null;
  overdue: boolean;
  plannedFor: Day | null;
  assignedTo: string | null;
  /** What the machine says while the job is unfinished, and no afterwards. */
  machineStandsStill: boolean;
  status: JobStatus;
  /** The moment at which Start was pressed. It stays, also after Reopen. */
  startedAt: number | null;
  workDone: string | null;
  hoursWorked: string | null;
  certificate: boolean;
  /** Whether the plan asked for one when the job was made (rule 161). */
  certificateRequired: boolean;
  doneOn: Day | null;
  /** The day on which Cancel was pressed. */
  cancelledOn: Day | null;
  /** On a cancelled job of a plan: whether it was due then, and so counts like one that was done (rule 157). */
  cancelledWhenDue: boolean | null;
  /** On a job that was cancelled when due: the day and the run from which *next due* is counted. A machine without any reading has no run. */
  skippedOn: Day | null;
  skippedAt: string | null;
  /** The value of the reading that Finish wrote. */
  reading: string | null;
  reason: string | null;
  steps: JobStep[];
  parts: JobPart[];
}
export interface Standstill {
  id: string;
  equipment: string;
  /** Moments, in whole minutes. */
  from: number;
  to: number | null;
  /** `null` until a check has seen one that is going on. */
  hours: string | null;
  cause: Cause;
  job: string | null;
}
export interface WorkshopNotice { to: string; about: 'assigned' | 'overdue' | 'done' | 'cancelled' | 'parts asked for'; job: string; movement?: string }

/** Whether the machine runs again: `true` for yes, now; a moment, for yes, since then; left out for no. */
export type RunsAgain = true | number | {
  /** No, and yet somebody entered since when (rule 170). */
  no: number;
};
export interface FaultReport { equipment: string; what: string; picture?: string; standsStill?: boolean; standsStillSince?: number }
export interface Finishing { day?: Day; workDone?: string; hoursWorked?: Decimal; certificate?: boolean; reading?: Decimal; runsAgain?: RunsAgain }

interface Done {
  /** The jobs or the draft that were made. Empty when there was nothing to make. */
  made?: string[];
  /** Make Job Now: the unfinished job that is there already. Report a Fault: the other unfinished repairs of the machine. */
  there?: string[];
  /** Report a Fault: who the repair went to. */
  wentTo?: string;
  /** Finish: the repair from the steps that are not OK. */
  repair?: string;
  /** Cancel: the draft issues for the job. */
  drafts?: string[];
  /** Those that were written. Replace Meter: the last one of the old meter and the first one of the new. */
  readings?: string[];
  /** Copy to Other Equipment: the new plans, and the machines that got none. */
  plans?: string[];
  leftOut?: string[];
}
interface Why {
  /** Rule 164: everything that is missing. */
  missing?: string[];
  /** Rule 151: the unfinished job. Rule 167: the later one. */
  job?: string;
  /** Rule 169: the one that would be overlapped. */
  overlaps?: { from: number; to: number | null };
}
export type WorkshopAnswer = ({ ok: true } & Done) | ({ ok: false; rule: Broken; says: string } & Why);

class Refused extends Error {
  constructor(readonly rule: Broken, message: string, readonly why: Why = {}) {
    super(message);
  }
}
const refuse = (...why: ConstructorParameters<typeof Refused>): never => {
  throw new Refused(...why);
};

/** A movement may name a machine, or a job (rule 173). */
export type WorkshopMovement = Movement & { equipment?: string; job?: string };

/** What `editJob` writes as it is given. */
const WRITABLE = ['what', 'plannedFor', 'assignedTo', 'workDone', 'certificate'];
const MAX_STEPS = 100;
const MAX_PARTS = 50;
/** Rule 168. */
const A_TRILLION = 10n ** BigInt(12 + PLACES);
/** Rule 155: the days of an interval, as far as making a job beforehand goes. */
const DAYS: Record<TimeUnit, number> = { days: 1, weeks: 7, months: 28, years: 365 };

type StoredPart = Omit<JobPart, 'asked'> & { link: { movement: string; line: number } | null };
interface StoredJob extends Omit<Job, 'parts' | 'machineStandsStill' | 'reading'> { parts: StoredPart[]; cost: bigint | null; lastStep: number; lastPart: number; drafts: number }
interface StoredStandstill extends Omit<Standstill, 'hours'> { minutesAtCheck: number | null }
type StoredPlan = Plan & { daysBefore: number; nextDue: Day | null; nextDueAt: string | null };
type StoredEquipment = Equipment & { active: boolean };

/** Rule 171. */
export const hoursOf = (minutes: number): string => {
  const hundredths = Math.floor((minutes * 100 + 30) / 60);
  return formatDecimal(BigInt(hundredths) * 10n ** BigInt(PLACES - 2));
};

/** Whether a run is higher than another one. One that is not there is not. */
const isAbove = (run: string | null, than: string | null) => run !== null && than !== null && parseDecimal(run)! > parseDecimal(than)!;
const plus = (run: string, more: Decimal | bigint) => formatDecimal(parseDecimal(run)! + (typeof more === 'bigint' ? more : parseDecimal(more)!));

export type Workshop = ReturnType<typeof createWorkshop>;
/** The stock rules, buying and selling, making, maintenance and inspecting on top of them. */
export function createWorkshop({ currency = 'USD', ...options }: ModelOptions = {}) {
  const { calls, inside } = createStock(options);
  const trade = createTrade(inside, currency);
  const making = createMaking(inside);
  const maintenance = createMaintenance({ calls, inside }, options.timeZone);
  /** Rule 206 of the quality half. */
  const checkDevice = (code: string) => {
    if (!maintenance.equipment(code).active) return `${code} is not active`;
    const plans = maintenance.plans().map((id) => maintenance.plan(id)).filter((plan) => plan.equipment === code && plan.active !== false && plan.certificate);
    if (plans.length === 0) return `${code} has no plan that asks for a certificate`;
    const { run } = maintenance.equipment(code);
    const overdue = plans.find(({ nextDue, nextDueAt }) => (nextDue !== null && nextDue < inside.dayOf(inside.now())) || isAbove(run, nextDueAt));
    return overdue ? `${code} was due ${overdue.nextDue ?? ''} ${overdue.nextDueAt ?? ''}` : null;
  };
  return { ...calls, ...trade.calls, making: making.calls, ...maintenance, quality: createQuality(inside, trade.inside, making.inside, checkDevice) };
}

/** `currencyDecimals`: those of the organization's currency (rule 168). */
export function createMaintenance({ calls, inside }: Stock, timeZone = 'UTC', currencyDecimals = 2) {
  const { now, known, itemOf, movements } = inside;
  const today = (): Day => dayAt(now(), timeZone);

  const machines = new Map<string, StoredEquipment>();
  const plans = new Map<string, StoredPlan>();
  const jobs = new Map<string, StoredJob>();
  const standstills = new Map<string, StoredStandstill>();
  const keepers = new Map<string, string>();
  const pictures = new Map<string, string>();
  /** What a movement names. One that names nothing is not here. */
  const named = new Map<string, { equipment: string; job: string | null }>();
  const notices: WorkshopNotice[] = [];
  let standstillsBegun = 0;
  const meters = createMeters(refuse, today);

  // ---- Shared checks ----

  const answer = (work: () => Done | void): WorkshopAnswer => {
    try {
      return { ok: true, ...work() };
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      return { ok: false, rule: error.rule, says: error.message, ...error.why };
    }
  };
  const allow = ({ user, sets }: Person, act: WorkshopAct) => {
    if (!mayInWorkshop(sets, act)) refuse('role', `${user} (${sets.join(', ')}) may not ${act}`);
  };
  const machineOf = (code: string) => known(machines.get(code), `equipment ${code}`);
  const planOf = (id: string) => known(plans.get(id), `plan ${id}`);
  const jobOf = (id: string) => known(jobs.get(id), `job ${id}`);
  const readingOf = (id: string) => known(meters.find(id), `reading ${id}`);
  const standstillOf = (id: string) => known(standstills.get(id), `standstill ${id}`);

  const isUnfinished = ({ status }: StoredJob) => status === 'open' || status === 'in progress';
  const mustBeUnfinished = (job: StoredJob, rule: Broken = 'document') => {
    if (!isUnfinished(job)) refuse(rule, `${job.id} is already ${job.status}`);
  };
  /** Rule 151. */
  const mustBeActive = (equipment: string) => {
    if (!machineOf(equipment).active) refuse(151, `${equipment} is not active`);
  };
  /** In order of their numbers. */
  const jobsOf = (plan: string) => [...jobs.values()].filter((job) => job.plan === plan);
  const unfinishedOf = (plan: string) => jobsOf(plan).find(isUnfinished);

  const checkPart = ({ item, quantity, unit }: PartWanted) => {
    if (itemOf(item).kind === 'service') refuse('document', `${item} is not a stock item`);
    const size = parseDecimal(quantity);
    if (size === null || size <= 0n) refuse(1, `Not a quantity above zero with at most ${PLACES} decimals: ${quantity}`);
    return { item, quantity: formatDecimal(size!), unit: unit ?? null };
  };
  const checkHours = (hours: Decimal) => {
    const size = parseDecimal(hours);
    if (size === null || size <= 0n || size % 1000n !== 0n) refuse('document', `Not hours above zero with at most 2 decimals: ${hours}`);
    return formatDecimal(size!);
  };

  // ---- When something is due ----

  const counts = ({ status, cancelledWhenDue }: StoredJob) => status === 'done' || (status === 'cancelled' && cancelledWhenDue === true);
  const later = (a: Day, b: Day | null) => (b === null || a > b ? a : b);
  /** Rules 156 to 158, from the jobs as they are now. */
  const dateAfter = (last: StoredJob | undefined, { every, unit, countedFrom, firstDue }: StoredPlan): Day | null => {
    if (every === undefined || unit === undefined || firstDue === undefined) return null;
    if (!last) return firstDue;
    const day = (last.doneOn ?? last.skippedOn)!;
    if (countedFrom !== 'fixed dates') return addTime(day, every, unit);
    const passed = last.status === 'done' ? later(day, last.due) : day;
    let times = 0;
    while (addTime(firstDue, times * every, unit) <= passed) times++;
    return addTime(firstDue, times * every, unit);
  };
  /** Rules 156 and 157, from the jobs and the readings as they are now. */
  const runAfter = (last: StoredJob | undefined, { run, firstDueAt }: StoredPlan): string | null => {
    if (run === undefined) return null;
    const from = last?.status === 'done' ? (meters.ofJob(last.id) ?? meters.newest(last.equipment, last.doneOn!))?.run : last?.skippedAt;
    return from == null ? String(firstDueAt) : plus(from, run);
  };
  /** Called by what the design names: a plan that gets other times or runs, Finish, Cancel of a job that is due, Reopen, and Correct Reading. */
  const workOutNextDue = (plan: StoredPlan) => {
    const last = jobsOf(plan.id).filter(counts).at(-1);
    Object.assign(plan, { nextDue: dateAfter(last, plan), nextDueAt: runAfter(last, plan) });
  };
  const runNow = (equipment: string) => meters.newest(equipment)?.run ?? null;
  /** Both by the plan as it is now, active or not. */
  const isDueByDate = ({ nextDue, daysBefore }: StoredPlan) => nextDue !== null && today() >= addDays(nextDue, -daysBefore);
  const isDueByRun = ({ equipment, nextDueAt, runBefore = 0 }: StoredPlan) => {
    const run = runNow(equipment);
    return run !== null && nextDueAt !== null && !isAbove(nextDueAt, plus(run, runBefore));
  };
  const isDue = (plan: StoredPlan) => isDueByDate(plan) || isDueByRun(plan);
  /**
   * Rule 157: what a job skips that is cancelled when due. Of the date and the run, one that is reached counts as due, by the job or by the
   * plan, whichever comes first; one that is not reached starts again from now.
   */
  const skippedBy = ({ due, dueAt, equipment }: StoredJob, plan: StoredPlan) => {
    const { nextDue, nextDueAt } = plan;
    const run = runNow(equipment);
    const day = due !== null && nextDue !== null && due < nextDue ? due : nextDue;
    const at = isAbove(nextDueAt, dueAt) ? dueAt : nextDueAt;
    return {
      skippedOn: isDueByDate(plan) ? later(today(), day) : today(),
      skippedAt: isDueByRun(plan) && isAbove(at, run) ? at : run,
    };
  };
  /** Rule 159. */
  const getsAJob = (plan: StoredPlan) => plan.active !== false && machineOf(plan.equipment).active && !unfinishedOf(plan.id) && isDue(plan);
  /** Rule 160. */
  const isLate = ({ equipment, due, dueAt }: StoredJob) => (due !== null && today() > due) || isAbove(runNow(equipment), dueAt);

  /** Rule 155. What belongs to a time or a run that the plan does not have is left away. */
  const checkPlan = ({ every, unit, firstDue, daysBefore = 0, run, firstDueAt, runBefore = 0, ...plan }: Plan): StoredPlan => {
    const { equipment, steps = [], parts = [] } = plan;
    const byTime = every !== undefined && unit !== undefined;
    if (!byTime && run === undefined) refuse(155, 'A plan needs a time or a run');
    const kept: StoredPlan = { ...structuredClone(plan), daysBefore: 0, nextDue: null, nextDueAt: null };
    if (byTime) {
      if (!Number.isInteger(every) || every < 1 || every > 999) refuse(155, `Not a whole number from 1 to 999: ${every}`);
      if (firstDue === undefined) refuse(155, 'A plan by time needs *first due on*');
      const most = every * DAYS[unit] - 1;
      if (!Number.isInteger(daysBefore) || daysBefore < 0 || daysBefore > most) refuse(155, `Made 0 to ${most} days before, not ${daysBefore}`);
      Object.assign(kept, { every, unit, firstDue, daysBefore });
    }
    if (run !== undefined) {
      if (machineOf(equipment).meter === undefined) refuse(155, `${equipment} has no meter`);
      if (plan.countedFrom === 'fixed dates') refuse(155, 'Fixed dates are for plans with a time only');
      const interval = meterNumber(run, 155, 'a run', refuse);
      if (interval === 0n) refuse(155, 'A run is above zero');
      const before = meterNumber(runBefore, 155, 'a run before', refuse);
      if (before >= interval) refuse(155, `Made less than ${run} before, not ${runBefore}`);
      const now = runNow(equipment);
      if (firstDueAt === undefined && now === null) refuse(155, `${equipment} has no reading: the plan needs *first due at*`);
      const first = firstDueAt === undefined ? plus(now!, interval) : formatDecimal(meterNumber(firstDueAt, 155, '*first due at*', refuse));
      Object.assign(kept, { run: formatDecimal(interval), firstDueAt: first, runBefore: formatDecimal(before) });
    }
    if (steps.length > MAX_STEPS) refuse('document', `A plan has at most ${MAX_STEPS} steps`);
    if (parts.length > MAX_PARTS) refuse('document', `A plan has at most ${MAX_PARTS} parts`);
    parts.forEach(checkPart);
    return kept;
  };
  const planCalled = (equipment: string, name: string) => [...plans.values()].find((plan) => plan.equipment === equipment && plan.name === name);
  /** What *next due* goes by. A name, a step or a part does not work it out again. */
  const timing = ({ every, unit, countedFrom = 'when it was done', firstDue, run, firstDueAt }: StoredPlan) =>
    JSON.stringify([every, unit, countedFrom, firstDue, run, firstDueAt]);
  const storePlan = (plan: Plan) => {
    const other = planCalled(plan.equipment, plan.name);
    if (other && other.id !== plan.id) refuse('document', `${plan.equipment} has a plan *${plan.name}* already, ${other.id}`);
    const kept = checkPlan(plan);
    const before = plans.get(plan.id);
    plans.set(plan.id, kept);
    if (before && timing(before) === timing(kept)) Object.assign(kept, { nextDue: before.nextDue, nextDueAt: before.nextDueAt });
    else workOutNextDue(kept);
  };

  // ---- Jobs ----

  const tell = (notice: WorkshopNotice) => void notices.push(notice);
  const newStep = (what: string, index: number, fromSystem: boolean, note: string | null = null): JobStep =>
    ({ step: index + 1, what, result: null, note, repair: null, fromSystem });
  type Fresh = Pick<StoredJob, 'kind' | 'equipment' | 'what'> & Partial<StoredJob>;
  /** Everything that can refuse comes before this. `maker` is not told of a job of their own. */
  const make = (fresh: Fresh, maker: string | null): StoredJob => {
    const number = jobs.size + 1;
    const job: StoredJob = {
      plan: null, reportedBy: null, faultOn: null, foundBy: null, due: null, dueAt: null, plannedFor: null, assignedTo: null, certificateRequired: false, steps: [], parts: [],
      ...fresh,
      id: `J${String(number).padStart(6, '0')}`, number, overdue: false, status: 'open', startedAt: null, workDone: null, hoursWorked: null,
      certificate: false, doneOn: null, cancelledOn: null, cancelledWhenDue: null, skippedOn: null, skippedAt: null, reason: null, cost: null, drafts: 0,
      lastStep: fresh.steps?.length ?? 0, lastPart: fresh.parts?.length ?? 0,
    };
    jobs.set(job.id, job);
    if (job.assignedTo !== null && job.assignedTo !== maker) tell({ to: job.assignedTo, about: 'assigned', job: job.id });
    return job;
  };
  const partsFor = (wanted: PartWanted[] = []): StoredPart[] => wanted.map((part, index) => ({ part: index + 1, ...checkPart(part), link: null }));
  const makeFromPlan = (plan: StoredPlan, maker: string | null) => {
    const { nextDue: due, nextDueAt: dueAt } = plan;
    return make({
      kind: 'maintenance', equipment: plan.equipment, plan: plan.id, what: plan.name, due, dueAt,
      plannedFor: isDueByRun(plan) ? today() : later(today(), due),
      assignedTo: plan.technician ?? machineOf(plan.equipment).responsible, certificateRequired: plan.certificate ?? false,
      steps: (plan.steps ?? []).map((what, index) => newStep(what, index, true)), parts: partsFor(plan.parts),
    }, maker);
  };

  // ---- Standstills ----

  const toTheMinute = (moment: number) => Math.floor(moment / MINUTE) * MINUTE;
  const goingOn = (equipment: string) => [...standstills.values()].find((one) => one.equipment === equipment && one.to === null);
  const clock = (moment: number | null) => (moment === null ? 'now' : new Date(moment).toISOString());
  /** Rule 169, for a standstill that is entered or corrected. */
  const checkTimes = (equipment: string, from: number, to: number | null, self?: string) => {
    if (from > now() || (to !== null && to > now())) refuse(169, 'A standstill does not begin or end later than now');
    if (to !== null && to <= from) refuse(169, 'A standstill ends later than it begins');
    const other = [...standstills.values()].find((one) =>
      one.id !== self && one.equipment === equipment && one.from < (to ?? Infinity) && from < (one.to ?? Infinity));
    if (other) refuse(169, `${equipment} stood still from ${clock(other.from)} to ${clock(other.to)}`, { overlaps: { from: other.from, to: other.to } });
  };
  const addStandstill = (equipment: string, from: number, to: number | null, cause: Cause, job: string | null) => {
    const id = `S${String(++standstillsBegun).padStart(6, '0')}`;
    standstills.set(id, { id, equipment, from, to, cause, job, minutesAtCheck: null });
    return id;
  };
  /** Checks what a report or Start begins, and returns how to write it down. One that is going on stays the only one. */
  const beginning = (equipment: string, since: number, cause: Cause) => {
    if (goingOn(equipment)) return () => {};
    const from = toTheMinute(since);
    checkTimes(equipment, from, null);
    return (job: string | null) => void addStandstill(equipment, from, null, cause, job);
  };
  /** Checks when the one that is going on ends, and returns how to write it down. Nothing ends when the machine runs. */
  const ending = (equipment: string, at: number) => {
    const current = goingOn(equipment);
    if (!current) return () => {};
    const to = toTheMinute(at);
    if (to > now()) refuse(169, 'A machine does not run again later than now');
    if (to < current.from) refuse(169, `${equipment} stands still only since ${clock(current.from)}`);
    return () => {
      if (to === current.from) standstills.delete(current.id);
      else current.to = to;
    };
  };
  /** Rule 170, for a job whose work was done on `day`. */
  const endingWith = (equipment: string, runsAgain: RunsAgain | undefined, day: Day) => {
    if (typeof runsAgain === 'object') refuse(170, `Does ${equipment} run again? There is a time, and no yes`);
    if (runsAgain === undefined || !goingOn(equipment)) return () => {};
    if (runsAgain === true && day < today()) refuse(170, `The work was done ${day}: since when does ${equipment} run again?`);
    return ending(equipment, runsAgain === true ? now() : (runsAgain as number));
  };

  // ---- Parts ----

  /** Rule 172: a part whose line is gone, whose issue was reversed, or whose draft names another job by now, can be asked for again. */
  const askedOn = (job: string, { link }: StoredPart) => {
    const movement = link && movements.get(link.movement);
    return movement && movement.type === 'issue' && named.get(movement.id)?.job === job && movement.status !== 'reversed' && movement.lines.some(({ line }) => line === link.line) ? link : null;
  };
  /** Rule 173: what a movement of this kind may name. */
  const mayName = ({ type, reason }: Movement) => (type === 'issue' && reason === 'own use') || (type === 'receipt' && reason === 'brought back');
  const nameOn = (movement: WorkshopMovement) => {
    const { job, equipment } = movement;
    const machine = job === undefined ? equipment && machineOf(equipment).code : jobOf(job).equipment;
    if (machine && mayName(movement)) named.set(movement.id, { equipment: machine, job: job ?? null });
    else named.delete(movement.id);
  };
  const draftsFor = (job: string) =>
    [...movements.values()].filter(({ id, type, status }) => status === 'draft' && type === 'issue' && named.get(id)?.job === job).map(({ id }) => id);

  // ---- Readings ----

  const isInHours = (equipment: string) => machineOf(equipment).meter === 'hours';
  /** Rules 151 and 152. */
  const mustTakeReadings = (equipment: string) => {
    mustBeActive(equipment);
    if (machineOf(equipment).meter === undefined) refuse(152, `${equipment} has no meter`);
  };
  /** Rule 154. */
  const correctReading = (id: string, value: Decimal, by: Person) => {
    allow(by, 'correct a reading');
    const { equipment, job: wrote } = readingOf(id);
    const change = meters.correct(id, value, isInHours(equipment));
    const { plan } = jobOf(wrote!);
    if (plan === null || jobsOf(plan).filter(counts).at(-1)!.id !== wrote) return;
    workOutNextDue(planOf(plan));
    const next = unfinishedOf(plan);
    if (next && next.dueAt !== null) next.dueAt = plus(next.dueAt, change);
  };

  // ---- What people do ----

  const finish = (id: string, { day = today(), workDone, hoursWorked, certificate, reading, runsAgain }: Finishing, by: Person): Done => {
    allow(by, 'start and finish a job');
    const job = jobOf(id);
    mustBeUnfinished(job, 164);
    if (day > today()) refuse(164, `${day} is later than today`);
    if (job.faultOn !== null && day < job.faultOn) refuse(164, `${id} was reported on ${job.faultOn}`);
    const before = job.plan === null ? undefined : jobsOf(job.plan).filter(({ number }) => number < job.number).at(-1);
    const earliest = before && (before.doneOn ?? before.cancelledOn!);
    if (earliest !== undefined && day < earliest) refuse(164, `${before!.id} was ${before!.status} on ${earliest}`);

    const after = {
      workDone: workDone ?? job.workDone,
      hoursWorked: hoursWorked === undefined ? job.hoursWorked : checkHours(hoursWorked),
      certificate: certificate ?? job.certificate,
    };
    const missing = job.steps.flatMap(({ step, result, note }) => {
      if (result === null) return [`the result of step ${step}`];
      return (result === 'put right' || result === 'not OK') && !note?.trim() ? [`the note of step ${step}`] : [];
    });
    if (job.kind === 'repair' && !after.workDone?.trim()) missing.push('the work done');
    if (job.certificateRequired && !after.certificate) missing.push('the certificate');
    const plan = job.plan === null ? null : planOf(job.plan);
    if (plan?.run !== undefined && reading === undefined) missing.push('the reading');
    if (missing.length > 0) refuse(164, `Missing: ${missing.join(', ')}`, { missing });
    const end = endingWith(job.equipment, runsAgain, day);
    if (reading !== undefined) mustTakeReadings(job.equipment);
    const read = reading === undefined ? null : meters.enter({ equipment: job.equipment, day, value: reading, by: by.user, job: id }, isInHours(job.equipment));

    Object.assign(job, after, { status: 'done', doneOn: day, overdue: false });
    end();
    const written = read ? { readings: [read()] } : {};
    if (plan) workOutNextDue(plan);
    if (job.reportedBy !== null) tell({ to: job.reportedBy, about: 'done', job: id });
    // Rule 165.
    const broken = job.steps.filter(({ result, repair }) => result === 'not OK' && repair === null);
    if (broken.length === 0) return written;
    const repair = make({
      kind: 'repair', equipment: job.equipment, what: broken[0].what, reportedBy: by.user, foundBy: id, plannedFor: today(),
      assignedTo: job.assignedTo ?? machineOf(job.equipment).responsible, steps: broken.map(({ what, note }, index) => newStep(what, index, true, note)),
    }, by.user);
    for (const step of broken) step.repair = repair.id;
    return { ...written, repair: repair.id };
  };

  const cancel = (id: string, { reason, runsAgain }: { reason?: string; runsAgain?: RunsAgain }, by: Person): Done => {
    const job = jobOf(id);
    allow(by, job.plan === null ? 'cancel a job without a plan' : 'cancel a job with a plan');
    mustBeUnfinished(job);
    if (!reason?.trim()) refuse(166, 'Cancel needs a reason');
    const end = endingWith(job.equipment, runsAgain, today());
    // Rule 157, looked at while the job is still unfinished: *next due* is that of the jobs before it.
    const plan = job.plan === null ? null : planOf(job.plan);
    const then = plan === null ? {} : { cancelledWhenDue: isDue(plan), ...(isDue(plan) ? skippedBy(job, plan) : {}) };
    Object.assign(job, { status: 'cancelled', cancelledOn: today(), ...then, reason, overdue: false });
    end();
    // One that was not due skips nothing: *next due* stays, also where it would come out otherwise by now.
    if (plan && job.cancelledWhenDue) workOutNextDue(plan);
    if (job.reportedBy !== null) tell({ to: job.reportedBy, about: 'cancelled', job: id });
    return { drafts: draftsFor(id) };
  };

  /** Rule 167. */
  const reopen = (id: string, by: Person) => {
    allow(by, 'reopen a job');
    const job = jobOf(id);
    if (isUnfinished(job)) refuse('document', `${id} is ${job.status}`);
    const next = job.plan === null ? undefined : jobsOf(job.plan).find(({ number }) => number > job.number);
    if (next) refuse(167, `The plan has a later job, ${next.id}, due on ${next.due}`, { job: next.id });
    if (!machineOf(job.equipment).active) refuse(167, `${job.equipment} is not active`);
    Object.assign(job, { status: job.startedAt !== null ? 'in progress' : 'open', doneOn: null, cancelledOn: null, cancelledWhenDue: null, skippedOn: null, skippedAt: null, reason: null });
    meters.forget(id);
    if (job.plan !== null) workOutNextDue(planOf(job.plan));
  };

  /** Rules 159, 160 and 171: the jobs, then what is overdue, then the hours of what stands still. */
  const check = (): Done => {
    const made = [...plans.values()].filter(getsAJob).map((plan) => makeFromPlan(plan, null).id);
    for (const job of jobs.values()) {
      const overdue = isUnfinished(job) && isLate(job);
      if (overdue && !job.overdue) {
        for (const to of new Set([job.assignedTo, machineOf(job.equipment).responsible])) if (to !== null) tell({ to, about: 'overdue', job: job.id });
      }
      job.overdue = overdue;
    }
    for (const one of standstills.values()) if (one.to === null) one.minutesAtCheck = (toTheMinute(now()) - one.from) / MINUTE;
    return { made };
  };

  const askForParts = (id: string, warehouse: string, by: Person): Done => {
    allow(by, 'ask for parts');
    const job = jobOf(id);
    mustBeUnfinished(job, 172);
    const wanted = job.parts.filter((part) => !askedOn(id, part));
    if (wanted.length === 0) return { made: [] };
    const movement = `${id}-${job.drafts + 1}`;
    const lines = wanted.map(({ item, quantity, unit }) => ({ item, quantity, ...(unit === null ? {} : { unit }) }));
    const draft: WorkshopMovement = { id: movement, type: 'issue', reason: 'own use', from: warehouse, lines, job: id };
    const saved = calls.save(draft, ADMINISTRATOR);
    if (!saved.ok) return refuse(saved.rule, saved.says);
    nameOn(draft);
    job.drafts++;
    wanted.forEach((part, index) => (part.link = { movement, line: index + 1 }));
    const keeper = keepers.get(warehouse);
    if (keeper !== undefined) tell({ to: keeper, about: 'parts asked for', job: id, movement });
    return { made: [movement] };
  };

  type Wanted = (names: { equipment: string; job: string | null }) => boolean;
  /** Rule 173: what the posted movements of these kinds moved, `less` counted against it. */
  const movedBy = (wanted: Wanted, by: Person, plus: Movement['type'][], less: Movement['type'][] = []) => {
    allow(by, 'read stock movements');
    const sum = new Map<string, bigint>();
    for (const { id, type, status, postedLines = [] } of movements.values()) {
      const names = named.get(id);
      if (status !== 'posted' || !names || !wanted(names) || ![...plus, ...less].includes(type)) continue;
      for (const { item, baseQuantity } of postedLines) {
        const size = parseDecimal(baseQuantity)!;
        sum.set(item, (sum.get(item) ?? 0n) + (plus.includes(type) ? size : -size));
      }
    }
    return Object.fromEntries([...sum].filter(([, size]) => size !== 0n).sort(([a], [b]) => compare(a, b)).map(([item, size]) => [item, formatDecimal(size)]));
  };

  const usedBy = (wanted: Wanted, by: Person) => movedBy(wanted, by, ['issue'], ['receipt']);
  const takenAndBroughtBackBy = (wanted: Wanted, by: Person) => ({ taken: movedBy(wanted, by, ['issue']), broughtBack: movedBy(wanted, by, ['receipt']) });

  const stepOf = (job: StoredJob, number: number) => known(job.steps.find(({ step }) => step === number), `step ${number} of ${job.id}`);
  const partOf = (job: StoredJob, number: number) => known(job.parts.find(({ part }) => part === number), `part ${number} of ${job.id}`);
  /** Rule 172. */
  const mustNotBeAskedFor = (job: string, part: StoredPart) => {
    if (askedOn(job, part)) refuse(172, `Part ${part.part} has been asked for`);
  };
  const editable = (id: string, by: Person) => {
    allow(by, 'write a job');
    const job = jobOf(id);
    mustBeUnfinished(job);
    return job;
  };

  const showStandstill = ({ minutesAtCheck, ...one }: StoredStandstill): Standstill => {
    const minutes = one.to === null ? minutesAtCheck : (one.to - one.from) / MINUTE;
    return { ...one, hours: minutes === null ? null : hoursOf(minutes) };
  };
  const asStock = (by: WorkshopSet[]) => by as PermissionSet[];

  return {
    // ---- Equipment and plans. Each call creates the record or replaces it. ----

    /** Rule 151. */
    saveEquipment: (equipment: Equipment, by = ADMIN) => answer(() => {
      allow(by, 'write equipment and plans');
      const { code, active = true, meter } = equipment;
      const before = machines.get(code);
      if (before && before.meter !== meter && (meters.of(code).length > 0 || [...plans.values()].some((plan) => plan.equipment === code && plan.run !== undefined))) {
        refuse(151, `${code} has readings or a plan with a run: its meter stays in ${before.meter}`);
      }
      if (!active && before?.active) {
        const job = [...jobs.values()].find((one) => one.equipment === code && isUnfinished(one));
        if (job) refuse(151, `${code} has an unfinished job, ${job.id}`, { job: job.id });
        ending(code, now())();
      }
      machines.set(code, { ...equipment, active });
    }),
    /** Only while nothing names it. */
    deleteEquipment: (code: string, by = ADMIN) => answer(() => {
      allow(by, 'write equipment and plans');
      machineOf(code);
      for (const [what, all] of [['job', jobs], ['plan', plans], ['standstill', standstills], ['stock movement', named]] as const) {
        if ([...all.values()].some(({ equipment }) => equipment === code)) refuse('document', `${code} has a ${what}`);
      }
      if (meters.of(code).length > 0) refuse('document', `${code} has a reading`);
      machines.delete(code);
    }),
    /** With what its newest reading says, and nothing where it has none. */
    equipment: (code: string) => {
      const { value = null, run = null, day: readOn = null } = meters.newest(code) ?? {};
      return { ...machineOf(code), standingSince: goingOn(code)?.from ?? null, value, run, readOn };
    },
    machines: () => [...machines.keys()],
    savePlan: (plan: Plan, by = ADMIN) => answer(() => {
      allow(by, 'write equipment and plans');
      if ('nextDue' in plan || 'nextDueAt' in plan) refuse('role', 'Nobody sets *next due* of a plan');
      machineOf(plan.equipment);
      const before = plans.get(plan.id);
      if (before && before.equipment !== plan.equipment) refuse('document', `${plan.id} is a plan of ${before.equipment} and stays one`);
      storePlan(plan);
    }),
    /**
     * **Copy to Other Equipment.** Left out are machines that have a plan of that name, and for a plan with a run those with another
     * meter or without a reading.
     */
    copyPlan: (id: string, to: string[], { firstDue }: { firstDue?: Day } = {}, by = ADMIN) => answer(() => {
      allow(by, 'copy a plan');
      const { nextDue: _, nextDueAt: __, ...plan } = planOf(id);
      if (plan.every !== undefined && firstDue === undefined) refuse(155, 'A plan by time needs *first due on*');
      const { meter } = machineOf(plan.equipment);
      const [made, leftOut]: string[][] = [[], []];
      for (const equipment of new Set(to)) {
        const lacksRun = plan.run !== undefined && (machineOf(equipment).meter !== meter || runNow(equipment) === null);
        if (lacksRun || planCalled(equipment, plan.name)) {
          leftOut.push(equipment);
          continue;
        }
        let copy = `${id}-${equipment}`;
        while (plans.has(copy)) copy += '+';
        storePlan({ ...plan, id: copy, equipment, firstDue, firstDueAt: undefined });
        made.push(copy);
      }
      return { plans: made, leftOut };
    }),
    /** Rule 161. */
    deletePlan: (id: string, by = ADMIN) => answer(() => {
      allow(by, 'write equipment and plans');
      planOf(id);
      if (jobsOf(id).length > 0) refuse(161, `${id} has jobs`);
      plans.delete(id);
    }),
    /** With *next due on* and *next due at*, also while a job is unfinished, and *last done on*: the day of the last job that was done, not cancelled. */
    plan: (id: string) => {
      const plan = planOf(id);
      return {
        ...plan,
        steps: [...(plan.steps ?? [])],
        parts: (plan.parts ?? []).map((part) => ({ ...part })),
        lastDone: jobsOf(id).filter(({ status }) => status === 'done').at(-1)?.doneOn ?? null,
        unfinished: unfinishedOf(id)?.id ?? null,
      };
    },
    plans: () => [...plans.keys()],

    // ---- Readings ----

    enterReading: ({ equipment, value, day = today() }: { equipment: string; value: Decimal; day?: Day }, by = ADMIN) => answer(() => {
      allow(by, 'enter a reading');
      mustTakeReadings(equipment);
      return { readings: [meters.enter({ equipment, day, value, by: by.user }, isInHours(equipment))()] };
    }),
    /** **Replace Meter**: the last value of the old one and the first one of the new. */
    replaceMeter: (equipment: string, { last, first }: { last: Decimal; first: Decimal }, by = ADMIN) => answer(() => {
      allow(by, 'replace a meter');
      mustTakeReadings(equipment);
      return { readings: meters.replace(equipment, last, first, by.user, isInHours(equipment)) };
    }),
    /** One of the two of a replacement takes the other with it. */
    deleteReading: (id: string, by = ADMIN) => answer(() => {
      allow(by, readingOf(id).by === by.user ? 'delete an own reading' : 'delete a reading of somebody else');
      meters.delete(id, machineOf(readingOf(id).equipment).meter!);
    }),
    /** From the recycle bin, by the owner of the installation: checked as if it were entered now (rules 25a and 154). */
    restoreReading: (id: string) => answer(() => {
      const equipment = meters.deletedFrom(id);
      mustTakeReadings(equipment);
      meters.restore(id, machineOf(equipment).meter!);
    }),
    /** **Correct Reading**, for one that a done job wrote. */
    correctReading: (id: string, value: Decimal, by = ADMIN) => answer(() => correctReading(id, value, by)),
    /** In order: by day, and within a day as they were entered. */
    readings: (equipment: string): Reading[] => meters.of(machineOf(equipment).code),
    /** What the meter of today will show at a run: what stands beside a *due at*. */
    meterAt: (equipment: string, run: Decimal) => formatDecimal(parseDecimal(run)! - parseDecimal(meters.newest(machineOf(equipment).code)?.carried ?? 0)!),

    // ---- Jobs ----

    /** One run of the hourly check. */
    checkMaintenance: () => answer(check),
    makeJobNow: (id: string, by = ADMIN) => answer(() => {
      allow(by, 'make a job now');
      const plan = planOf(id);
      mustBeActive(plan.equipment);
      if (plan.active === false) refuse(159, `${id} is not active`);
      const there = unfinishedOf(id);
      return there ? { made: [], there: [there.id] } : { made: [makeFromPlan(plan, by.user).id] };
    }),
    /** A file that somebody uploaded. */
    uploadPicture: (id: string, by: Person) => void pictures.set(id, by.user),
    /** Rule 162. `standsStillSince` is left out when the machine runs. With a time, `standsStill` is only needed to say no all the same. */
    reportFault: ({ equipment, what, picture, standsStillSince, standsStill = standsStillSince !== undefined }: FaultReport, by = ADMIN) =>
      answer(() => {
        allow(by, 'report a fault');
        mustBeActive(equipment);
        if (!what.trim()) refuse(162, 'What is wrong?');
        if (picture !== undefined && pictures.get(picture) !== by.user) refuse(162, `${picture} is not a picture of ${by.user}`);
        if (!standsStill && standsStillSince !== undefined) refuse(162, `Does ${equipment} stand still? There is a time, and no yes`);
        const begin = standsStill ? beginning(equipment, standsStillSince ?? now(), 'breakdown') : () => {};
        const there = [...jobs.values()].filter((job) => job.equipment === equipment && job.kind === 'repair' && isUnfinished(job)).map(({ id }) => id);
        const { id, assignedTo } = make({
          kind: 'repair', equipment, what, reportedBy: by.user, faultOn: today(), plannedFor: today(), assignedTo: machineOf(equipment).responsible,
        }, by.user);
        begin(id);
        return { made: [id], there, wentTo: assignedTo! };
      }),
    saveJob: ({ kind, equipment, what, due, plannedFor, assignedTo, steps = [], parts }: NewJob, by = ADMIN) => answer(() => {
      allow(by, 'write a job');
      mustBeActive(equipment);
      const job = make({
        kind, equipment, what, due: due ?? null, plannedFor: plannedFor ?? null, assignedTo: assignedTo ?? null,
        steps: steps.map((step, index) => newStep(step, index, false)), parts: partsFor(parts),
      }, by.user);
      return { made: [job.id] };
    }),
    editJob: (id: string, { due, hoursWorked, ...patch }: JobPatch, by = ADMIN) => answer(() => {
      const job = editable(id, by);
      const closed = Object.keys(patch).find((field) => !WRITABLE.includes(field));
      if (closed) refuse('role', `Nobody sets *${closed}* of a job`);
      const before = job.assignedTo;
      const hours = hoursWorked === undefined ? {} : { hoursWorked: checkHours(hoursWorked) };
      Object.assign(job, patch, hours, job.plan === null && due !== undefined ? { due } : {});
      if (job.assignedTo !== null && job.assignedTo !== before && job.assignedTo !== by.user) tell({ to: job.assignedTo, about: 'assigned', job: id });
    }),
    setStep: (id: string, number: number, { result, note, what }: { result?: Result | null; note?: string | null; what?: string }, by = ADMIN) => answer(() => {
      const step = stepOf(editable(id, by), number);
      // Other words for a step that the system put there are ignored.
      if (what !== undefined && !step.fromSystem) step.what = what;
      if (result !== undefined) step.result = result;
      if (note !== undefined) step.note = note;
    }),
    /** It comes last. The number of one that was deleted is not given again: it names the step, and is not its place. */
    addStep: (id: string, what: string, by = ADMIN) => answer(() => {
      const job = editable(id, by);
      job.steps.push(newStep(what, job.lastStep++, false));
    }),
    /** Only one that a person added, and that has gone into no repair. */
    removeStep: (id: string, number: number, by = ADMIN) => answer(() => {
      const job = editable(id, by);
      const step = stepOf(job, number);
      if (step.fromSystem) refuse('document', `Step ${number} of ${id} came with the job`);
      if (step.repair !== null) refuse('document', `Step ${number} of ${id} went into ${step.repair}`);
      job.steps.splice(job.steps.indexOf(step), 1);
    }),
    addPart: (id: string, part: PartWanted, by = ADMIN) => answer(() => {
      const job = editable(id, by);
      const checked = checkPart(part);
      job.parts.push({ part: ++job.lastPart, ...checked, link: null });
    }),
    changePart: (id: string, number: number, wanted: PartWanted, by = ADMIN) => answer(() => {
      const part = partOf(editable(id, by), number);
      mustNotBeAskedFor(id, part);
      Object.assign(part, checkPart(wanted));
    }),
    removePart: (id: string, number: number, by = ADMIN) => answer(() => {
      const job = editable(id, by);
      const part = partOf(job, number);
      mustNotBeAskedFor(id, part);
      job.parts.splice(job.parts.indexOf(part), 1);
    }),
    /** Rule 163. `stops`: the machine stands still from now on. */
    startJob: (id: string, { stops = false }: { stops?: boolean } = {}, by = ADMIN) => answer(() => {
      allow(by, 'start and finish a job');
      const job = jobOf(id);
      if (job.status !== 'open') refuse(163, `${id} is ${job.status}`);
      const begin = stops ? beginning(job.equipment, now(), 'maintenance') : () => {};
      Object.assign(job, { status: 'in progress', startedAt: now(), assignedTo: job.assignedTo ?? by.user });
      begin(id);
    }),
    finishJob: (id: string, how: Finishing = {}, by = ADMIN) => answer(() => finish(id, how, by)),
    cancelJob: (id: string, how: { reason?: string; runsAgain?: RunsAgain }, by = ADMIN) => answer(() => cancel(id, how, by)),
    reopenJob: (id: string, by = ADMIN) => answer(() => reopen(id, by)),
    /** Rule 168. */
    enterCost: (id: string, amount: Decimal, by = ADMIN) => answer(() => {
      allow(by, 'see and enter the cost of outside work');
      const job = jobOf(id);
      const size = parseDecimal(amount);
      if (size === null || size % 10n ** BigInt(PLACES - currencyDecimals) !== 0n) refuse(168, `More than ${currencyDecimals} decimals: ${amount}`);
      if (size! >= A_TRILLION) refuse(168, `Not below a trillion: ${amount}`);
      job.cost = size;
    }),
    /** A job as its reader sees it: the cost is there for those who may see it. */
    job: (id: string, by = ADMIN): Job & { cost?: string | null } => {
      const { cost, parts, lastStep: _, lastPart: __, drafts: ___, ...job } = jobOf(id);
      return {
        ...job,
        machineStandsStill: isUnfinished(jobOf(id)) && goingOn(job.equipment) !== undefined,
        reading: meters.ofJob(id)?.value ?? null,
        steps: job.steps.map((step) => ({ ...step })),
        parts: parts.map(({ link, ...part }) => ({ ...part, asked: askedOn(id, { link, ...part }) })),
        ...(mayInWorkshop(by.sets, 'see and enter the cost of outside work') ? { cost: cost === null ? null : formatDecimal(cost) } : {}),
      };
    },
    /** In order of their numbers. */
    jobs: () => [...jobs.keys()],

    // ---- Standstills. Every moment is cut down to its minute. ----

    /** **Stands Still** on a machine. */
    standsStill: (equipment: string, { cause, since = now() }: { cause: Cause; since?: number }, by = ADMIN) => answer(() => {
      allow(by, 'begin and end a standstill');
      mustBeActive(equipment);
      const current = goingOn(equipment);
      if (current) refuse(169, `${equipment} stands still since ${clock(current.from)}`, { overlaps: { from: current.from, to: null } });
      beginning(equipment, since, cause)(null);
    }),
    /** **Runs Again** on a machine. */
    runsAgain: (equipment: string, { since = now() }: { since?: number } = {}, by = ADMIN) => answer(() => {
      allow(by, 'begin and end a standstill');
      if (!goingOn(equipment)) refuse(170, `${equipment} does not stand still`);
      ending(equipment, since)();
    }),
    /** With both its times, or going on when `to` is left out. */
    enterStandstill: ({ equipment, from, to, cause, job }: { equipment: string; from: number; to?: number; cause: Cause; job?: string }, by = ADMIN) => answer(() => {
      allow(by, 'enter, correct and delete a standstill');
      if (to === undefined) mustBeActive(equipment);
      const [begun, ended] = [toTheMinute(from), to === undefined ? null : toTheMinute(to)];
      checkTimes(equipment, begun, ended);
      addStandstill(equipment, begun, ended, cause, job ?? null);
    }),
    correctStandstill: (id: string, { from, to, cause }: { from?: number; to?: number; cause?: Cause }, by = ADMIN) => answer(() => {
      allow(by, 'enter, correct and delete a standstill');
      const one = standstillOf(id);
      const times = { from: from === undefined ? one.from : toTheMinute(from), to: to === undefined ? one.to : toTheMinute(to) };
      checkTimes(one.equipment, times.from, times.to, id);
      Object.assign(one, times, { cause: cause ?? one.cause });
    }),
    deleteStandstill: (id: string, by = ADMIN) => answer(() => {
      allow(by, 'enter, correct and delete a standstill');
      standstillOf(id);
      standstills.delete(id);
    }),
    standstills: (): Standstill[] => [...standstills.values()].map(showStandstill).sort((a, b) => compare(a.equipment, b.equipment) || a.from - b.from),
    /** Rule 171: the hours and breakdowns of each machine by the month in which its standstills began, those of nothing left out. */
    standstillsByMonth: () => {
      const found = new Map<string, { equipment: string; month: string; hours: bigint; breakdowns: number }>();
      for (const { equipment, from, hours, cause } of [...standstills.values()].map(showStandstill)) {
        const month = dayAt(from, timeZone).slice(0, 7);
        const key = `${equipment} ${month}`;
        const sum = found.get(key) ?? { equipment, month, hours: 0n, breakdowns: 0 };
        sum.hours += parseDecimal(hours ?? 0)!;
        if (cause === 'breakdown') sum.breakdowns++;
        found.set(key, sum);
      }
      return [...found.entries()].sort(([a], [b]) => compare(a, b)).map(([, sum]) => ({ ...sum, hours: formatDecimal(sum.hours) }));
    },

    // ---- Parts, on top of the movements ----

    askForParts: (id: string, warehouse: string, by = ADMIN) => answer(() => askForParts(id, warehouse, by)),
    /** As in stage 1, and with the machine or the job that it names. One that may name neither is saved without (rule 173). */
    save: (movement: WorkshopMovement, by: WorkshopSet[] = ADMINISTRATOR): Answer => {
      const { equipment: _, job: __, ...plain } = movement;
      const saved = calls.save(plain, asStock(by));
      if (saved.ok) nameOn(movement);
      return saved;
    },
    post: (id: string, by: WorkshopSet[] = ADMINISTRATOR) => calls.post(id, asStock(by)),
    /** Deletes a draft. Who may do so is stage 1's to say, and not looked at. */
    deleteMovement: (id: string) => answer(() => {
      const { status } = known(movements.get(id), `movement ${id}`);
      if (status !== 'draft') refuse(8, `${id} is already ${status}`);
      movements.delete(id);
      inside.approval.deleted(id);
      named.delete(id);
      for (const job of jobs.values()) for (const part of job.parts) if (part.link?.movement === id) part.link = null;
    }),
    movement: (id: string, by: WorkshopSet[] = ADMINISTRATOR) => ({ ...calls.movement(id, asStock(by)), equipment: null, job: null, ...named.get(id) }),
    movements: () => [...movements.keys()],
    /** Rule 173, by item in its base unit; what comes to nothing is left out. */
    usedOnJob: (id: string, by = ADMIN) => usedBy(({ job }) => job === jobOf(id).id, by),
    usedOnEquipment: (code: string, by = ADMIN) => usedBy(({ equipment }) => equipment === machineOf(code).code, by),
    /** The two numbers that the app shows instead: *used* is the first less the second. */
    takenAndBroughtBackOnJob: (id: string, by = ADMIN) => takenAndBroughtBackBy(({ job }) => job === jobOf(id).id, by),
    takenAndBroughtBackOnEquipment: (code: string, by = ADMIN) => takenAndBroughtBackBy(({ equipment }) => equipment === machineOf(code).code, by),

    // ---- Notices ----

    saveKeeper: (warehouse: string, user: string) => void keepers.set(warehouse, user),
    /** Rule 174, in the order in which they were sent. That a missing person is replaced is left out. */
    workshopNotices: () => structuredClone(notices),
  };
}
