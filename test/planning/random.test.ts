import { describe, expect, it } from 'vitest';
import { createPlan, workOut, type PlanBooks } from '../oracle/planning';
import { randomBooks } from '../oracle/planning-story';
import { calculate, TODAY } from './company';
import { inputOf, said, saidByTheOther } from './second-calculation';

/**
 * Random companies, planned here and by the second calculation (test/oracle/README.md). Twenty-five thousand of them: every seed once as it is, once
 * with bills that may go in a circle, once with work orders that make an item out of itself, once with several that do so between places,
 * and once with drafts that ask for a part of a piece.
 */
const SEEDS = 5_200;
const AT_A_TIME = 520;

/** Null for a company that nothing is planned for: without a main warehouse the run does not begin (rule 252). */
function company(seed: number, more: { circles?: boolean; rework?: boolean; places?: boolean; halves?: boolean } = {}): PlanBooks | null {
  const books = randomBooks({ seed, today: TODAY, ...more });
  return books.main ? books : null;
}

const seeds = Array.from({ length: SEEDS / AT_A_TIME }, (_, i) => i * AT_A_TIME + 1);

describe.each([{}, { circles: true }, { rework: true }, { places: true }, { halves: true }])('Random companies %j', (more) => {
  it.each(seeds)('are planned as the second calculation plans them, from seed %i', async (first) => {
    for (let seed = first; seed < first + AT_A_TIME; seed++) {
      const books = company(seed, more);
      if (!books) continue;
      const plan = await calculate(inputOf(books));
      expect(said(plan, books), `seed ${seed}`).toEqual(saidByTheOther(workOut(books), books));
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
      const books = company(seed);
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
      const books = company(seed);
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
