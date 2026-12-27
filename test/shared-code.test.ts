import { CURRENCY_FRACTION_DIGITS } from '@objectstack/spec/data';
import { describe, expect, it } from 'vitest';
import { decimalsOf } from '../src/logic/currencies';
import { dayOf } from '../src/logic/days';
import * as orderNumbers from '../src/logic/production/order-numbers';
import * as quantities from '../src/logic/quantities';
import { DAYS } from '../src/posting/days';
import { QUANTITIES } from '../src/posting/quantities';
import { ORDER_NUMBERS } from '../src/production/order-numbers';

/**
 * Until the planning run is written as functions too (#341), it needs some code as a text that is in src/logic as a function. This runs both on the same input.
 * ⛔ Who changes one of them changes the other. With the planning run the texts and their tests here go.
 */
const inText = <T>(text: string, answers: string, given: Record<string, unknown> = {}): T => new Function(...Object.keys(given), `${text}\nreturn ${answers};`)(...Object.values(given));

/** Numbers that look random and are the same in every run. */
const numbers = (seed: number) => () => {
  seed = (seed * 48_271) % 2_147_483_647;
  return seed / 2_147_483_647;
};

/** One of these, by chance. */
const picking = (seed: number) => {
  const random = numbers(seed);
  return <T>(...some: T[]) => some[Math.floor(random() * some.length)];
};

it('names the same day', () => {
  for (const timezone of ['Europe/Berlin', 'Asia/Shanghai', 'America/Los_Angeles', 'UTC', '']) {
    const theirs = inText<{ dayOf: (moment: string) => string }>(DAYS, '{ dayOf }', { ctx: { timezone } });
    const random = numbers(7);
    for (let i = 0; i < 300; i++) {
      const moment = new Date(Date.UTC(2020, 0, 1) + Math.floor(random() * 4e11)).toISOString();
      expect(dayOf({ timezone }, moment), `${moment} in ${timezone}`).toBe(theirs.dayOf(moment));
    }
  }
});

describe('Quantities', () => {
  const texts = inText<Pick<typeof quantities, 'whole' | 'fromWhole' | 'rounded' | 'inDecimals' | 'baseQuantity' | 'askedQuantity'>>(QUANTITIES, '{ whole, fromWhole, rounded, inDecimals, baseQuantity, askedQuantity }');

  it('are counted and shown the same', () => {
    for (const quantity of [0, 1.5, '2.25', 0.00001, 1234567890.12345, -3, '', null, 'x']) {
      expect(quantities.whole(quantity), String(quantity)).toBe(texts.whole(quantity));
      expect(quantities.fromWhole(texts.whole(quantity))).toBe(texts.fromWhole(texts.whole(quantity)));
      for (const decimals of [0, 3, 5]) expect(quantities.inDecimals(texts.whole(quantity), decimals)).toBe(texts.inDecimals(texts.whole(quantity), decimals));
    }
    for (const count of [-750_000, -1, 0, 250_002]) for (const below of [0, 49_999, 50_000, 99_999]) expect(quantities.rounded(count, below)).toBe(texts.rounded(count, below));
  });

  it('have the same base quantity, or the same refusal, and a line of a draft asks for the same', () => {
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
      expect(quantities.askedQuantity(line, item, unit), JSON.stringify({ line, item, unit })).toBe(texts.askedQuantity(line, item, unit));
      seen.add(answer.refusal?.code ?? 'ok');
    }
    expect([...seen].sort()).toEqual(['NOT_WHOLE', 'QUANTITY_NOT_ABOVE_ZERO', 'ROUNDS_TO_ZERO', 'TOO_MANY_DECIMALS', 'UNIT_NOT_OF_ITEM', 'ok']);
  });

  // The paragraph before rule 26 of docs/stages/02/design.md. By hand: quantity × what the unit holds.
  it.each([
    ['3 pieces', { quantity: 3 }, 0, undefined, 3],
    ['2.5 pieces', { quantity: 2.5 }, 0, undefined, 2.5],
    ['1.234 litres of an item with two decimals', { quantity: 1.234, unit: 'EA' }, 2, undefined, 1.234],
    ['2.5 boxes of 12', { quantity: 2.5, unit: 'BOX' }, 0, 12, 30],
    ['1.5 boxes of 3', { quantity: 1.5, unit: 'BOX' }, 0, 3, 4.5],
    ['0.3 boxes of 0.01 with two decimals', { quantity: 0.3, unit: 'BOX' }, 2, 0.01, 0.003],
    ['1.5 boxes of 0.66667, with all of its decimals', { quantity: 1.5, unit: 'BOX' }, 0, 0.66667, 1.000005],
    ['1.00001 boxes of 2.5', { quantity: 1.00001, unit: 'BOX' }, 0, 2.5, 2.500025],
    ['0.00001 boxes of 0.00001', { quantity: 0.00001, unit: 'BOX' }, 0, 0.00001, 0.0000000001],
    ['a box of 0.333 with two decimals, which rule 2 rounds', { quantity: 1, unit: 'BOX' }, 2, 0.333, 0.33],
    ['a box that the item no longer has', { quantity: 1, unit: 'BOX' }, 0, undefined, 0],
    ['nothing', { quantity: 0 }, 0, undefined, 0],
    ['less than nothing', { quantity: -2.5 }, 0, undefined, 0],
  ])('a draft asks for: %s', (_, line, decimals, holds, asked) => {
    const answer = quantities.askedQuantity({ line_number: 1, ...line }, { code: 'LEG', base_unit: 'EA', decimals }, holds === undefined ? undefined : { base_units_per_unit: holds });
    expect(answer).toBe(BigInt(Math.round(asked * 1e10)));
  });

  it.each<[number[], number, number?]>([
    [[2.500025, 2.499975], 5], // exactly 5
    [[2.500025, 2.499974], 6], // 5.000001 are left
    [[2.500025, 2.499976], 5], // 4.999999 are left
    [[9.999999], 1],
    [[10], 0],
    [[2.500025], 7.49998, 5], // 7.499975 are left, and go up
  ])('beside drafts for %j pieces, of 10 are left: %d', (drafts, left, decimals = 0) => {
    const asked = drafts.reduce((sum, one) => sum + BigInt(Math.round(one * 1e10)), 0n);
    expect(quantities.fromWhole(quantities.leftBeside(quantities.whole(10), asked, { decimals }))).toBe(left);
  });
});

it('works out the same numbers of a work order, which the calculation of a plan still needs as a text', () => {
  type Numbers = Pick<typeof orderNumbers, 'plannedOf' | 'plannedMinutesOf' | 'dueOf' | 'numbersOf'>;
  const texts = inText<Numbers>(QUANTITIES + ORDER_NUMBERS, '{ plannedOf, plannedMinutesOf, dueOf, numbersOf }');
  const pick = picking(43);
  for (let i = 0; i < 3000; i++) {
    const order = {
      id: 'o', status: pick('draft', 'released', 'finished', 'cancelled'), revision: pick(0, 1), first_released_at: pick(null, '2026-12-01'), quantity: pick(1, 10, 7), bill_makes: pick(1, 3), to_make_quantity: pick(0, 10, 7),
      made_quantity: pick(0, 3, 10), open_quantity: pick(0, 4), may_exceed_percent: pick(0, 10),
    };
    const operations = [10, 20, 30].slice(0, pick(0, 1, 2, 3)).map((operation_number) => ({
      id: `s${operation_number}`, operation_number, reported: pick(true, true, false), setup_minutes: pick(null, 15), minutes: pick(null, 2.5), good_quantity: pick(0, 3, 10), scrapped_quantity: pick(0, 1), ready_quantity: pick(0, 5),
      left_to_do_quantity: pick(0, 5), planned_minutes: pick(null, 40), minutes_reported: pick(0, 12),
    }));
    const materials = ['m1', 'm2', 'm3'].map((id, at) => ({
      id, line_number: at + 1, item: pick('leg', 'glue'), base_quantity: pick(1, 4, 0.33333), waste_percent: pick(null, 0, 5), how_taken: pick('when_reported', 'by_hand'), operation: pick(null, ...operations.map((step) => step.id)),
      required_quantity: pick(0, 10, 13.33333), planned_quantity: pick(null, 10), issued_quantity: pick(0, 4), returned_quantity: pick(0, 1), taken_quantity: pick(0, 6), used_quantity: pick(0, 9), owed_quantity: pick(0, 2),
      still_needed_quantity: pick(0, 4), reserved_quantity: pick(0, 3, 8),
    }));
    const now = { order, operations, materials, decimals: new Map([['leg', 0], ['glue', 3]]) } as any;
    const about = JSON.stringify(now);
    expect(orderNumbers.numbersOf(now), about).toEqual(texts.numbersOf(now));
    for (const material of now.materials) {
      expect(orderNumbers.plannedOf(material, now.order, 3), about).toBe(texts.plannedOf(material, now.order, 3));
      expect(orderNumbers.dueOf(material, now.order, orderNumbers.reportedOf(now.operations), 3), about).toBe(texts.dueOf(material, now.order, orderNumbers.reportedOf(now.operations), 3));
    }
    for (const step of now.operations) expect(orderNumbers.plannedMinutesOf(step, now.order), about).toBe(texts.plannedMinutesOf(step, now.order));
  }
});

it('knows as many decimals of every currency as the platform', () => {
  for (const [currency, decimals] of Object.entries(CURRENCY_FRACTION_DIGITS)) expect(decimalsOf(currency), currency).toBe(decimals);
  expect(decimalsOf(undefined)).toBe(2);
});
