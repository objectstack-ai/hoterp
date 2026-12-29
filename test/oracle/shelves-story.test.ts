import { describe, expect, it } from 'vitest';
import { createModel, type Answer, type Model } from './model';
import { brokenInQuality, qualityBooksOf } from './quality-holds';
import { brokenFillIn, brokenShelves, shelfBooksOf } from './shelves-holds';
import { shelfStory, type StepOnShelves } from './shelves-story';
import { play, settle, world } from './story';

const TODAY = '2026-12-23';
const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);
const places = world(TODAY, false, true, false, true);

function retell(seed: number, look: (model: Model, step: StepOnShelves, answer: Answer) => void, beforehand: (model: Model, step: StepOnShelves) => void = () => {}) {
  const moments: number[] = [];
  let moment = Date.parse(TODAY);
  const model = createModel({ now: () => moment });
  settle(model, places);
  for (const step of shelfStory({ seed, today: TODAY })) {
    moments.push((moment = step.do === 'next day' ? Date.parse(step.day) : moment + 60_000));
    beforehand(model, step);
    look(model, step, play(model, step, moments, places));
  }
  return model;
}
const state = (model: Model) => JSON.stringify([
  model.ledger(), model.countings(), model.movements().map((id) => model.movement(id)), model.making.orders().map(model.making.order), model.making.reports().map(model.making.reportOf),
  model.quality.inspections().map(model.quality.inspection), model.quality.holds().map(model.quality.hold), places.warehouses.map((one) => model.shelves.all(one)), model.shelves.usual(),
]);

describe('random stories of a warehouse with shelves', () => {
  it('are the same for the same seed', () => {
    expect(shelfStory({ seed: 7, today: TODAY })).toEqual(shelfStory({ seed: 7, today: TODAY }));
  });

  const met = new Map<string, number>();
  it.each(SEEDS)('seed %i leaves what the design promises', (seed) => {
    let before = '';
    let draft: { lines: ReturnType<Model['movement']>['lines']; usable: ReturnType<Model['inStock']> } | undefined;
    retell(seed, (model, step, answer) => {
      const key = answer.ok ? step.do : `${step.do} ${answer.rule}`;
      met.set(key, (met.get(key) ?? 0) + 1);
      if (answer.ok && 'again' in answer && step.do !== 'post count') met.set(`${step.do}, to be counted again`, (met.get(`${step.do}, to be counted again`) ?? 0) + 1);
      const now = state(model);
      if (!answer.ok && before) expect(now, JSON.stringify(step)).toBe(before);
      before = now;
      expect([...brokenShelves(shelfBooksOf(model, places.warehouses)), ...brokenInQuality(qualityBooksOf(model))], JSON.stringify(step)).toEqual([]);
      if (step.do === 'fill batches' && answer.ok) {
        const isTracked = (item: string) => model.item(item).batches === true;
        expect(brokenFillIn(draft!.lines, model.movement(step.movement).lines, draft!.usable, isTracked), JSON.stringify(step)).toEqual([]);
      }
    }, (model, step) => {
      if (step.do !== 'fill batches') return;
      const { lines, from } = model.movement(step.movement);
      draft = { lines, usable: model.inStock().filter(({ warehouse }) => warehouse === from) };
    });
  });

  it('come to everything that the rules tell apart', () => {
    const all = [
      'decide', 'delete shelf', 'delete shelf 381', 'enter 381', 'fill batches', 'hold goods 212', 'move', 'move 381', 'move 389', 'post 14', 'post 204', 'post 6', 'post 9', 'post conversion', 'post count',
      'post count 217', 'post count 22', 'post, to be counted again', 'put away', 'report work', 'report work 116', 'reverse', 'reverse 204', 'reverse 389', 'reverse 6', 'reverse conversion', 'reverse made',
      'reverse, to be counted again', 'save 381', 'save shelf 381',
    ];
    expect(all.filter((key) => (met.get(key) ?? 0) < 5)).toEqual([]);
  });
});
