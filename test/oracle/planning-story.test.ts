import { describe, expect, it } from 'vitest';
import { EXACT_PLACES, parseDecimal } from './decimal';
import { createPlan, workOut, type Plan, type PlanBooks, type Suggestion } from './planning';
import { accepted, brokenInPlan, randomBooks } from './planning-story';
import { dice } from './story';

const TODAY = '2026-12-23';
const SEEDS = Array.from({ length: 400 }, (_, index) => index + 1);
const booksOf = (seed: number) => randomBooks({ seed, today: TODAY, circles: seed % 10 === 0, rework: seed % 4 === 1, places: seed % 4 === 3, halves: seed % 5 === 2 });
/** Rule 265: quantity and days of a suggestion, not when it is ready. */
const core = ({ suggestions }: Plan, without?: Suggestion) => suggestions.filter((one) => one !== without)
  .map(({ item, place, kind, quantity, neededOn, on }) => [item, place, kind, quantity, neededOn, on].join(' ')).sort();
const earliest = ({ suggestions }: Plan) => suggestions.filter((one) => !suggestions.some((other) => other.item === one.item && other.place === one.place && other.neededOn < one.neededOn));
const each = (work: (seed: number, books: PlanBooks, plan: Plan) => void) => {
  for (const seed of SEEDS) {
    const books = booksOf(seed);
    try {
      work(seed, books, workOut(books));
    } catch (error) {
      console.error(`The books of seed ${seed}`);
      throw error;
    }
  }
};

describe('random books', () => {
  it('are the same for the same seed', () => {
    expect(booksOf(7)).toEqual(booksOf(7));
    expect(booksOf(7)).not.toEqual(booksOf(8));
  });

  it('give a plan that covers what is needed and suggests nothing more', () => {
    each((_seed, books, plan) => expect(brokenInPlan(books, plan)).toEqual([]));
  });

  it('give the same plan whatever the order in which they are read', () => {
    each((seed, books, plan) => {
      const { between } = dice(seed + 1000);
      const mixed = <T>(rows: T[]) => rows.map((row) => ({ row, at: between(0, 1_000_000) })).sort((a, b) => a.at - b.at).map(({ row }) => row);
      const { items, sales, purchases, requests, workOrders, stock, levels, bills, warehouses } = books;
      const other = workOut({
        ...books, items: mixed(items), sales: mixed(sales), purchases: mixed(purchases), requests: mixed(requests), workOrders: mixed(workOrders), stock: mixed(stock), levels: mixed(levels), bills: mixed(bills), warehouses: mixed(warehouses),
      });
      expect(other).toEqual(plan);
    });
  });

  it('keep every other suggestion when one is accepted (rule 265)', () => {
    each((_seed, books, plan) => {
      for (const one of earliest(plan)) {
        const next = workOut(accepted(books, one, books.items.find(({ code }) => code === one.item)!.days ?? 0));
        expect(core(next)).toEqual(core(plan, one));
      }
    });
  });

  it('come out the same for one item alone (rule 264)', () => {
    each((_seed, books, plan) => {
      for (const { item, place, cover } of plan.cover) {
        const { cover: found, plan: again } = createPlan(books).alone(item, place, plan.suggestions);
        expect(found).toBe(parseDecimal(cover, EXACT_PLACES));
        expect(core({ ...plan, suggestions: again() })).toEqual(core({ ...plan, suggestions: plan.suggestions.filter((one) => one.item === item && one.place === place) }));
      }
    });
  });

  it('between them meet everything a plan can say', () => {
    const met = new Set<string>();
    each((_seed, _books, { suggestions, messages, late, couldNot, misses, leftOut, stuck }) => {
      for (const { kind, minimumOnly, lateBy, waitsFor } of suggestions) for (const what of [kind, minimumOnly && 'minimum', lateBy !== null && lateBy > 0 && 'late', waitsFor.length > 0 && 'waits']) if (what) met.add(what);
      for (const { kind } of messages) met.add(kind);
      for (const { possible } of late) met.add(possible === null ? 'never' : 'served late');
      for (const { why } of couldNot) met.add(why);
      if (misses.length > 0) met.add('misses');
      if (leftOut.length > 0) met.add('left out');
      if (stuck.length > 0) met.add('stuck');
    });
    expect([...met].sort()).toEqual([
      'inactive', 'late', 'left out', 'less needed', 'made from itself', 'make', 'minimum', 'misses', 'needed earlier', 'never', 'no active bill', 'not needed', 'order', 'served late', 'still a draft', 'stuck', 'too early', 'waits',
    ]);
  });
});
