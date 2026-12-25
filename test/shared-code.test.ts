import { CURRENCY_FRACTION_DIGITS } from '@objectstack/spec/data';
import { describe, expect, it, vi } from 'vitest';
import { decimalsOf } from '../src/logic/currencies';
import * as locks from '../src/logic/locks';
import { machineOf } from '../src/logic/maintenance/machines';
import * as quantities from '../src/logic/quantities';
import { refuseAll } from '../src/logic/refusals';
import { refuseUnitEntered } from '../src/logic/units-entered';
import { LOCKS } from '../src/maintenance/locks';
import { DAYS } from '../src/posting/days';
import { QUANTITIES } from '../src/posting/quantities';
import { REFUSE_ALL } from '../src/posting/refusals';
import { UNIT_ENTERED } from '../src/posting/units-entered';
import { QUALITY_LOCKS } from '../src/quality/locks';

/**
 * Until all hooks, actions and jobs are functions, some code is there twice: as a function in src/logic, and as a text for the bodies that are still texts. This runs
 * both on the same input. ⛔ Who changes one of them changes the other. With the last body that needs a text, the text and its test here go.
 */
const inText = <T>(text: string, answers: string, given: Record<string, unknown> = {}): T => new Function(...Object.keys(given), `${text}\nreturn ${answers};`)(...Object.values(given));

/** What a function answers or refuses. */
const outcome = async (run: () => unknown) => {
  try {
    return { answer: await run() };
  } catch (refusal) {
    return { refusal };
  }
};

/** Numbers that look random and are the same in every run. */
const numbers = (seed: number) => () => {
  seed = (seed * 48_271) % 2_147_483_647;
  return seed / 2_147_483_647;
};

it('names the same day', async () => {
  for (const timezone of ['Europe/Berlin', 'Asia/Shanghai', 'America/Los_Angeles', 'UTC', '']) {
    const theirs = inText<{ dayOf: (moment: string) => string }>(DAYS, '{ dayOf }', { ctx: { timezone } });
    const random = numbers(7);
    vi.resetModules(); // it keeps the calendar of its first call, and a script runs once
    const { dayOf } = await import('../src/logic/days');
    for (let i = 0; i < 300; i++) {
      const moment = new Date(Date.UTC(2020, 0, 1) + Math.floor(random() * 4e11)).toISOString();
      expect(dayOf({ timezone }, moment), `${moment} in ${timezone}`).toBe(theirs.dayOf(moment));
    }
  }
});

describe('Quantities', () => {
  const texts = inText<Pick<typeof quantities, 'whole' | 'fromWhole' | 'inDecimals' | 'baseQuantity'>>(QUANTITIES, '{ whole, fromWhole, inDecimals, baseQuantity }');

  it('are counted and shown the same', () => {
    for (const quantity of [0, 1.5, '2.25', 0.00001, 1234567890.12345, -3, '', null, 'x']) {
      expect(quantities.whole(quantity), String(quantity)).toBe(texts.whole(quantity));
      expect(quantities.fromWhole(texts.whole(quantity))).toBe(texts.fromWhole(texts.whole(quantity)));
      for (const decimals of [0, 3, 5]) expect(quantities.inDecimals(texts.whole(quantity), decimals)).toBe(texts.inDecimals(texts.whole(quantity), decimals));
    }
  });

  it('have the same base quantity, or the same refusal', () => {
    const random = numbers(11);
    const pick = <T>(...some: T[]) => some[Math.floor(random() * some.length)];
    const seen = new Set<string>();
    for (let i = 0; i < 20_000; i++) {
      const line = {
        line_number: i % 9, unit: pick('EA', 'BOX', null, 'BOX', 'BOX'),
        quantity: pick(0, -1, 1, 0.00001, Math.floor(random() * 1e4), Number((random() * 100).toFixed(pick(1, 3, 5))), Math.floor(random() * 1e10) / 1e5),
      };
      const item = { code: 'LEG', base_unit: 'EA', decimals: pick<unknown>(0, 0, 2, '3', 5) };
      const unit = pick(undefined, { base_units_per_unit: pick<unknown>(12, 0.5, '0.33333', 0.00001, 1000, Math.floor(random() * 1e8) / 1e5) });
      const answer = quantities.baseQuantity(line, item, unit);
      expect(answer, JSON.stringify({ line, item, unit })).toEqual(texts.baseQuantity(line, item, unit));
      seen.add(answer.refusal?.code ?? 'ok');
    }
    expect([...seen].sort()).toEqual(['NOT_WHOLE', 'QUANTITY_NOT_ABOVE_ZERO', 'ROUNDS_TO_ZERO', 'TOO_MANY_DECIMALS', 'UNIT_NOT_OF_ITEM', 'ok']);
  });
});

describe('Taking a row', () => {
  /** A database with one row, which other people change before the first `others` writes, and everything that was asked of it. */
  const database = (row: Record<string, unknown> | null, others = 0) => {
    const asked: unknown[] = [];
    const object = (name: string) => ({
      findOne: async (query: unknown) => (asked.push([name, 'findOne', query]), row && { ...row }),
      update: async (...change: unknown[]) => (asked.push([name, 'update', ...change]), others-- > 0 ? 0 : 1),
    });
    return { ctx: { timezone: 'UTC', api: { object } } as any, asked };
  };
  const NAMES = ['takeMachine', 'takeJob', 'takePlan', 'takeInspectionPlan'] as const;

  it.each(NAMES)('%s asks the same of the database, and answers the same', async (name) => {
    for (const [row, others] of [[{ id: 'a', active: true, status: 'open' }, 0], [{ id: 'a', active: false, status: 'done' }, 3], [{ id: 'a', active: true, status: 'open' }, 1000], [null, 0]] as const) {
      const [one, two] = [database(row, others), database(row, others)];
      const text = inText<Record<string, (id: string) => Promise<unknown>>>(QUALITY_LOCKS, '{ takeMachine, takeJob, takePlan, takeInspectionPlan }', { ctx: two.ctx });
      expect(await outcome(() => locks[name](one.ctx, 'a'))).toEqual(await outcome(() => text[name]('a')));
      expect(one.asked).toEqual(two.asked);
      expect(one.asked.length).toBeGreaterThan(0);
    }
  });

  it('names a machine the same', () => {
    const machine = { name: 'Lift', code: 'LIFT' };
    expect(machineOf(machine)).toBe(inText<typeof machineOf>(LOCKS, 'machineOf')(machine));
  });
});

it('refuses the same unit on a line, in the same words', async () => {
  const item = { id: 'i', code: 'LEG', base_unit: 'EA' };
  const refused = new Set<unknown>();
  let looked = false;
  for (const user of [{ id: 'u' }, null])
    for (const isSystem of [true, false])
      for (const unit of ['EA', 'BOX', 'PAL', undefined])
        for (const previous of [null, { unit: 'PAL', item: 'i' }, { unit: 'PAL', item: 'other' }])
          for (const line_number of [3, null]) {
            // The units that the item has, and everything that was asked for them.
            const database = () => {
              const asked: unknown[] = [];
              const find = (name: string) => async (query: unknown) => (asked.push([name, 'find', query]), [{ unit: 'PCK' }, { unit: 'BOX' }]);
              const ctx = { user, session: { isSystem }, previous, input: { unit }, timezone: 'UTC', event: 'beforeUpdate', api: { object: (name: string) => ({ find: find(name) }) } } as any;
              return { ctx, asked };
            };
            const [one, two] = [database(), database()];
            const line = { unit, item: 'i', line_number };
            const byPerson = Boolean(user && !isSystem);
            const theirs = await outcome(() => inText<(item: unknown) => Promise<void>>(UNIT_ENTERED, 'refuseUnitEntered', { ctx: two.ctx, line, byPerson })(item));
            expect(await outcome(() => refuseUnitEntered(one.ctx, line, item))).toEqual(theirs);
            expect(one.asked).toEqual(two.asked);
            looked ||= one.asked.length > 0;
            refused.add((theirs.refusal as { reason: string } | undefined)?.reason);
          }
  expect(refused).toEqual(new Set([undefined, 'price', 'entered']));
  expect(looked).toBe(true);
});

it('refuses for several things in the same way', async () => {
  const text = inText<typeof refuseAll>(REFUSE_ALL, 'refuseAll');
  const things = Array.from({ length: 7 }, (_, i) => ({ reason: i % 2 ? 'bills' : 'orders', params: { of: String(i) } }));
  for (const several of [1, 2, 5, 6, 7])
    for (const params of [undefined, { plan: 'Legs' }])
      for (const alone of [undefined, null, 'by_itself']) {
        const given = [things.slice(0, several), params, alone] as const;
        const { refusal } = await outcome(() => refuseAll('INSPECTION_PLAN_OF_OPERATIONS', ...given));
        expect(refusal).toBeDefined();
        expect(refusal).toEqual((await outcome(() => text('INSPECTION_PLAN_OF_OPERATIONS', ...given))).refusal);
      }
});

it('knows as many decimals of every currency as the platform', () => {
  for (const [currency, decimals] of Object.entries(CURRENCY_FRACTION_DIGITS)) expect(decimalsOf(currency), currency).toBe(decimals);
  expect(decimalsOf(undefined)).toBe(2);
});
