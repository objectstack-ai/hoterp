import { describe, expect, it } from 'vitest';
import { brokenCosts, changedWhenClosed, costBooksOf, outOfBalance, type CostBooks } from './cost-holds';
import { createModel, type Model } from './model';
import { brokenDays, brokenProductCosts, daysOf } from './product-cost-holds';
import { productCostStory, type ProductCostStep } from './product-cost-story';
import { play, settle, story, world } from './story';

const TODAY = '2026-12-23';
const seeds = (count: number) => Array.from({ length: count }, (_, at) => at + 1);

const KINDS_OF_STEPS: ProductCostStep['do'][] = [
  'save', 'reverse', 'cost entry', 'post conversion', 'reverse conversion', 'release work order', 'post material issue', 'post report', 'reverse made', 'finish', 'reopen work order',
  'save return', 'post document', 'reverse document', 'close accounts', 'next day', 'value',
];
/** Rule 129, by hand: minutes × the hourly rate ÷ 60 of each report that is not reversed, rounded to the cent. */
const wagesOf = (model: Model) => {
  const cents = model.making.reports().map((id) => model.making.reportOf(id)).filter(({ status }) => status === 'posted').reduce((all, { order, operation, minutes, reverses }) => {
    if (reverses) return all;
    const { workCenter } = model.making.order(order).operations.find(({ number }) => number === operation)!;
    return all + Math.round((Number(minutes ?? 0) * (workCenter ? RATES[workCenter as keyof typeof RATES] : 0) * 100) / 60 + 1e-9);
  }, 0);
  return String(cents / 100);
};
/** Of the world of the stories. */
const RATES = { SAW1: 36, OVEN: 24.5 };

describe('random stories of what products cost', () => {
  const steps = new Map<string, number>();
  const count = (what: string) => void steps.set(what, (steps.get(what) ?? 0) + 1);
  const told = { runs: 0, withWork: 0, closedOverProducts: 0, settled: 0, notSettled: 0, losses: 0, atZero: 0, takenOff: 0 };
  it('are the same for the same seed', () => expect(productCostStory({ seed: 7, today: TODAY })).toEqual(productCostStory({ seed: 7, today: TODAY })));

  // Many hundreds of thousands of steps were played while this was written. The seeds after 400 are those that found something then.
  it.each([...seeds(400), 429, 926, 1824, 4757, 5893])('seed %i: nothing is lost, every order comes to an end, and another run changes nothing', (seed) => {
    let before: CostBooks | undefined;
    /** The orders that were finished since the last run. */
    const finished = new Set<string>();
    productCostStory({ seed, today: TODAY }, (model, step) => {
      count(step.do);
      if (step.do === 'save material issue') count(step.issue.kind);
      if (step.do === 'save' && step.movement.reason) count(step.movement.reason);
      if (step.do === 'save work order' && step.order.operations?.some(({ workCenter }) => workCenter)) count('with a work center');
      if (step.do === 'finish') finished.add(step.order);
      if (step.do === 'value') finished.clear();
      if (step.do !== 'value' && step.do !== 'close accounts') return;
      const { making } = model.costs;
      const orders = model.making.orders();
      const books = costBooksOf(model);
      if (before) expect(changedWhenClosed(before, books)).toEqual([]);
      before = books;
      if (step.do === 'close accounts') {
        // Rule 88: a closing waits for a run that settles what was finished by then.
        expect([...finished].filter((id) => model.making.order(id).status === 'finished' && model.making.order(id).finishedOn! <= step.through)).toEqual([]);
        if (model.ledger().some(({ reason, date }) => reason === 'made' && date <= step.through)) told.closedOverProducts++;
        return;
      }
      expect([...brokenCosts(books), ...brokenDays(model), ...daysOf(model).flatMap((day) => brokenProductCosts(model, day))]).toEqual([]);
      expect(making.work()).toBe(wagesOf(model));
      const state = () => [model.costs.valueRows(), orders.map((id) => making.rows(id))];
      const was = state();
      model.costs.run();
      expect(state()).toEqual(was);

      told.runs++;
      if (making.work() !== '0') told.withWork++;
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
    const { closedOverProducts, ...others } = told;
    for (const [what, times] of Object.entries(others)) expect(times, what).toBeGreaterThan(80);
    expect(closedOverProducts).toBeGreaterThan(15);
    // Without a kind of step the rest would stay green.
    for (const step of [...KINDS_OF_STEPS, 'issue', 'return', 'own use', 'found', 'with a work center']) expect(steps.get(step) ?? 0, step).toBeGreaterThan(20);
  });
});

describe('the same with work done outside', () => {
  const told = { received: 0, billed: 0, billedAhead: 0, notBilled: 0, onMade: 0 };
  it.each(seeds(150))('seed %i', (seed) => {
    productCostStory({ seed, today: TODAY, outside: true }, (model, step) => {
      if (step.do !== 'value') return;
      expect([...brokenCosts(costBooksOf(model)), ...brokenDays(model), ...daysOf(model).flatMap((day) => brokenProductCosts(model, day))]).toEqual([]);
      const { making, outside } = model.costs;
      const orders = model.making.orders();
      const state = () => [model.costs.valueRows(), orders.map((id) => [making.rows(id), making.expected(id)])];
      const before = state();
      model.costs.run();
      expect(state()).toEqual(before);

      const { billed, notBilled } = outside.production();
      if (orders.some((id) => making.cost(id).outside !== '0')) told.received++;
      if (billed !== '0') told.billed++;
      if (outside.billedAhead() !== '0') told.billedAhead++;
      if (notBilled !== '0') told.notBilled++;
      if (orders.some((id) => making.output(id).outside !== '0')) told.onMade++;
    });
  });
  // In 4009 a bill has no difference, and is refused because its day is closed.
  it('press Accept Difference only where Post asks for it (rule 71)', () => {
    const pressed = [...seeds(60), 4009].flatMap((seed) => {
      const steps = productCostStory({ seed, today: TODAY, conversions: false, outside: true });
      return steps.flatMap((step, at) => (step.do === 'accept difference' ? [[step.bill, steps[at + 1]] as const] : []));
    });
    expect(pressed.length).toBeGreaterThan(30);
    for (const [bill, next] of pressed) expect(next).toMatchObject({ do: 'post money bill', bill });
  });
  it('come to all that they are for', () => {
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
