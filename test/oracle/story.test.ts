import { describe, expect, it } from 'vitest';
import { createModel, REASONS, type Answer, type Model } from './model';
import { KINDS, play, settle, story, world, type Kind, type Step, type StoryOptions } from './story';

const TODAY = '2026-12-23';
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const all = (on: boolean) => Object.fromEntries(KINDS.map((kind) => [kind, on])) as Record<Kind, boolean>;

/** Plays a story from the beginning, the way a posting card's test does. */
function retell(options: Omit<StoryOptions, 'today' | 'blankets' | 'conversions' | 'corrections' | 'requests' | 'trade' | 'money' | 'costs' | 'making' | 'quality'>, look: (model: Model, step: Step, answer: Answer, moments: number[]) => void = () => {}) {
  const steps = story({ today: TODAY, ...options });
  const moments: number[] = [];
  const places = world(TODAY);
  let moment = Date.parse(TODAY);
  const model = createModel({ now: () => moment });
  settle(model, places);
  const answers = steps.map((step) => {
    moments.push((moment = step.do === 'next day' ? Date.parse(step.day) : moment + 60_000));
    const answer = play(model, step, moments, places);
    look(model, step, answer, moments);
    return answer;
  });
  return { steps, answers, model };
}
const state = (model: Model) => JSON.stringify([model.ledger(), model.balances(), model.countings()]);

describe('random stories', () => {
  it('are the same for the same seed', () => {
    expect(story({ seed: 7, today: TODAY })).toEqual(story({ seed: 7, today: TODAY }));
    expect(story({ seed: 7, today: TODAY })).not.toEqual(story({ seed: 8, today: TODAY }));
  });

  it.each(SEEDS)('seed %i leaves the ledger as the rules promise', (seed) => {
    let before = '[[],[],[]]';
    let rows: ReturnType<Model['ledger']> = [];
    const { model } = retell({ seed }, (model, _step, answer) => {
      // Rule 5: a refused document leaves no trace. Posted rows stay as they are.
      if (!answer.ok) expect(state(model)).toBe(before);
      expect(model.ledger().slice(0, rows.length)).toEqual(rows);
      rows = model.ledger();
      before = state(model);
    });

    // Rules 6 and 14: no day ends below zero, for any item, warehouse and batch.
    for (const day of new Set(rows.map((row) => row.date))) {
      expect(model.balances(day).filter((balance) => balance.onHand.startsWith('-'))).toEqual([]);
    }
    // Rule 18: each row is reversed at most once, by its exact opposite.
    const reversals = rows.filter((row) => row.reverses !== null);
    expect(new Set(reversals.map((row) => row.reverses)).size).toBe(reversals.length);
    for (const { reverses, item, warehouse, batch, line, quantity } of reversals) {
      expect(rows[reverses! - 1]).toMatchObject({ item, warehouse, batch, line });
      expect(Number(rows[reverses! - 1].quantity)).toBe(-Number(quantity));
    }
  });

  it('between them do everything and meet every reason to refuse', () => {
    const met = new Set<number | string>();
    const accepted = new Set<string>();
    const reasons = { receipt: new Set<string>(), issue: new Set<string>() };
    const refusedCounts = new Set<string>();
    const postings = { all: 0, accepted: 0 };
    let withLaterGap = 0;
    for (const seed of SEEDS) {
      let laterGap = false;
      const papers = new Set<string>();
      let today = TODAY;
      let marked = 0;
      const started = new Map<string, { warehouse: string; countedAt?: number }>();
      retell({ seed }, (model, step, answer, moments) => {
        if (step.do === 'next day') today = step.day;
        if (step.do === 'start count') {
          started.set(step.count, { warehouse: step.warehouse, countedAt: step.countedAfter === undefined ? undefined : moments[step.countedAfter] });
        }
        if (step.do === 'start count' && (step.countedAt || step.countedAfter !== undefined)) papers.add(step.count);
        if (step.do === 'post' || step.do === 'reverse' || step.do === 'post count') {
          postings.all++;
          if (answer.ok) postings.accepted++;
        }
        if (!answer.ok) {
          met.add(answer.rule);
          if (step.do === 'post count' && answer.rule === 13) refusedCounts.add('of a closed day');
          if (step.do === 'post count' && answer.rule === 22) {
            // No row came since: only the counting itself says that there is a later one.
            const { warehouse, countedAt } = started.get(step.count)!;
            const rows = model.ledger().filter((row) => row.warehouse === warehouse && row.postedAt > (countedAt ?? Infinity));
            if (countedAt !== undefined && answer.again!.every(({ item, batch }) => !rows.some((row) => row.item === item && row.batch === batch))) {
              refusedCounts.add('older than a posted one, and nothing else');
            }
          }
          // Rule 14 on a later day than the document's own: checking that day alone would let it pass.
          if (step.do === 'post' && answer.day !== undefined && answer.day > model.movement(step.movement).date) laterGap = true;
          return;
        }
        accepted.add(step.do);
        if (step.do === 'start count' && step.group) accepted.add('count of a group');
        if (step.do === 'post') {
          const { type, reason, lines } = model.movement(step.movement);
          if (type !== 'transfer') reasons[type].add(reason!);
          if (lines.some((line) => line.batch !== undefined)) accepted.add('batches');
        }
        if (step.do === 'post count') {
          const days = new Set(model.ledger().filter((row) => row.document === step.count).map((row) => row.date));
          if ([...days].some((day) => day < today)) accepted.add(papers.has(step.count) ? 'paper of an earlier day' : 'count of an earlier day');
          if (days.size > 1) accepted.add('count over two days');
        }
        if (answer.again) accepted.add(`${step.do}, to be counted again`);
        const marks = model.countings().filter(({ againSince }) => againSince !== null).length;
        if (marks < marked) accepted.add('counted again');
        marked = marks;
      });
      if (laterGap) withLaterGap++;
    }
    // Rule 4 is not among them: a story never tries to change the base unit of an item.
    expect([...met].sort()).toEqual([1, 2, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 21, 22, 23, 'document', 'role'].sort());
    for (const type of ['receipt', 'issue'] as const) expect([...reasons[type]].sort()).toEqual([...REASONS[type]].sort());
    expect([...refusedCounts].sort()).toEqual(['of a closed day', 'older than a posted one, and nothing else']);
    // A warehouse that holds stock is the only one a story tries to close, so that step is always refused.
    expect([...accepted].sort()).toEqual([
      'batches', 'change unit', 'close', 'count of a group', 'count of an earlier day', 'count over two days', 'counted again', 'enter',
      'fill batches', 'load stock', 'next day', 'paper of an earlier day', 'post', 'post count', 'post, to be counted again', 'reverse',
      'reverse, to be counted again', 'save', 'start count', 'switch item', 'work out', 'work out, to be counted again',
    ]);
    expect(withLaterGap).toBeGreaterThan(SEEDS.length * 0.8);
    expect(postings.accepted / postings.all).toBeGreaterThan(2 / 3);
  });

  it('fill in batches beside lines that name one', () => {
    const mixed = SEEDS.flatMap((seed) => story({ seed, today: TODAY })).filter((step, i, steps) => {
      const next = steps[i + 1];
      if (step.do !== 'save' || next?.do !== 'fill batches') return false;
      const named = step.movement.lines.filter((line) => line.batch !== undefined).length;
      return named > 0 && named < step.movement.lines.length;
    });
    expect(mixed.length).toBeGreaterThan(SEEDS.length / 2);
  });

  it('hold nothing that is refused when refusals are off', () => {
    for (const seed of SEEDS) {
      const { steps, answers } = retell({ seed, kinds: { refusals: false } });
      expect(steps.length).toBeGreaterThanOrEqual(200);
      expect(answers.filter((answer) => !answer.ok)).toEqual([]);
    }
  });

  it('stay on one day when the next one is switched off', () => {
    for (const seed of SEEDS) {
      const { steps } = retell({ seed, kinds: { 'next day': false } });
      expect(steps.filter((step) => step.do === 'next day')).toEqual([]);
    }
  });

  it('hold only the kinds that are switched on', () => {
    for (const seed of SEEDS) {
      const { steps } = retell({ seed, kinds: { ...all(false), receipt: true, issue: true } });
      expect(steps.length).toBeGreaterThanOrEqual(200);
      expect(new Set(steps.map((step) => step.do))).toEqual(new Set(['save', 'post']));
      for (const step of steps) {
        if (step.do !== 'save') continue;
        expect(['receipt', 'issue']).toContain(step.movement.type);
        expect(step.movement.date).toBe(TODAY);
        expect(step.movement.lines.filter((line) => line.batch !== undefined || ['RESN', 'SEAL'].includes(line.item))).toEqual([]);
      }
    }
  });
});
