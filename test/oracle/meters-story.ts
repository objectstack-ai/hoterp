/** What a story of a workshop holds besides with `meters`: machines with a meter, plans that go by it, and what people do with readings. */
import { addDays, numberOf } from './calendar';
import { formatDecimal, parseDecimal, PLACES } from './decimal';
import type { Person, Plan, Reading, Workshop, WorkshopAnswer } from './maintenance';
import type { Name, WorkshopKind } from './maintenance-story';
import type { Day, Decimal } from './stock';
import type { dice } from './story';

export type MeterStep =
  | { do: 'enter a reading'; equipment: string; value: Decimal; day?: Day }
  /** Readings are named as the model names them: the first is R000001, in the order of entry. */
  | { do: 'delete a reading'; reading: string }
  | { do: 'replace a meter'; equipment: string; last: Decimal; first: Decimal }
  | { do: 'correct a reading'; reading: string; value: Decimal }
  /** The model names the copies P12-SAW2 and so on. */
  | { do: 'copy a plan'; plan: string; to: string[]; firstDue?: Day };

const METER_STEPS: MeterStep['do'][] = ['enter a reading', 'delete a reading', 'replace a meter', 'correct a reading', 'copy a plan'];
export const isMeterStep = <S extends { do: string }>(step: S): step is Extract<S, MeterStep> => (METER_STEPS as string[]).includes(step.do);

export function playMeters(workshop: Workshop, step: MeterStep, by: Person): WorkshopAnswer {
  switch (step.do) {
    case 'enter a reading': return workshop.enterReading(step, by);
    case 'delete a reading': return workshop.deleteReading(step.reading, by);
    case 'replace a meter': return workshop.replaceMeter(step.equipment, step, by);
    case 'correct a reading': return workshop.correctReading(step.reading, step.value, by);
    case 'copy a plan': return workshop.copyPlan(step.plan, step.to, step, by);
  }
}

/** The units, what a machine runs in a day at most, and a usual interval, both in hundredths. */
const METERS: Record<string, { meter: string; most: number; interval: number }> = {
  SAW: { meter: 'hours', most: 900, interval: 40_00 },
  SAW2: { meter: 'hours', most: 1500, interval: 60_00 },
  DRILL: { meter: 'hours', most: 600, interval: 30_00 },
  PRESS: { meter: 'pieces', most: 150_00, interval: 900_00 },
  VAN: { meter: 'kilometres', most: 180_00, interval: 1200_00 },
};
export const withMeter = <M extends { code: string }>(machine: M): M & { meter?: string } => (METERS[machine.code] ? { ...machine, meter: METERS[machine.code].meter } : machine);
export const ANOTHER_SAW = { code: 'SAW2', responsible: 'Priya' };
export const plansByMeter = (today: Day): Plan[] => [
  { id: 'P12', equipment: 'SAW', name: 'Change the blade', run: '40', firstDueAt: '40', runBefore: '5', steps: ['Blade', 'Riving knife'], parts: [{ item: 'BELT', quantity: '1' }] },
  { id: 'P13', equipment: 'VAN', name: 'Change the oil', every: 2, unit: 'months', firstDue: addDays(today, 50), daysBefore: 7, run: '1500', firstDueAt: '1000', runBefore: '100', parts: [{ item: 'OIL', quantity: '4.5' }] },
  { id: 'P14', equipment: 'PRESS', name: 'Renew the seal', run: '2000', firstDueAt: '2000', technician: 'Priya' },
  { id: 'P15', equipment: 'DRILL', name: 'Change the brushes', every: 30, unit: 'days', firstDue: addDays(today, 30), run: '62.5', firstDueAt: '60', steps: ['Brushes'] },
  { id: 'P16', equipment: 'SAW2', name: 'Look at the bearings', run: '150', firstDueAt: '100', runBefore: '149.99', active: false },
];

const HUNDREDTH = 10n ** BigInt(PLACES - 2);
const inHundredths = (number: Decimal) => Number(parseDecimal(number)! / HUNDREDTH);
const written = (hundredths: number) => formatDecimal(BigInt(hundredths) * HUNDREDTH);

interface Teller extends ReturnType<typeof dice> {
  workshop: Workshop;
  firstDay: Day;
  today: () => Day;
  slip: (share: number) => boolean;
  on: (kind: WorkshopKind) => boolean;
  tell: (by: Name, deed: MeterStep) => { ok: boolean };
}

export function meterTellers({ workshop, firstDay, today, slip, on, tell, between, chance, pick }: Teller) {
  /** How much each machine has really run up to the end of each day of the story, whatever people have read. */
  const really = new Map<string, number[]>();
  const metered = () => workshop.machines().map((code) => workshop.equipment(code)).filter(({ meter }) => meter !== undefined);
  const readingsOf = (code: string) => workshop.readings(code);
  const allReadings = () => metered().flatMap(({ code }) => readingsOf(code));
  const reallyOn = (code: string, day: Day) => really.get(code)?.[numberOf(day) - numberOf(firstDay)] ?? 0;
  const showsTooMuch = (code: string) => inHundredths(workshop.equipment(code).run ?? 0) > reallyOn(code, today());
  const byHours = (code: string) => workshop.equipment(code).meter === 'hours';

  /** Whether the plan of a done job has an unfinished one right after it, due at a run. */
  const isCountedFrom = (id: string) => {
    const { plan } = workshop.job(id);
    if (plan === null) return false;
    const [before, last] = workshop.jobs().map((job) => workshop.job(job)).filter((job) => job.plan === plan).slice(-2);
    return before.id === id && last !== undefined && last.dueAt !== null;
  };

  /** The run that fits between two readings and is nearest to what the machine has really run. */
  const fitting = (code: string, day: Day, before: Reading | undefined, after: Reading | undefined) => {
    const mostBetween = (from: Day, to: Day) => (byHours(code) ? (numberOf(to) - numberOf(from) + 1) * 24_00 : Infinity);
    const least = Math.max(before ? inHundredths(before.run) : 0, after ? inHundredths(after.run) - mostBetween(day, after.day) : 0);
    const most = Math.min(before ? inHundredths(before.run) + mostBetween(before.day, day) : Infinity, after ? inHundredths(after.run) : Infinity);
    return Math.max(least, Math.min(most, reallyOn(code, day)));
  };
  /** What somebody reads on the meter of that day. */
  const valueOn = (code: string, day: Day): string => {
    const readings = readingsOf(code);
    const before = readings.filter((one) => one.day <= day).at(-1);
    const value = Math.max(0, fitting(code, day, before, readings.find((one) => one.day > day)) - inHundredths(before?.carried ?? 0));
    // A digit too many is noticed at once only where the unit is hours.
    return written(slip(0.04) ? value * 10 + 700 : value);
  };

  return {
    aDayGoesBy: () => {
      for (const { code, active, standingSince } of metered()) {
        const { most } = METERS[code] ?? METERS.DRILL;
        const runs = active && standingSince === null && chance(0.8);
        const whole = byHours(code) ? 1 : 100;
        const list = really.get(code) ?? [];
        const ran = (list.at(-1) ?? 0) + (runs ? between(0, most / whole) * whole : 0);
        while (list.length < numberOf(today()) - numberOf(firstDay)) list.push(list.at(-1) ?? 0);
        really.set(code, [...list, ran]);
      }
    },
    valueOn,
    enterReadings: () => {
      for (const { code } of metered().filter(({ active }) => active || slip(0.05))) {
        if (!chance(0.25)) continue;
        const by = pick(['Emil', 'Eva', 'Tom', 'Priya', 'Dana'] as const);
        const day = slip(0.02) ? addDays(today(), 1) : on('days in the past') && chance(0.2) ? addDays(today(), -between(1, 6)) : today();
        if (showsTooMuch(code) && !slip(0.2)) continue;
        const value = slip(0.02) || showsTooMuch(code) ? pick(['0', '12.345']) : valueOn(code, day);
        tell(by, { do: 'enter a reading', equipment: code, value, ...(day === today() ? {} : { day }) });
      }
      if (slip(0.01)) tell('Emil', { do: 'enter a reading', equipment: 'LIFT', value: '10' });
    },
    /** Somebody sees that the machine shows more than can be true, and puts the last reading right that can be. */
    putRight: () => {
      for (const { code } of metered()) {
        if (!showsTooMuch(code) || !chance(0.4)) continue;
        const readings = readingsOf(code);
        for (const [index, one] of [...readings.entries()].reverse()) {
          if (inHundredths(one.run) <= reallyOn(code, one.day)) continue;
          const value = written(Math.max(0, fitting(code, one.day, readings[index - 1], readings[index + 1]) - inHundredths(one.carried)));
          if (one.job !== null ? value === one.value : (one.newMeter || readings[index + 1]?.newMeter) && index < readings.length - 1) continue;
          tell('Dana', one.job === null ? { do: 'delete a reading', reading: one.id } : { do: 'correct a reading', reading: one.id, value });
          break;
        }
      }
    },
    correct: () => {
      const byJobs = allReadings().filter(({ job }) => job !== null || slip(0.05));
      if (byJobs.length === 0) return;
      // Now and then one from which an unfinished job has its *due at*.
      const counted = byJobs.filter(({ job }) => job !== null && isCountedFrom(job));
      const { id, equipment, run, carried } = pick(counted.length > 0 && chance(0.5) ? counted : byJobs.slice(-12));
      const readings = readingsOf(equipment);
      const place = readings.findIndex((one) => one.id === id);
      const [least, most] = [readings[place - 1]?.run ?? 0, readings[place + 1]?.run ?? run].map(inHundredths);
      const value = Math.max(0, between(least, Math.max(least, most)) - inHundredths(carried)) + (slip(0.1) ? 500_00 : 0);
      tell(slip(0.1) ? 'Tom' : 'Dana', { do: 'correct a reading', reading: id, value: written(value) });
    },
    takeBack: () => {
      const readings = allReadings();
      const last = readings.filter((one, index) => readings[index + 1]?.equipment !== one.equipment);
      const free = readings.filter(({ id, job, newMeter }, index) => job === null && !newMeter && !readings[index + 1]?.newMeter && !last.some((one) => one.id === id));
      const replaced = last.filter(({ newMeter }) => newMeter);
      const resting = free.filter(({ equipment }) => !workshop.equipment(equipment).active);
      const from = slip(0.25) ? readings : replaced.length > 0 && chance(0.5) ? replaced : resting.length > 0 && chance(0.5) ? resting : free;
      if (from.length === 0) return;
      const { id, by } = pick(from.slice(-20));
      tell(by === 'Tom' || by === 'Priya' ? by : slip(0.1) ? 'Tom' : 'Dana', { do: 'delete a reading', reading: id });
    },
    replaceMeter: () => {
      const { code } = pick(metered().filter(({ active }) => active || slip(0.1)));
      tell(slip(0.1) ? 'Tom' : 'Dana', { do: 'replace a meter', equipment: code, last: slip(0.1) ? '0.5' : valueOn(code, today()), first: pick(['0', '0', '3.25', '1200']) });
    },
    copyPlan: () => {
      const { id, every } = workshop.plan(pick(workshop.plans()));
      const to = Object.keys(METERS).concat('LIFT').filter(() => chance(0.4));
      if (to.length === 0) return;
      const firstDue = every === undefined || slip(0.1) ? {} : { firstDue: addDays(today(), between(0, 60)) };
      tell(slip(0.1) ? 'Tom' : 'Dana', { do: 'copy a plan', plan: id, to, ...firstDue });
    },
    /** Whether a plan that has a run is due now, by its date or by its run. */
    isDue: ({ equipment, run, nextDue, daysBefore, nextDueAt, runBefore = 0 }: ReturnType<Workshop['plan']>) => run !== undefined
      && ((nextDue !== null && today() >= addDays(nextDue, -daysBefore)) || inHundredths(workshop.equipment(equipment).run ?? 0) >= inHundredths(nextDueAt!) - inHundredths(runBefore)),
    /** Half the time or half the run, so that the plan is due before its unfinished job. */
    shorter: ({ every, run }: Plan): Partial<Plan> => (every !== undefined && (run === undefined || chance(0.5))
      ? { every: Math.ceil(every / 2), daysBefore: 0 }
      : { run: written(Math.ceil(inHundredths(run!) / 2)), runBefore: '0' }),
    /** What can be changed of a plan because its machine has a meter. */
    planPatches: ({ equipment, run, every, countedFrom }: Plan): Partial<Plan>[] => {
      const usual = METERS[equipment];
      if (!usual) return slip(0.2) ? [{ run: '50' }] : [];
      if (countedFrom === 'fixed dates' && !slip(0.2)) return [];
      const some = written(between(5, 15) * (usual.interval / 10));
      if (run === undefined) return [{ run: some }, { run: some, firstDueAt: written(reallyOn(equipment, today()) + between(0, usual.interval)) }];
      return [
        { run: some, runBefore: '0' }, { runBefore: written(between(0, slip(0.5) ? usual.interval * 2 : Math.min(usual.interval / 4, inHundredths(run) - 1))) },
        { firstDueAt: undefined },
        ...(every === undefined ? [{ every: 1, unit: 'months' as const, firstDue: addDays(today(), between(0, 30)) }] : [{ run: undefined }, { every: undefined, unit: undefined }]),
      ];
    },
  };
}
