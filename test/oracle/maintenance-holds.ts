/**
 * What must hold in the maintenance of a workshop, on plain data: a test of the app fills in `WorkshopBooks` from its database and calls
 * the same checks; `workshopBooksOf` fills them in from the model. `amiss` holds after every step, `amissAfterCheck` right after a run of
 * the hourly check, and `rewritten` between two looks. Each gives what does not hold, in words, and nothing when all is well.
 */
import { addDays, addTime, dayAt, MINUTE } from './calendar';
import { hoursOf, type Equipment, type Job, type Plan, type Standstill, type Workshop, type WorkshopMovement } from './maintenance';
import type { Day } from './stock';

/** What names a line for good: its id in the app. ⛔ Not its place in the list, which changes when lines are moved or deleted. */
type Named = number | string;

export interface WorkshopBooks {
  now: number;
  timeZone: string;
  equipment: (Pick<Equipment, 'code'> & { active: boolean; standingSince: number | null })[];
  plans: (Required<Pick<Plan, 'id' | 'equipment' | 'name' | 'active' | 'every' | 'unit' | 'countedFrom' | 'firstDue' | 'daysBefore'>> & { nextDue: Day; lastDone: Day | null })[];
  jobs: (Pick<Job, 'id' | 'number' | 'kind' | 'equipment' | 'plan' | 'status' | 'due' | 'overdue' | 'faultOn' | 'foundBy' | 'doneOn' | 'cancelledOn' | 'cancelledWhenDue' | 'workDone' | 'startedAt' | 'certificateRequired' | 'machineStandsStill'> & {
    steps: (Pick<Job['steps'][number], 'what' | 'result' | 'note' | 'repair' | 'fromSystem'> & { step: Named })[];
    parts: { part: Named; asked: { movement: string; line: Named } | null }[];
  })[];
  standstills: Pick<Standstill, 'id' | 'equipment' | 'from' | 'to' | 'hours'>[];
  /** `status`: draft, posted, reversed or reversal. */
  movements: (Pick<WorkshopMovement, 'id' | 'type' | 'reason'> & { status: string; equipment: string | null; job: string | null; lines: { line: Named }[] })[];
}

type BookJob = WorkshopBooks['jobs'][number];
const isUnfinished = ({ status }: BookJob) => status === 'open' || status === 'in progress';
const jobsOf = ({ jobs }: WorkshopBooks, plan: string) => jobs.filter((job) => job.plan === plan).sort((a, b) => a.number - b.number);
const latest = (...days: Day[]) => days.sort().at(-1)!;

/** Collects what is said not to hold. */
const list = () => {
  const found: string[] = [];
  return { found, say: (holds: boolean, what: string) => void (holds || found.push(what)) };
};

export function amiss(books: WorkshopBooks): string[] {
  const { now, timeZone, equipment, plans, jobs, standstills, movements } = books;
  const jobCalled = new Map(jobs.map((job) => [job.id, job]));
  const { found, say } = list();
  const today = dayAt(now, timeZone);

  for (const { code, active, standingSince } of equipment) {
    const own = standstills.filter((one) => one.equipment === code).sort((a, b) => a.from - b.from);
    const goingOn = own.filter(({ to }) => to === null);
    say(active || !jobs.some((job) => job.equipment === code && isUnfinished(job)), `rule 151: ${code} is not active and has an unfinished job`);
    say(active || goingOn.length === 0, `rule 151: ${code} is not active and stands still`);
    say(goingOn.length < 2, `rule 169: ${code} has ${goingOn.length} standstills going on`);
    say(standingSince === (goingOn[0]?.from ?? null), `${code} stands still since ${standingSince}, and since ${goingOn[0]?.from} by its standstills`);
    own.slice(1).forEach((one, index) => say(own[index].to !== null && own[index].to! <= one.from, `rule 169: ${own[index].id} and ${one.id} overlap`));
  }
  // A stock movement that was saved in the instant in which its machine was deleted may name one that is gone.
  for (const { id, equipment: code } of [...plans, ...jobs, ...standstills]) say(equipment.some((one) => one.code === code), `${id} is for ${code}, which is gone`);
  for (const { id, from, to, hours } of standstills) {
    say(from <= now && (to ?? from) <= now, `rule 169: ${id} is later than now`);
    say(from % MINUTE === 0 && (to ?? 0) % MINUTE === 0, `rule 169: ${id} is not kept to the minute`);
    if (to === null) continue;
    say(to > from, `rule 169: ${id} does not end after it began`);
    say(hours === hoursOf((to - from) / MINUTE), `rule 171: ${id} has ${hours} hours`);
  }

  for (const plan of plans) {
    const own = jobsOf(books, plan.id);
    say(!plans.some(({ id, equipment: code, name }) => id < plan.id && code === plan.equipment && name === plan.name), `${plan.equipment} has two plans *${plan.name}*`);
    say(own.filter(isUnfinished).length < 2, `rule 159: ${plan.id} has two unfinished jobs`);
    say(own.slice(0, -1).every((job) => !isUnfinished(job)), `rule 167: ${plan.id} has an unfinished job before its last one`);
    const days = own.filter((job) => !isUnfinished(job)).map((job) => (job.doneOn ?? job.cancelledOn)!);
    say(days.every((day, index) => index === 0 || day >= days[index - 1]), `rule 164: the jobs of ${plan.id} are not done in order: ${days.join(', ')}`);

    const last = own.filter(({ status, cancelledWhenDue }) => status === 'done' || (status === 'cancelled' && cancelledWhenDue)).at(-1);
    say(plan.lastDone === (own.filter(({ status }) => status === 'done').at(-1)?.doneOn ?? null), `${plan.id} was last done on ${plan.lastDone}`);
    const wrong = `rule 156: ${plan.id} is next due on ${plan.nextDue}, after ${last?.id}`;
    if (!last) say(plan.nextDue === plan.firstDue, wrong);
    else {
      const counted = last.status === 'done' ? last.doneOn! : latest(last.cancelledOn!, last.due!);
      if (plan.countedFrom === 'when it was done') say(plan.nextDue === addTime(counted, plan.every, plan.unit), wrong);
      else {
        // One of the dates, later than both days, and the date before it is not.
        const passed = latest(counted, last.due!);
        let times = 0;
        while (addTime(plan.firstDue, times * plan.every, plan.unit) < plan.nextDue) times++;
        const isDate = addTime(plan.firstDue, times * plan.every, plan.unit) === plan.nextDue;
        say(isDate && plan.nextDue > passed && (times === 0 || addTime(plan.firstDue, (times - 1) * plan.every, plan.unit) <= passed), wrong);
      }
    }
  }

  for (const job of jobs) {
    const { id, status, doneOn, faultOn, foundBy, steps } = job;
    const plan = plans.find((one) => one.id === job.plan);
    say(!plan || plan.equipment === job.equipment, `${id} is for ${job.equipment}, and its plan is not`);
    const stands = standstills.some((one) => one.equipment === job.equipment && one.to === null);
    say(!isUnfinished(job) || job.machineStandsStill === stands, `${id} says that its machine ${job.machineStandsStill ? 'stands still' : 'runs'}`);
    say(isUnfinished(job) || !job.overdue, `rule 160: ${id} is ${status} and overdue`);
    say((status === 'done') === (doneOn !== null), `${id} is ${status}, done on ${doneOn}`);
    if (foundBy !== null) {
      const from = jobCalled.get(foundBy);
      say(from?.equipment === job.equipment, `rule 165: ${id} is not for the machine of ${foundBy}`);
      say(from?.steps.some(({ repair }) => repair === id) === true, `rule 165: ${id} is from no step of ${foundBy}`);
    }
    for (const { part, asked } of job.parts) {
      const movement = movements.find((one) => one.id === asked?.movement);
      say(asked === null || (movement !== undefined && movement.status !== 'reversed' && movement.lines.some(({ line }) => line === asked.line)),
        `rule 172: part ${part} of ${id} has been asked for on a line that is gone or taken back`);
    }
    for (const { step, result, repair } of steps) {
      say(repair === null || jobCalled.get(repair)?.foundBy === id, `rule 165: step ${step} of ${id} went into ${repair}, which is not from ${id}`);
      say(status !== 'done' || result !== 'not OK' || repair !== null, `rule 165: step ${step} of ${id} is not OK and went into no repair`);
    }
    if (status !== 'done') continue;
    say(doneOn! <= today, `rule 164: ${id} is done later than today`);
    say(faultOn === null || doneOn! >= faultOn, `rule 164: ${id} is done before it was reported`);
    say(job.kind !== 'repair' || Boolean(job.workDone?.trim()), `rule 164: ${id} is a repair without work done`);
    for (const { step, result, note } of steps) {
      say(result !== null, `rule 164: ${id} is done, and step ${step} has no result`);
      say((result !== 'put right' && result !== 'not OK') || Boolean(note?.trim()), `rule 164: ${id} is done, and step ${step} has no note`);
    }
  }

  for (const { id, type, reason, equipment: machine, job } of movements) {
    if (machine === null && job === null) continue;
    say((type === 'issue' && reason === 'own use') || (type === 'receipt' && reason === 'brought back'), `rule 173: ${id} names a machine`);
    if (job !== null) say(jobCalled.get(job)?.equipment === machine, `rule 173: ${id} is for ${job} and names ${machine}`);
  }
  return found;
}

/** Rules 159, 160 and 171: what a run of the hourly check leaves behind. `now` is when it ran. */
export function amissAfterCheck(books: WorkshopBooks): string[] {
  const { found, say } = list();
  const today = dayAt(books.now, books.timeZone);
  for (const { id, equipment, active, nextDue, daysBefore } of books.plans) {
    if (!active || !books.equipment.find(({ code }) => code === equipment)!.active) continue;
    say(today < addDays(nextDue, -daysBefore) || jobsOf(books, id).some(isUnfinished), `rule 159: ${id} is due on ${nextDue} and has no job`);
  }
  for (const job of books.jobs) {
    if (isUnfinished(job)) say(job.overdue === (job.due !== null && today > job.due), `rule 160: ${job.id}, due on ${job.due}, is ${job.overdue ? '' : 'not '}overdue`);
  }
  for (const { id, from, to, hours } of books.standstills) {
    if (to === null) say(hours === hoursOf(Math.floor((books.now - from) / MINUTE)), `rule 171: ${id} is going on with ${hours} hours`);
  }
  return found;
}

/**
 * Jobs that are gone, or that changed in something that stays, or although they were closed before and after; and repairs that lack a step
 * for which they were made. Look again after each Finish, before anybody writes to the repair.
 */
export function rewritten(before: WorkshopBooks, after: WorkshopBooks): string[] {
  const jobs = new Map(after.jobs.map((job) => [job.id, job]));
  const fixed = ({ number, equipment, plan, faultOn, foundBy, due, certificateRequired }: BookJob) =>
    [number, equipment, plan, faultOn, foundBy, certificateRequired, plan === null ? null : due];
  /** Rule 165: a step goes into a repair once, for good. One that the system put there stays as well, with its words. */
  const keepsSteps = (was: BookJob, job: BookJob) => was.steps.every(({ step, what, repair, fromSystem }) => {
    const now = job.steps.find((one) => one.step === step);
    return (repair === null || now?.repair === repair) && (!fromSystem || (now?.fromSystem === true && now.what === what));
  });
  /** Rule 165: the steps that have just gone into a repair and are not there, in their words and with their note. */
  const lost = (was: BookJob, job: BookJob) => {
    const wordsOf = ({ what, note }: BookJob['steps'][number]) => JSON.stringify([what, note]);
    const left = new Map<string, string[]>();
    return job.steps.filter((step) => {
      if (step.repair === null || was.steps.find((one) => one.step === step.step)?.repair === step.repair) return false;
      const words = left.get(step.repair) ?? (jobs.get(step.repair)?.steps ?? []).map(wordsOf);
      left.set(step.repair, words);
      const place = words.indexOf(wordsOf(step));
      if (place >= 0) words.splice(place, 1);
      return place < 0;
    });
  };
  const whole = (job: BookJob) => [
    ...fixed(job), job.kind, job.overdue, job.doneOn, job.cancelledOn, job.cancelledWhenDue, job.workDone, job.due,
    ...job.steps.flatMap(({ what, result, note }) => [what, result, note]),
  ];
  return before.jobs.flatMap((was) => {
    const job = jobs.get(was.id);
    if (!job) return [`${was.id} is gone`];
    const look = !isUnfinished(was) && job.status === was.status ? whole : fixed;
    const now = look(job);
    const then = look(was);
    const stays = keepsSteps(was, job) && (was.startedAt === null || job.startedAt === was.startedAt)
      && then.length === now.length && then.every((value, index) => value === now[index]);
    return [
      ...(stays ? [] : [`${was.id} was rewritten`]),
      ...lost(was, job).map(({ step, repair }) => `rule 165: step ${step} of ${was.id} went into ${repair}, which does not have it`),
    ];
  });
}

export function workshopBooksOf(workshop: Workshop, now: number, timeZone = 'UTC'): WorkshopBooks {
  return {
    now,
    timeZone,
    equipment: workshop.machines().map((code) => workshop.equipment(code)),
    plans: workshop.plans().map((id) => workshop.plan(id)).map((plan) => ({ ...plan, active: plan.active ?? true, countedFrom: plan.countedFrom ?? 'when it was done' })),
    jobs: workshop.jobs().map((id) => workshop.job(id)),
    standstills: workshop.standstills(),
    movements: workshop.movements().map((id) => workshop.movement(id)),
  };
}
