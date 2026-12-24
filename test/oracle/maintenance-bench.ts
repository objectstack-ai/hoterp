/** Short ways to write the maintenance of a workshop, for the tests of the model. Machines, items and people are those of the worked examples. */
import { expect } from 'vitest';
import { momentAt } from './calendar';
import { createWorkshop, type Job, type Person, type Plan, type Workshop, type WorkshopMovement, type WorkshopSet } from './maintenance';
import type { Model } from './model';
import { allowedOutcomes, type Deed } from './orders';
import type { Broken, Day, Decimal } from './stock';

const DAY = 86_400_000;
/** Midday on day T. */
export const NOON = Date.UTC(2026, 11, 23, 12);
/** The day T + n. */
export const T = (n = 0): Day => new Date(NOON + n * DAY).toISOString().slice(0, 10);
export const OK = { ok: true };
export const refusedBy = (rule: Broken, more = {}) => expect.objectContaining({ ok: false, rule, ...more });

const person = (user: string, ...sets: WorkshopSet[]): Person => ({ user, sets });
export const EMPLOYEE = person('Emil', 'employee');
export const PRIYA = person('Priya', 'technician');
export const TECHNICIAN = person('Tom', 'technician');
export const DANA = person('Dana', 'maintenance manager');
export const CLERK = person('Marcus', 'clerk');

/** The model that everything below works on. */
export let workshop: Workshop;
let clock: number;
let timeZone: string;
let documents: number;

/** Moves the clock. Without a call it stays where it is. */
export const setClock = (moment: number) => void (clock = moment);
export const clockNow = () => clock;
/** A moment by the clock on the wall. */
export const at = (day: Day, time: string) => momentAt(day, time, timeZone);

export function newWorkshop(zone = 'UTC'): Workshop {
  timeZone = zone;
  clock = NOON;
  documents = 0;
  const fresh = createWorkshop({ timeZone, now: () => clock });
  for (const code of ['SAW', 'VAN', 'LIFT']) expect(fresh.saveEquipment({ code, responsible: 'Dana' })).toEqual(OK);
  fresh.saveItem({ code: 'FILTER', unit: 'piece', decimals: 0 });
  fresh.saveItem({ code: 'BELT', unit: 'piece', decimals: 0 });
  fresh.saveItem({ code: 'OIL', unit: 'litre', decimals: 3 });
  fresh.saveUnit('OIL', 'US gallon', '3.78541');
  for (const code of ['MAIN', 'SHOP']) fresh.saveWarehouse(code);
  fresh.saveKeeper('MAIN', 'Marcus');
  return fresh;
}
/** Begins anew on an empty model, with the organization in this time zone. */
export const begin = (zone?: string) => {
  workshop = newWorkshop(zone);
};
export const using = <R>(on: Workshop, work: () => R): R => {
  const before = workshop;
  workshop = on;
  try {
    return work();
  } finally {
    workshop = before;
  }
};

// ---- Plans and jobs ----

type Every = `${number} ${NonNullable<Plan['unit']>}`;
/** Saves a plan of LIFT, `plan('P', '3 months', '2026-01-15')`, and gives the answer. */
export const tryPlan = (id: string, every: Every, firstDue: Day, rest: Partial<Plan> = {}) => {
  const [count, unit] = every.split(' ');
  return workshop.savePlan({ id, equipment: 'LIFT', name: `Service ${id}`, every: Number(count), unit: unit as Plan['unit'], firstDue, ...rest });
};
export const plan = (...given: Parameters<typeof tryPlan>) => expect(tryPlan(...given)).toEqual(OK);
/** Saves the plan again with something changed. */
export const changePlan = (id: string, patch: Partial<Plan>) => {
  const { nextDue: _, lastDone: __, unfinished: ___, ...before } = workshop.plan(id);
  return workshop.savePlan({ ...before, ...patch });
};
export const nextDue = (id: string) => workshop.plan(id).nextDue;

/** One run of the hourly check; gives the jobs that it made. */
export const check = (): string[] => {
  const answer = workshop.checkMaintenance();
  if (!answer.ok) throw new Error(answer.says);
  return answer.made!;
};
/** The job that an answer says was made. */
export const madeBy = (answer: ReturnType<Workshop['makeJobNow']>): string => {
  expect(answer).toMatchObject({ ok: true, made: [expect.any(String)] });
  return (answer as { made: string[] }).made[0];
};
export const makeNow = (id: string) => madeBy(workshop.makeJobNow(id));
export const report = (equipment: string, standsStillSince?: number, by = EMPLOYEE) =>
  madeBy(workshop.reportFault({ equipment, what: 'It rattles', standsStillSince }, by));
export const done = (id: string, day?: Day, more = {}) => expect(workshop.finishJob(id, { day, ...more })).toMatchObject(OK);
/** Runs the check and finishes the one job that it makes, on that day or on the day it is due. */
export const checkAndDo = (day?: Day): Job => {
  const [id, ...others] = check();
  expect(others).toEqual([]);
  const job = workshop.job(id);
  done(id, day ?? job.due!);
  return job;
};
export const cancelled = (id: string, by = DANA) => expect(workshop.cancelJob(id, { reason: 'Not needed' }, by)).toMatchObject(OK);
export const noticesTo = (about: string, job?: string) =>
  workshop.workshopNotices().filter((notice) => notice.about === about && (job === undefined || notice.job === job)).map(({ to }) => to).sort();

// ---- Movements ----

export type Goods = [item: string, quantity: Decimal, unit?: string];
type Rest = Partial<WorkshopMovement>;
const move = (movement: Omit<WorkshopMovement, 'id' | 'lines'>, goods: Goods[], rest: Rest) => {
  const id = rest.id ?? `movement ${++documents}`;
  expect(workshop.save({ ...movement, ...rest, id, lines: goods.map(([item, quantity, unit]) => ({ item, quantity, unit })) })).toEqual(OK);
  expect(workshop.post(id)).toEqual(OK);
  return id;
};
/** Each posts a movement, and gives its id. */
export const stock = (...goods: Goods[]) => move({ type: 'receipt', reason: 'purchase', to: 'MAIN' }, goods, {});
export const issue = (goods: Goods[], rest: Rest = {}) => move({ type: 'issue', reason: 'own use', from: 'MAIN' }, goods, rest);
export const bringBack = (goods: Goods[], rest: Rest = {}) => move({ type: 'receipt', reason: 'brought back', to: 'MAIN' }, goods, rest);

/** `allowedOutcomes` for people in a workshop. */
export const inEveryOrder = <R>(start: () => Workshop, deeds: ((workshop: Workshop, person: number) => void)[], read: (workshop: Workshop) => R): R[] =>
  allowedOutcomes(start, deeds as Deed[], read as (model: Model) => R);
