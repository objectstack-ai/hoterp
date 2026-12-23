import { describe, expect, it } from 'vitest';
import { createModel, type Answer, type Model } from './model';
import { KINDS, play, settle, story, world, type Kind, type Step, type StoryOptions } from './story';

const TODAY = '2026-12-23';
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const all = (on: boolean) => Object.fromEntries(KINDS.map((kind) => [kind, on])) as Record<Kind, boolean>;

/** Plays a story from the beginning, the way a posting card's test does. */
function retell(options: Omit<StoryOptions, 'today'>, look: (model: Model, step: Step, answer: Answer) => void = () => {}) {
  const steps = story({ today: TODAY, ...options });
  const moments: number[] = [];
  const places = world(TODAY);
  let moment = Date.parse(TODAY);
  const model = createModel({ now: () => moment });
  settle(model, places);
  const answers = steps.map((step) => {
    moments.push((moment += 60_000));
    const answer = play(model, step, moments, places);
    look(model, step, answer);
    return answer;
  });
  return { steps, answers, model };
}
const state = (model: Model) => JSON.stringify([model.ledger(), model.balances()]);

describe('random stories', () => {
  it('are the same for the same seed', () => {
    expect(story({ seed: 7, today: TODAY })).toEqual(story({ seed: 7, today: TODAY }));
    expect(story({ seed: 7, today: TODAY })).not.toEqual(story({ seed: 8, today: TODAY }));
  });

  it.each(SEEDS)('seed %i leaves the ledger as the rules promise', (seed) => {
    let before = '[[],[]]';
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

  it('between them meet every reason to refuse', () => {
    const met = new Set<number | string>();
    const accepted = new Set<string>();
    for (const seed of SEEDS) {
      const { steps, answers } = retell({ seed });
      answers.forEach((answer, i) => (answer.ok ? accepted.add(steps[i].do) : met.add(answer.rule)));
    }
    // Rule 4 is not among them: a story never tries to change the base unit of an item.
    expect([...met].sort()).toEqual([1, 2, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 21, 22, 23, 'role'].sort());
    expect(accepted.size).toBe(12);
  });

  it('hold nothing that is refused when refusals are off', () => {
    for (const seed of SEEDS) {
      const { steps, answers } = retell({ seed, kinds: { refusals: false } });
      expect(steps.length).toBeGreaterThanOrEqual(200);
      expect(answers.filter((answer) => !answer.ok)).toEqual([]);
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
