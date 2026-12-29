import { describe, expect, it } from 'vitest';
import { brokenConversions, convertingBooksOf } from './converting-holds';
import { brokenCosts, brokenMonth, changedWhenClosed, costBooksOf, type CostBooks } from './cost-holds';
import { formatDecimal, parseDecimal } from './decimal';
import { createModel, type Answer, type Model } from './model';
import { play, ringStory, settle, story, world, type AnyStep, type StoryOptions } from './story';

const TODAY = '2026-12-23';
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

/** Plays a story of conversions and costs, the way a posting card's test does. */
function retell(options: Omit<StoryOptions, 'today'>, look: (model: Model, step: AnyStep, answer: Answer) => void = () => {}) {
  const steps = story({ today: TODAY, trade: true, costs: true, conversions: true, length: 150, ...options });
  const moments: number[] = [];
  const places = world(TODAY, true, Boolean(options.making), true);
  let moment = Date.parse(TODAY);
  const model = createModel({ now: () => moment, costs: true });
  settle(model, places);
  const answers = steps.map((step) => {
    moments.push((moment = step.do === 'next day' ? Date.parse(step.day) : moment + 60_000));
    const answer = play(model, step, moments, places);
    look(model, step, answer);
    return answer;
  });
  return { steps, answers, model };
}
const sum = (amounts: string[]) => formatDecimal(amounts.reduce((all, one) => all + parseDecimal(one)!, 0n));

describe('random conversions', () => {
  it('are the same for the same seed', () => {
    const told = () => story({ seed: 7, today: TODAY, trade: true, costs: true, conversions: true });
    expect(told()).toEqual(told());
  });

  it('of a few pieces for a few cents go round in rings', () => {
    const places = world(TODAY, true, false, true);
    const met = { rings: 0, empty: 0, cents: 0, apart: 0 };
    for (let seed = 1; seed <= 400; seed++) {
      const model = createModel({ now: () => (moment += 1000), costs: true });
      let moment = Date.parse(TODAY);
      settle(model, places);
      for (const step of ringStory({ seed, today: TODAY })) expect(play(model, step, [], places).ok, `seed ${seed}`).toBe(true);
      const books = convertingBooksOf(model);
      expect([...brokenCosts(books), ...brokenConversions(books, undefined, met)], `seed ${seed}`).toEqual([]);
    }
    // `cents`: what is left when all rounds of rule 365 are over. None of these stories comes to that.
    expect(met.cents).toBe(0);
    expect(met.rings).toBeGreaterThan(1000);
    expect(met.empty).toBeGreaterThan(5);
  });

  const met = { rings: 0, empty: 0, cents: 0, apart: 0 };
  const answered = new Map<string, number>();
  it.each(SEEDS)('seed %i leaves what the design promises', (seed) => {
    let before: CostBooks | undefined;
    const { model } = retell({ seed, making: seed % 4 === 0 }, (now, step, answer) => {
      if (step.do.endsWith('conversion')) {
        const key = answer.ok ? `${step.do}${answer.expiryLost ? ', expiry lost' : ''}` : `${step.do} ${answer.rule}`;
        answered.set(key, (answered.get(key) ?? 0) + 1);
      }
      if (step.do !== 'close accounts') return;
      const books = costBooksOf(now);
      if (before) expect(changedWhenClosed(before, books), JSON.stringify(step)).toEqual([]);
      before = books;
    });
    const books = convertingBooksOf(model);
    expect(brokenCosts(books)).toEqual([]);
    expect(brokenConversions(books, undefined, met)).toEqual([]);
    if (before) expect(changedWhenClosed(before, books)).toEqual([]);
    const figures = model.costs.figures(null, '2026-12-31');
    expect(brokenMonth(figures)).toEqual([]);
    const rows = new Set(books.ledger.filter(({ reason }) => reason === 'converted').map(({ row }) => row));
    expect(sum(['0', ...books.values.filter(({ row, kind }) => rows.has(row) && kind !== 'added').map(({ amount }) => amount)])).toBe(figures.changes.conversions ?? '0');
  });

  it('come to everything that the rules tell apart', () => {
    expect(met.rings).toBeGreaterThan(50);
    for (const rule of ['11', '14', '15', '16', '361', '363', '366', '42', '6', '8', 'role']) expect(answered.get(`post conversion ${rule}`), rule).toBeGreaterThan(0);
    for (const rule of ['14', '18', '42', '6', 'role']) expect(answered.get(`reverse conversion ${rule}`), rule).toBeGreaterThan(0);
    for (const step of ['post conversion', 'post conversion, expiry lost', 'reverse conversion', 'copy conversion', 'add cost to conversion', 'add cost to conversion 368']) expect(answered.get(step), step).toBeGreaterThan(0);
  });
});
