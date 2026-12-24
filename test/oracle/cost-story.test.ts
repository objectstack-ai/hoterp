import { describe, expect, it } from 'vitest';
import { brokenCosts, brokenMonth, changedWhenClosed, costBooksOf, outOfBalance, summed, type CostBooks } from './cost-holds';
import { COST_KINDS, type CostStep } from './cost-story';
import { createModel, type Answer, type Model } from './model';
import { KINDS, play, settle, story, world, type StoryOptions } from './story';

const TODAY = '2026-12-23';
const SEEDS = Array.from({ length: 24 }, (_, i) => i + 1);
type AnyStep = ReturnType<typeof story>[number] | CostStep;

function retell(options: Omit<StoryOptions, 'today'>, look: (model: Model, step: AnyStep, answer: Answer, at: number) => void = () => {}) {
  const steps = story({ today: TODAY, trade: true, costs: true, ...options });
  const moments: number[] = [];
  const places = world(TODAY, true, true);
  let moment = Date.parse(TODAY);
  const model = createModel({ now: () => moment, costs: true });
  settle(model, places);
  const answers = steps.map((step, at) => {
    moments.push((moment = step.do === 'next day' ? Date.parse(step.day) : moment + 60_000));
    const answer = play(model, step, moments, places);
    look(model, step, answer, at);
    return answer;
  });
  return { steps, answers, model };
}
describe('x', () => {
  it.each(SEEDS)('seed %i', (seed) => {
    let books: CostBooks | undefined;
    retell({ seed }, (model, step, answer, at) => {
      if (at % 10 !== 0 && step.do !== 'close accounts') return;
      const now = costBooksOf(model);
      expect(brokenCosts(now)).toEqual([]);
      if (books) expect(changedWhenClosed(books, now), JSON.stringify(step)).toEqual([]);
      books = now;
    });
  });
});
