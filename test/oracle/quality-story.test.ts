import { describe, expect, it } from 'vitest';
import { booksOf, broken, takenFromReserved, type Books } from './holds';
import { brokenInMaking, makingBooksOf } from './making-holds';
import { createModel, type Answer, type Model } from './model';
import { brokenInQuality, qualityBooksOf } from './quality-holds';
import { QUALITY_KINDS, QUALITY_STEPS } from './quality-story';
import { KINDS, play, settle, story, world, type AnyStep, type Kind, type StoryOptions } from './story';

const TODAY = '2026-12-23';
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
/** Without orders, with one of the two, and with both. */
const STAGES = [{}, { trade: true }, { making: true }, { trade: true, making: true }];
const stagesOf = (seed: number) => ({ seed, length: 260, ...STAGES[seed % STAGES.length] });

/** Plays a story with inspections from the beginning, the way a posting card's test does. */
function retell(options: Omit<StoryOptions, 'today'>, look: (model: Model, step: AnyStep, answer: Answer) => void = () => {}) {
  const steps = story({ today: TODAY, quality: true, ...options });
  const moments: number[] = [];
  const places = world(TODAY, Boolean(options.trade), Boolean(options.making), Boolean(options.money), options.quality !== false);
  let moment = Date.parse(TODAY);
  const model = createModel({ now: () => moment, billing: Boolean(options.money) });
  settle(model, places);
  const answers = steps.map((step) => {
    moments.push((moment = step.do === 'next day' ? Date.parse(step.day) : moment + 60_000));
    const answer = play(model, step, moments, places);
    look(model, step, answer);
    return answer;
  });
  return { steps, answers, model };
}
const state = (model: Model) => {
  const { making, quality } = model;
  return JSON.stringify([
    model.ledger(), model.countings(), model.movements().map((id) => model.movement(id)), model.documents().map(model.document), model.orders().map((id) => model.order(id)),
    making.orders().map(making.order), making.issues().map(making.issue), making.reports().map(making.reportOf),
    quality.plans().map(quality.plan), quality.inspections().map(quality.inspection), quality.holds().map(quality.hold), quality.blocked(), quality.notices(),
  ]);
};

describe('random stories with inspections', () => {
  it('are the same for the same seed, and leave the stories without inspections as they were', () => {
    expect(story({ seed: 7, today: TODAY, making: true, quality: true })).toEqual(story({ seed: 7, today: TODAY, making: true, quality: true }));
    expect(story({ seed: 7, today: TODAY, making: true, quality: false })).toEqual(story({ seed: 7, today: TODAY, making: true }));
  });

  it.each(SEEDS)('seed %i leaves what the design promises', (seed) => {
    let before = '';
    let books: Books = { orders: [], documents: [], items: [], free: [] };
    retell(stagesOf(seed), (model, step, answer) => {
      const now = state(model);
      // Rule 5: a refused document leaves no trace.
      if (!answer.ok && before) expect(now, JSON.stringify(step)).toBe(before);
      before = now;
      const after = booksOf(model);
      expect([...brokenInQuality(qualityBooksOf(model)), ...broken(after), ...brokenInMaking(makingBooksOf(model))], JSON.stringify(step)).toEqual([]);
      // Rule 42, which lets goods be put aside, looked at and blocked.
      const mayTake = ['post count', 'next day', 'correct batch', 'hold goods', 'inspect goods', 'block batch'].includes(step.do) ||
        (step.do === 'post' && model.movement(step.movement).reason === 'scrap');
      if (!mayTake) expect(takenFromReserved(books, after), JSON.stringify(step)).toEqual([]);
      books = after;
    });
  });

  it('can be told together with bills', () => {
    const answers = new Set<string>();
    for (const seed of SEEDS.slice(0, 20)) {
      retell({ seed, trade: true, money: true, length: 300 }, (model, step, answer) => {
        expect(brokenInQuality(qualityBooksOf(model)), JSON.stringify(step)).toEqual([]);
        if (answer.ok && answer.notSettled) answers.add(step.do);
      });
    }
    expect([...answers]).toContain('bill');
  });

  it('between them do everything and meet every reason to refuse', () => {
    const met = new Set<number | string>();
    const accepted = new Set<string>();
    // More of them than above: some of it is rare.
    for (const seed of Array.from({ length: 60 }, (_, i) => i + 1)) {
      retell(stagesOf(seed), (model, step, answer) => {
        const { quality, making } = model;
        if (!answer.ok) {
          met.add(answer.rule);
          if (answer.broughtBack) met.add(`nothing is left to return: ${step.do}`);
          if (answer.rule === 204 && step.do === 'post document' && model.document(step.document).kind === 'return') met.add('good goods in the place of others');
          if (answer.rule === 211 && step.do === 'finish') met.add('finish while pieces wait');
          return;
        }
        accepted.add(step.do);
        if (step.do === 'decide') {
          const { isGoods, inspection } = quality.hold(step.hold);
          accepted.add(`${step.decision} of ${isGoods ? 'goods' : 'pieces'}`);
          if (step.decision === 'Return to Supplier') accepted.add(`back to the supplier, ${step.how.replacement ? 'replaced' : 'not replaced'}`);
          if (inspection !== null && quality.inspection(inspection).hold !== null) accepted.add('a decision after a second inspection');
        }
        if (step.do === 'post document') {
          const { kind, side, lines } = model.document(step.document);
          const held = lines.filter(({ hold }) => hold !== undefined).length;
          if (kind === 'return' && side === 'purchase') accepted.add(held === 0 ? 'a return of good goods' : held === lines.length ? 'a return from a hold' : 'a return of both');
        }
        if ((step.do === 'deliver' || step.do === 'issue materials') && answer.keptBy) accepted.add(`${step.do}, kept back`);
        if (answer.reservedBeyond) accepted.add('less is there than is reserved');
        for (const { kind, isGoods, status, hold, sourceReversed } of quality.inspections().map(quality.inspection)) {
          accepted.add(kind);
          if (sourceReversed) accepted.add(`${status}, and its ${isGoods ? 'goods' : 'report'} taken back`);
          if (hold !== null && status === 'done') accepted.add('inspected again');
        }
        for (const { decisions, isGoods } of quality.holds().map(quality.hold)) {
          for (const { decision, takenBack } of decisions) if (takenBack) accepted.add(`${decision} of ${isGoods ? 'goods' : 'pieces'} taken back`);
        }
        for (const id of making.orders()) {
          if (making.order(id).operations.some(({ toInspect = '0', leftToDo, number }, index, all) => toInspect !== '0' && leftToDo !== '0' && number === all.at(-1)!.number)) accepted.add('pieces wait at the last operation');
        }
      });
    }
    for (const rule of [
      201, 204, 205, 206, 207, 208, 209, 211, 212, 213, 214, 215, 216, 217, 'role', 'finish while pieces wait', 'good goods in the place of others',
      'nothing is left to return: decide', 'nothing is left to return: post document',
    ]) expect([...met]).toContain(rule);
    const all = [
      ...QUALITY_STEPS, 'Good after All of goods', 'Use as Is of goods', 'Inspect Again of goods', 'Scrap of goods', 'Return to Supplier of goods', 'Rework of goods',
      'Good after All of pieces', 'Use as Is of pieces', 'Inspect Again of pieces', 'Scrap of pieces', 'a decision after a second inspection', 'deliver, kept back',
      'issue materials, kept back', 'less is there than is reserved', 'received', 'returned by a customer', 'made', 'in stock', 'inspected again', 'cancelled, and its goods taken back',
      'done, and its goods taken back', 'cancelled, and its report taken back', 'done, and its report taken back', 'Scrap of goods taken back', 'Scrap of pieces taken back',
      'Return to Supplier of goods taken back', 'Rework of goods taken back', 'pieces wait at the last operation',
      'a return of good goods', 'a return from a hold', 'a return of both', 'back to the supplier, replaced', 'back to the supplier, not replaced',
    ];
    expect(all.filter((name) => !accepted.has(name))).toEqual([]);
  });

  it('hold nothing that is refused when refusals are off', () => {
    for (const seed of SEEDS) {
      const { steps, answers } = retell({ ...stagesOf(seed), kinds: { refusals: false } });
      expect(steps.length).toBeGreaterThanOrEqual(260);
      expect(answers.filter((answer) => !answer.ok)).toEqual([]);
    }
  });

  it('tell of returns by rule 213 only when they are asked to', () => {
    const said = new Set<string>();
    for (const seed of SEEDS.slice(0, 20)) {
      for (const asked of [false, true]) {
        const { steps, answers } = retell({ seed, trade: true, making: true, length: 260, quality: { plans: false, 'back from a hold': asked } });
        for (const step of steps) if (step.do === 'propose return') said.add(`${asked}: ${step.do}`);
        for (const answer of answers) if (!answer.ok && (answer.broughtBack || answer.fromItsHold)) said.add(`${asked}: ${answer.rule}`);
      }
    }
    expect([...said].sort()).toEqual(['true: 204', 'true: 213', 'true: propose return']);
  });

  it('hold only the kinds that are switched on', () => {
    const off = Object.fromEntries(KINDS.map((kind) => [kind, false])) as Record<Kind, boolean>;
    const none = Object.fromEntries(QUALITY_KINDS.map((kind) => [kind, false]));
    const doneBy = (quality: StoryOptions['quality'], kinds = {}) =>
      new Set(SEEDS.slice(0, 10).flatMap((seed) => retell({ seed, kinds: { ...off, receipt: true, ...kinds }, quality }).steps.map((step) => step.do)));
    const onlyInspections = doneBy(none);
    for (const step of ['finish inspection', 'accept', 'split inspection'] as const) expect(onlyInspections).toContain(step);
    for (const step of ['save inspection plan', 'set item plans', 'hold goods', 'inspect goods', 'decide', 'take back', 'block batch'] as const) expect(onlyInspections).not.toContain(step);
    expect(doneBy({ ...none, holds: true })).toContain('hold goods');
    expect(doneBy({ ...none, rejections: true, decisions: true })).toContain('decide');
    expect(doneBy({ ...none, 'blocked batches': true }, { batches: true })).toContain('block batch');
    for (const seed of SEEDS.slice(0, 10)) expect(retell({ seed, quality: none }).model.quality.holds()).toEqual([]);
  });
});
