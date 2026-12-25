import { describe, expect, it } from 'vitest';
import { createPlan, workOut, type PlanBooks } from '../oracle/planning';
import { randomBooks } from '../oracle/planning-story';
import { calculate, TODAY } from './company';
import { inputOf, ordersInARing, said, saidByTheOther } from './second-calculation';

/**
 * Random companies, planned here and by the second calculation (test/oracle/README.md). Ten thousand of them: every seed once as it is and once with bills that may go
 * in a circle.
 */
const SEEDS = 5_200;
const AT_A_TIME = 520;

/** Null for a company that nothing is planned for: without a main warehouse the run does not begin (rule 252). */
function company(seed: number, circles: boolean): PlanBooks | null {
  const books = randomBooks({ seed, today: TODAY, circles });
  return books.main ? books : null;
}

const seeds = Array.from({ length: SEEDS / AT_A_TIME }, (_, i) => i * AT_A_TIME + 1);

describe.each([false, true])('Random companies, bills in a circle: %s', (circles) => {
  it.each(seeds)('are planned as the second calculation plans them, from seed %i', async (first) => {
    for (let seed = first; seed < first + AT_A_TIME; seed++) {
      const books = company(seed, circles);
      if (!books) continue;
      const rings = ordersInARing(books);
      const plan = await calculate(inputOf(books));
      const { stuck, ...mine } = said(plan, rings);
      const { stuck: alone, ...other } = saidByTheOther(workOut(books), rings);
      expect(mine, `seed ${seed}`).toEqual(other);
      expect(stuck, `seed ${seed}`).toEqual(rings ? expect.arrayContaining(alone) : alone);
      for (const { item, place, cover, cover_without_suggestions } of plan.items) {
        const suggested = plan.suggestions.filter((one) => one.item === item && one.place === place).reduce((sum, one) => sum + one.quantity, 0);
        expect(cover - cover_without_suggestions, `seed ${seed}, ${item} in ${place}`).toBe(suggested);
      }
    }
  });
});

describe('The order in which the rows are read', () => {
  it('changes nothing in the plan', async () => {
    for (let seed = 1; seed <= AT_A_TIME; seed++) {
      const books = company(seed, false);
      if (!books) continue;
      const input = inputOf(books);
      const turned = Object.fromEntries(Object.entries(input).map(([name, value]) => [name, Array.isArray(value) ? [...value].reverse() : value])) as typeof input;
      expect(await calculate(turned), `seed ${seed}`).toEqual(await calculate(input));
    }
  });
});

describe('Rule 264: one item once more', () => {
  it.each(seeds.slice(0, 2))('comes out as in the second calculation, from seed %i', async (first) => {
    for (let seed = first; seed < first + AT_A_TIME; seed++) {
      const books = company(seed, false);
      if (!books) continue;
      const input = inputOf(books);
      const { suggestions: open } = workOut(books);
      // Something was found since, or lost.
      const [stock] = input.stock;
      if (stock) {
        stock.usable = Math.max(0, stock.usable + ((seed % 5) - 2) * 1e5);
        books.stock[0].quantity = String(stock.usable / 1e5);
      }
      const standing = open.filter(({ kind }) => kind === 'make').map(({ item, place, quantity, on, minimumOnly }) => ({ item, place, quantity: Math.round(Number(quantity) * 1e5), start_on: on, minimum_only: minimumOnly }));
      for (const { item, place } of new Map(open.map((one) => [`${one.item} ${one.place}`, one])).values()) {
        const plan = await calculate({ ...input, only: [item], standing: standing.filter((one) => one.item !== item) });
        const mine = plan.suggestions.filter((one) => one.place === place).map((one) => [one.quantity / 1e5, one.needed_on, one.start_on, one.opened_by_minimum]);
        const other = createPlan(books).alone(item, place, open.filter((one) => one.item !== item || one.place !== place)).plan().map((one) => [Number(one.quantity), one.neededOn, one.on, one.openedByMinimum]);
        expect(mine, `seed ${seed}, ${item} in ${place}`).toEqual(other);
      }
    }
  });
});
