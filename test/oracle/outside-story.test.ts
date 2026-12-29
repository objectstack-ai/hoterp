import { describe, expect, it } from 'vitest';
import { holds, model } from './bench';
import { brokenInMaking, makingBooksOf } from './making-holds';
import { ok, recipe, toMake } from './making-bench';
import type { Answer } from './model';
import { beginOutside, FRAME_LINES, FRAME_STEPS } from './outside-bench';
import { brokenOutside, outsideBooksOf, outsideStory, playOutside, OUTSIDE_ORDERS, OUTSIDE_PLANS, OUTSIDE_STOCK, type OutsideStep } from './outside-story';
import { brokenInQuality, qualityBooksOf } from './quality-holds';

const SEEDS = Array.from({ length: 40 }, (_, index) => index + 1);
const settle = (inspections = false) => {
  beginOutside();
  if (inspections) {
    const { plan, operation, made } = OUTSIDE_PLANS;
    ok(model.quality.savePlan(plan));
    ok(model.quality.setItemPlans(made, { made: plan.id }));
    recipe('FRAME 2', operation.product, FRAME_LINES, { operations: FRAME_STEPS.map((one) => (one.number === operation.number ? { ...one, plan: plan.id } : one)) });
  }
  holds(OUTSIDE_STOCK.map(([item, quantity]) => [item, quantity]));
  for (const { id, product, quantity } of OUTSIDE_ORDERS) toMake(id, quantity, product);
};
const retell = (seed: number, look: (step: OutsideStep, answer: Answer) => void, inspections = false) => {
  settle(inspections);
  for (const step of outsideStory({ seed, inspections })) {
    const answer = playOutside(model, step);
    if (answer) look(step, answer);
  }
};
const state = () => JSON.stringify([model.ledger(), makingBooksOf(model), outsideBooksOf(model), qualityBooksOf(model)]);

describe('random stories of work done outside', () => {
  it('are the same for the same seed', () => {
    expect(outsideStory({ seed: 7 })).toEqual(outsideStory({ seed: 7 }));
    expect(outsideStory({ seed: 7 })).not.toEqual(outsideStory({ seed: 8 }));
    expect(outsideStory({ seed: 7, inspections: false })).toEqual(outsideStory({ seed: 7 }));
    expect(outsideStory({ seed: 7, inspections: true })).toEqual(outsideStory({ seed: 7, inspections: true }));
  });

  it.each([false, true].flatMap((inspections) => SEEDS.map((seed) => [seed, inspections] as const)))('seed %i leaves what the design promises, with inspections: %s', (seed, inspections) => {
    settle(inspections);
    let before = state();
    retell(seed, (step, answer) => {
      const now = state();
      // Rules 5 and 276: a refused receipt leaves no trace, on the purchase order, the work order or the stock.
      if (!answer.ok) expect(now, JSON.stringify(step)).toBe(before);
      before = now;
      expect([...brokenOutside(outsideBooksOf(model)), ...brokenInMaking(makingBooksOf(model)), ...brokenInQuality(qualityBooksOf(model))], JSON.stringify(step)).toEqual([]);
    }, inspections);
    expect(model.balances().filter(({ onHand }) => onHand.startsWith('-'))).toEqual([]);
  });

  it('between them do everything and meet every reason to refuse', () => {
    const [done, met] = [new Set<string>(), new Set<string | number>()];
    for (const seed of SEEDS) {
      retell(seed, (step, answer) => {
        if (!answer.ok) return void met.add(answer.rule);
        done.add(step.do);
        for (const what of ['ordered', 'drafts', 'notReleased', 'waiting'] as const) if (answer[what as keyof typeof answer]) done.add(`${step.do}: ${what}`);
      });
    }
    expect([...done].sort()).toEqual([
      'cancel', 'change work order', 'close', 'confirm', 'delete purchase order', 'finish', 'finish: drafts', 'finish: ordered', 'finish: waiting', 'order outside work', 'order outside work: drafts',
      'order outside work: notReleased', 'post issue', 'receive', 'release', 'reopen purchase order', 'reopen work order', 'report', 'reverse issue', 'reverse receipt', 'reverse report', 'send', 'send: drafts',
      'write issue', 'write purchase order',
    ]);
    expect([...met].map(Number).sort((a, b) => a - b)).toEqual([8, 10, 18, 30, 32, 34, 35, 42, 106, 107, 108, 110, 114, 115, 271, 272, 274, 277]);
  });

  it('with half pieces leave what the design promises, and find a draft for a part of a piece', () => {
    let found = 0;
    for (const seed of SEEDS) {
      settle();
      for (const step of outsideStory({ seed, halves: true })) {
        const answer = playOutside(model, step);
        if (answer?.ok && 'partly' in answer && answer.partly!.some((id) => model.order(id).lines.some(({ quantity }) => Number(quantity) % 1 !== 0))) {
          found++;
          for (const id of answer.made ?? []) for (const { quantity } of model.order(id).lines) expect(Number(quantity) % 1, JSON.stringify(step)).toBe(0);
        }
        expect([...brokenOutside(outsideBooksOf(model)), ...brokenInMaking(makingBooksOf(model))], JSON.stringify(step)).toEqual([]);
      }
    }
    expect(found).toBeGreaterThan(SEEDS.length);
  });

  it('with inspections meet what follows for the purchase order', () => {
    const said = new Set<string>();
    for (const seed of SEEDS) {
      let before: Record<string, string> = {};
      retell(seed, (step, answer) => {
        const delivered = Object.fromEntries(model.orders().map((id) => [id, model.order(id).lines[0].delivered]));
        if (step.do === 'finish inspection' || step.do === 'decide' || step.do === 'take back') {
          const what = step.do === 'decide' ? step.decision : step.do;
          if (!answer.ok) said.add(`${what}, rule ${answer.rule}: ${answer.says.replace(/\d+/g, 'n')}`);
          const changed = Object.keys(delivered).filter((id) => before[id] !== delivered[id]);
          for (const id of changed) said.add(`${what} changes what is delivered, ${model.order(id).status}, ${model.order(id).lines[0].paysScrap ? 'paid' : 'not paid'}`);
          if (answer.ok && changed.length === 0) said.add(`${what} changes nothing delivered`);
        }
        if (step.do === 'reverse receipt' && answer.ok && model.quality.holds().some((id) => model.quality.hold(id).status === 'cancelled')) said.add('a hold goes with its receipt');
        before = delivered;
      }, true);
    }
    for (const what of [
      'finish inspection changes nothing delivered', 'Good after All changes nothing delivered', 'Use as Is changes nothing delivered', 'Inspect Again changes nothing delivered',
      'Scrap changes nothing delivered', 'Scrap changes what is delivered, confirmed, not paid', 'Scrap changes what is delivered, closed, not paid', 'Scrap, rule 213: order n is draft',
      'take back changes nothing delivered', 'take back changes what is delivered, confirmed, not paid', 'take back changes what is delivered, closed, not paid',
      'take back, rule 213: order n is draft', 'take back, rule 35: More COATING than order n allows, which is n at most', 'a hold goes with its receipt',
    ]) expect([...said].sort()).toContain(what);
    expect([...said].filter((what) => what.includes(', paid'))).toEqual([]);
  });
});
