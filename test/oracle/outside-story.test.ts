import { describe, expect, it } from 'vitest';
import { holds, model } from './bench';
import { brokenInMaking, makingBooksOf } from './making-holds';
import { toMake } from './making-bench';
import type { Answer } from './model';
import { beginOutside } from './outside-bench';
import { brokenOutside, outsideBooksOf, outsideStory, playOutside, OUTSIDE_ORDERS, OUTSIDE_STOCK, type OutsideStep } from './outside-story';

const SEEDS = Array.from({ length: 40 }, (_, index) => index + 1);
const settle = () => {
  beginOutside();
  holds(OUTSIDE_STOCK.map(([item, quantity]) => [item, quantity]));
  for (const { id, product, quantity } of OUTSIDE_ORDERS) toMake(id, quantity, product);
};
const retell = (seed: number, look: (step: OutsideStep, answer: Answer) => void) => {
  settle();
  for (const step of outsideStory({ seed })) {
    const answer = playOutside(model, step);
    if (answer) look(step, answer);
  }
};
const state = () => JSON.stringify([model.ledger(), makingBooksOf(model), outsideBooksOf(model)]);

describe('random stories of work done outside', () => {
  it('are the same for the same seed', () => {
    expect(outsideStory({ seed: 7 })).toEqual(outsideStory({ seed: 7 }));
    expect(outsideStory({ seed: 7 })).not.toEqual(outsideStory({ seed: 8 }));
  });

  it.each(SEEDS)('seed %i leaves what the design promises', (seed) => {
    settle();
    let before = state();
    retell(seed, (step, answer) => {
      const now = state();
      // Rules 5 and 276: a refused receipt leaves no trace, on the purchase order, the work order or the stock.
      if (!answer.ok) expect(now, JSON.stringify(step)).toBe(before);
      before = now;
      expect([...brokenOutside(outsideBooksOf(model)), ...brokenInMaking(makingBooksOf(model))], JSON.stringify(step)).toEqual([]);
    });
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
    expect([...met].map(Number).sort((a, b) => a - b)).toEqual([8, 10, 18, 30, 32, 34, 35, 106, 107, 108, 110, 114, 115, 271, 272, 274, 277]);
  });
});
