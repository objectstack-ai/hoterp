import { describe, expect, it } from 'vitest';
import { createModel, type Answer, type Model } from './model';
import { brokenInQuality, qualityBooksOf } from './quality-holds';
import { brokenFillIn, brokenShelves, shelfBooksOf } from './shelves-holds';
import { shelfStory, type StepOnShelves } from './shelves-story';
import { play, settle, world } from './story';

const TODAY = '2026-12-23';
const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);
const places = world(TODAY, false, true, false, true);

function retell(seed: number, look: (model: Model, step: StepOnShelves, answer: Answer, moment: number) => void, beforehand: (model: Model, step: StepOnShelves) => void = () => {}) {
  const moments: number[] = [];
  let moment = Date.parse(TODAY);
  const model = createModel({ now: () => moment });
  settle(model, places);
  for (const step of shelfStory({ seed, today: TODAY })) {
    moments.push((moment = step.do === 'next day' ? Date.parse(step.day) : moment + 60_000));
    beforehand(model, step);
    look(model, step, play(model, step, moments, places), moment);
  }
  return model;
}
const state = (model: Model) => JSON.stringify([
  model.ledger(), model.countings(), model.movements().map((id) => model.movement(id)), model.making.orders().map(model.making.order), model.making.reports().map(model.making.reportOf),
  model.quality.inspections().map(model.quality.inspection), model.quality.holds().map(model.quality.hold), places.warehouses.map((one) => model.shelves.all(one)), model.shelves.usual(),
]);

const lineOf = (count: string, item: string, batch: string | null = null, shelf: string | null = null) => JSON.stringify([count, item, batch, shelf]);
/** Rule 388: on another shelf only a paper that came late and a reversal ask for a new count, and another count does not. */
const askedWithoutCause = (model: Model, id: string, again: { item: string; batch: string | null; shelf?: string }[], countedAt: (line: string) => number) => {
  const { warehouse } = model.count(id);
  return again.filter(({ item, batch, shelf = null }) => {
    const isIts = (one: { item: string; warehouse: string; batch: string | null }) => one.item === item && one.warehouse === warehouse && one.batch === batch;
    const since = (moment: number) => moment > countedAt(lineOf(id, item, batch, shelf));
    return !model.countings().some((one) => isIts(one) && (one.shelf ?? null) === shelf && since(one.countedAt))
      && !model.ledger().some((row) => isIts(row) && since(row.postedAt) && ((row.shelf ?? null) === shelf || row.reverses !== null || (row.reason !== 'count' && new Date(row.postedAt).toISOString().slice(0, 10) > row.date)));
  });
};

describe('random stories of a warehouse with shelves', () => {
  it('are the same for the same seed', () => {
    expect(shelfStory({ seed: 7, today: TODAY })).toEqual(shelfStory({ seed: 7, today: TODAY }));
  });

  const met = new Map<string, number>();
  it.each(SEEDS)('seed %i leaves what the design promises', (seed) => {
    let before = '';
    let draft: { lines: ReturnType<Model['movement']>['lines']; usable: ReturnType<Model['inStock']> } | undefined;
    /** When a paper was written, and else when a line got its first quantity. */
    const papers = new Map<string, number>();
    const countedAt = new Map<string, number>();
    retell(seed, (model, step, answer, moment) => {
      if (step.do === 'start count' && step.countedAt) papers.set(step.count, Date.parse(step.countedAt));
      if (step.do === 'enter' && answer.ok) {
        const line = lineOf(step.count, step.item, step.batch, step.shelf);
        if (step.quantity === null) countedAt.delete(line);
        else if (!countedAt.has(line)) countedAt.set(line, moment);
      }
      const key = answer.ok ? step.do : `${step.do} ${answer.rule}`;
      met.set(key, (met.get(key) ?? 0) + 1);
      if (answer.ok && 'again' in answer && step.do !== 'post count') met.set(`${step.do}, to be counted again`, (met.get(`${step.do}, to be counted again`) ?? 0) + 1);
      const now = state(model);
      if (!answer.ok && before) expect(now, JSON.stringify(step)).toBe(before);
      before = now;
      expect([...brokenShelves(shelfBooksOf(model, places.warehouses)), ...brokenInQuality(qualityBooksOf(model))], JSON.stringify(step)).toEqual([]);
      if (step.do === 'post count' && !answer.ok && answer.rule === 22) expect(askedWithoutCause(model, step.count, answer.again ?? [], (line) => papers.get(step.count) ?? countedAt.get(line)!), JSON.stringify(step)).toEqual([]);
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
