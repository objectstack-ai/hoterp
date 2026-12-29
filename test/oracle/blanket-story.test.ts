import { describe, expect, it } from 'vitest';
import { blanketBooksOf, brokenBlankets, type BlanketBooks } from './blanket-holds';
import { booksOf, broken } from './holds';
import { createModel, type Answer, type Model } from './model';
import { play, settle, story, world, type AnyStep, type StoryOptions } from './story';

const TODAY = '2026-12-28';
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

/** Plays a story from the beginning, the way a posting card's test does. */
function retell(options: Omit<StoryOptions, 'today'>, look: (model: Model, step: AnyStep, answer: Answer) => void = () => {}) {
  const steps = story({ today: TODAY, trade: true, blankets: true, ...options });
  const places = world(TODAY, true, false, options.money !== undefined);
  const moments: number[] = [];
  let day = TODAY;
  let moment = Date.parse(day);
  const model = createModel({ now: () => moment, billing: options.money !== undefined });
  settle(model, places);
  for (const step of steps) {
    if (step.do === 'next day') day = step.day;
    moment = Date.parse(day) + (moments.length + 1) * 1000;
    moments.push(moment);
    look(model, step, play(model, step, moments, places));
  }
  return { model, steps };
}

describe('random blanket orders', () => {
  it.each(SEEDS)('hold together after every step, seed %i', (seed) => {
    retell({ seed, requests: seed % 2 === 0, ...(seed % 4 === 1 ? { money: true } : {}) }, (model, step, answer) => {
      expect(brokenBlankets(blanketBooksOf(model)), JSON.stringify([step, answer])).toEqual([]);
    });
  });

  it('keep what stage 2 holds together', () => {
    for (const seed of [101, 102, 103]) {
      const { model } = retell({ seed });
      expect(broken(booksOf(model))).toEqual([]);
    }
  });

  it('Confirm never takes more than is left, whatever else happens', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      let before = new Map<string, number>();
      retell({ seed }, (model, step, answer) => {
        const books = blanketBooksOf(model);
        const now = new Map(books.blankets.flatMap(({ id, lines }) => lines.map(({ line, taken }) => [`${id}/${line}`, Number(taken)] as const)));
        if (step.do === 'confirm' && answer.ok) {
          for (const { id, lines } of books.blankets) for (const { line, agreed } of lines) {
            const [was, is] = [before.get(`${id}/${line}`)!, now.get(`${id}/${line}`)!];
            expect(is <= was || is <= Number(agreed) + 1e-9, `seed ${seed}: ${id}/${line} ${was} to ${is} of ${agreed}`).toBe(true);
          }
        }
        before = now;
      });
    }
  });

  it('are the same for the same seed, and a story without them is as before', () => {
    const options = { seed: 7, today: TODAY, trade: true };
    expect(story({ ...options, blankets: true })).toEqual(story({ ...options, blankets: true }));
    expect(story(options)).toEqual(story({ ...options, blankets: false }));
  });

  it('holds only accepted steps without refusals', () => {
    for (const seed of [1, 2, 3, 4]) retell({ seed, kinds: { refusals: false } }, (_model, step, answer) => expect(answer.ok, JSON.stringify([step, answer])).toBe(true));
  });

  it('come to everything that the rules tell apart', () => {
    const seen = new Map<string, number>();
    const count = (what: string) => seen.set(what, (seen.get(what) ?? 0) + 1);
    for (const seed of SEEDS) {
      let before: BlanketBooks = { blankets: [], orderLines: [] };
      retell({ seed }, (model, step, answer) => {
        if (!answer.ok) count(`refused by ${answer.rule}`);
        if (!answer.ok && answer.blanket) count('not enough left');
        if (answer.ok && step.do === 'call off') for (const name of ['drafts', 'passedBlankets', 'passedBlanketLines'] as const) if (answer[name]) count(name);
        if (answer.ok && step.do === 'save order from blanket' && step.isImport && step.order.lines.some(({ line }) => line !== undefined)) count('an import that changes and brings');
        if (answer.ok && step.do === 'copy order' && model.order(step.as).lines.some(({ blanket }) => blanket)) count('copied');
        const now = blanketBooksOf(model);
        for (const { id, lines } of now.blankets) for (const { line, agreed, taken } of lines) if (Number(taken) > Number(agreed)) count(`${id}/${line} is over`);
        for (const one of now.orderLines) {
          const old = before.orderLines.find(({ order, line }) => order === one.order && line === one.line);
          if (one.status === 'closed' && old?.status === 'closed' && old.takes !== one.takes) count('closed, and changed since');
          if (one.status === 'confirmed' && old?.status === 'confirmed' && old.takes !== one.takes) count('raised by a reversal');
          if (one.status === 'closed' && !one.confirmedFor) count('closed without the link');
        }
        before = now;
      });
    }
    for (const what of ['refused by 321', 'refused by 322', 'refused by 324', 'refused by 325', 'refused by 326', 'refused by 328', 'not enough left', 'drafts', 'passedBlankets', 'passedBlanketLines', 'copied', 'an import that changes and brings', 'closed, and changed since', 'raised by a reversal', 'closed without the link']) {
      expect(seen.get(what) ?? 0, `${what}: ${JSON.stringify([...seen].filter(([name]) => !name.includes('/')))}`).toBeGreaterThan(0);
    }
  });
});

describe('the checks notice', () => {
  const { model } = retell({ seed: 3 });
  const books = () => structuredClone(blanketBooksOf(model));
  const taking = (from: BlanketBooks) => from.orderLines.find(({ takes, status }) => takes !== '0' && status === 'confirmed')!;
  it('a wrong sum, what is left, a cancelled order, another item and a link that nobody confirmed', () => {
    expect(brokenBlankets(books())).toEqual([]);
    const spoilt = (edit: (books: BlanketBooks) => void) => {
      const wrong = books();
      edit(wrong);
      return expect(brokenBlankets(wrong).length);
    };
    spoilt((wrong) => (taking(wrong).takes = '0.001')).toBeGreaterThan(0);
    spoilt((wrong) => (wrong.blankets[0].lines[0].left = '777')).toBeGreaterThan(0);
    spoilt((wrong) => (taking(wrong).status = 'cancelled')).toBeGreaterThan(0);
    spoilt((wrong) => (taking(wrong).item = 'OTHER')).toBeGreaterThan(0);
    spoilt((wrong) => (taking(wrong).confirmedFor = false)).toBeGreaterThan(0);
    spoilt((wrong) => Object.assign(taking(wrong), { status: 'closed', delivered: '0' })).toBeGreaterThan(0);
  });
});
