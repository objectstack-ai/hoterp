import { describe, expect, it } from 'vitest';
import { brokenCosts, changedWhenClosed, costBooksOf, outOfBalance, type CostBooks } from './cost-holds';
import { createModel } from './model';
import { brokenProductCosts } from './product-cost-holds';
import { productCostStory } from './product-cost-story';
import { play, settle, story, world } from './story';

const TODAY = '2026-12-23';
const seeds = (count: number) => Array.from({ length: count }, (_, at) => at + 1);

describe('random stories of what products cost', () => {
  const told = { runs: 0, settled: 0, notSettled: 0, losses: 0, atZero: 0, takenOff: 0 };
  it('are the same for the same seed', () => expect(productCostStory({ seed: 7, today: TODAY })).toEqual(productCostStory({ seed: 7, today: TODAY })));

  // Many hundreds of thousands of steps were played while this was written. The seeds after 400 are those that found something then.
  it.each([...seeds(400), 429, 926, 1824, 4757, 5893])('seed %i: nothing is lost, every order comes to an end, and another run changes nothing', (seed) => {
    productCostStory({ seed, today: TODAY }, (model, step) => {
      if (step.do !== 'value') return;
      const { making } = model.costs;
      const orders = model.making.orders();
      expect([...brokenCosts(costBooksOf(model)), ...brokenProductCosts(model)]).toEqual([]);
      const state = () => [model.costs.valueRows(), orders.map((id) => making.rows(id))];
      const before = state();
      model.costs.run();
      expect(state()).toEqual(before);

      told.runs++;
      const notSettled = making.notSettled();
      told.settled += orders.filter((id) => model.making.order(id).status === 'finished' && making.output(id).together !== '0' && !(id in notSettled)).length;
      told.notSettled += Object.keys(notSettled).length;
      told.losses += Object.keys(making.losses()).length;
      told.atZero += making.atZero().length;
      told.takenOff += making.takenOff().length;
    });
  });
  it('come to all that they are for', () => {
    expect(told.runs).toBeGreaterThan(1500);
    for (const [what, count] of Object.entries(told)) expect(count, what).toBeGreaterThan(80);
  });
});

describe('what products cost in stories of all the rest', () => {
  // With an inspection in every second one, and conversions in every third.
  it.each([...seeds(12), 53, 62, 79])('seed %i', (seed) => {
    const quality = seed % 2 === 0;
    const steps = story({ seed, today: TODAY, trade: true, money: true, costs: true, making: true, productCosts: true, conversions: seed % 3 === 0, quality, length: 250 });
    const moments: number[] = [];
    const places = world(TODAY, true, true, true, quality);
    let moment = Date.parse(TODAY);
    const model = createModel({ now: () => moment, costs: true, workOrderCosts: true });
    settle(model, places);
    let before: CostBooks | undefined;
    for (const step of steps) {
      moments.push((moment = step.do === 'next day' ? Date.parse(step.day) : moment + 60_000));
      play(model, step, moments, places);
      if (!['value', 'close accounts'].includes(step.do)) continue;
      const books = costBooksOf(model);
      expect([...brokenCosts(books), ...(step.do === 'value' ? brokenProductCosts(model) : [])]).toEqual([]);
      if (before) expect(changedWhenClosed(before, books)).toEqual([]);
      before = books;
    }
    model.costs.run();
    expect(brokenProductCosts(model)).toEqual([]);
    const journals = model.costs.export();
    if (Array.isArray(journals)) expect(journals.map(outOfBalance)).toEqual(journals.map(() => '0'));
  });
});
