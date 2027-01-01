import { describe, expect, it } from 'vitest';
import { booksOf, broken, takenFromReserved, type Books } from './holds';
import { createModel, type Answer, type Model } from './model';
import { KINDS, play, settle, story, world, type Kind, type Step, type StoryOptions } from './story';
import { TRADE_KINDS, type TradeStep } from './trade-story';

const TODAY = '2026-12-23';
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
type AnyStep = Step | TradeStep;

/** Plays a story with orders from the beginning, the way a posting card's test does. */
function retell(options: Omit<StoryOptions, 'today' | 'blankets' | 'conversions' | 'corrections' | 'requests' | 'money' | 'costs' | 'making' | 'quality'>, look: (model: Model, step: AnyStep, answer: Answer) => void = () => {}) {
  const steps = story({ today: TODAY, trade: true, ...options });
  const moments: number[] = [];
  const places = world(TODAY, true);
  let moment = Date.parse(TODAY);
  const model = createModel({ now: () => moment });
  settle(model, places);
  const answers = steps.map((step) => {
    moments.push((moment = step.do === 'next day' ? Date.parse(step.day) : moment + 60_000));
    const answer = play(model, step, moments, places);
    look(model, step, answer);
    return answer;
  });
  return { steps, answers, model };
}
const state = (model: Model) =>
  JSON.stringify([model.ledger(), model.countings(), model.orders().map((id) => model.order(id)), model.documents().map((id) => model.document(id))]);
/** What may take free stock below zero: a count, scrap, midnight, when a batch expires, and an expiry that is corrected. */
const mayTake = (model: Model, step: AnyStep) =>
  step.do === 'post count' || step.do === 'next day' || step.do === 'correct batch' || (step.do === 'post' && model.movement(step.movement).reason === 'scrap');

describe('random stories with orders', () => {
  it('are the same for the same seed, and leave the stories without orders as they were', () => {
    expect(story({ seed: 7, today: TODAY, trade: true })).toEqual(story({ seed: 7, today: TODAY, trade: true }));
    expect(story({ seed: 7, today: TODAY, trade: false })).toEqual(story({ seed: 7, today: TODAY }));
  });

  it.each(SEEDS)('seed %i leaves what the design promises', (seed) => {
    let before = '';
    let books: Books = { orders: [], documents: [], items: [], free: [] };
    retell({ seed }, (model, step, answer) => {
      const now = state(model);
      // Rule 5: a refused document leaves no trace.
      if (!answer.ok && before) expect(now, JSON.stringify(step)).toBe(before);
      before = now;
      const after = booksOf(model);
      expect(broken(after), JSON.stringify(step)).toEqual([]);
      if (!mayTake(model, step)) expect(takenFromReserved(books, after), JSON.stringify(step)).toEqual([]);
      books = after;
    });
  });

  it('between them do everything and meet every reason to refuse', () => {
    const met = new Set<number | string>();
    const accepted = new Set<string>();
    const postings = { all: 0, accepted: 0 };
    for (const seed of SEEDS) {
      retell({ seed }, (model, step, answer) => {
        if (step.do === 'post document' || step.do === 'reverse document') {
          postings.all++;
          if (answer.ok) postings.accepted++;
        }
        if (!answer.ok) return void met.add(answer.rule);
        accepted.add(step.do);
        if (answer.again && (step.do === 'post document' || step.do === 'reverse document')) accepted.add(`${step.do}, to be counted again`);
        if (step.do === 'deliver' && answer.passedOver) accepted.add('an order passed over');
        if (step.do === 'save order' && step.order.currency && step.order.lines.length > 0) accepted.add('another currency');
        if (step.do === 'order low' && answer.made!.length > 0) accepted.add('order low made one');
        if (step.do === 'post document') {
          const { kind, side, lines } = model.document(step.document);
          accepted.add(`${kind}, ${side}`);
          if (new Set(lines.map((line) => line.order)).size > 1) accepted.add('one document for several orders');
          if (kind === 'return' && lines.some((line) => line.replacement)) accepted.add('replacement wanted');
        }
        const orders = model.orders().map((id) => model.order(id));
        if (orders.some((order) => order.revision > 3)) accepted.add('a fourth revision');
        if (model.reservedBeyond().length > 0) accepted.add('reserved beyond stock');
        for (const { kind, lines } of orders) if (lines.some((line) => Number(line.delivered) > Number(line.ordered) && line.toBeReplaced === '0')) accepted.add(`more than ordered, ${kind}`);
      });
    }
    for (const rule of [6, 8, 13, 14, 16, 18, 26, 27, 28, 29, 30, 31, 32, 34, 35, 38, 40, 41, 42, 50, 'role']) expect([...met]).toContain(rule);
    const all: string[] = [
      'save order', 'delete order', 'confirm', 'reopen', 'close order', 'cancel', 'reserve', 'release', 'change dates', 'copy order', 'order low',
      'share out', 'deliver', 'receive', 'save document', 'save return', 'fill delivery', 'delete document', 'post document', 'reverse document', 'may exceed', 'may be delivered above',
      'post document, to be counted again', 'reverse document, to be counted again', 'order low made one', 'receipt, purchase', 'delivery, sales',
      'return, purchase', 'return, sales', 'one document for several orders', 'replacement wanted', 'a fourth revision', 'reserved beyond stock', 'more than ordered, purchase', 'more than ordered, sales',
      'an order passed over', 'another currency', 'switch partner', 'correct batch',
    ];
    expect(all.filter((name) => !accepted.has(name))).toEqual([]);
    expect(postings.accepted / postings.all).toBeGreaterThan(2 / 3);
  });

  it('take each percentage of rule 35 back to 0', () => {
    const met = { mayExceed: 0, mayBeDeliveredAbove: 0 };
    // It is rare: 20 long stories met it 1 to 7 times on each side, depending on the seeds.
    for (const seed of SEEDS.slice(0, 20)) {
      const now = new Map<string, number>();
      for (const step of story({ seed, today: TODAY, trade: true, length: 1000 })) {
        if (step.do !== 'may exceed' && step.do !== 'may be delivered above') continue;
        const [side, percent] = step.do === 'may exceed' ? ['mayExceed', step.mayExceed] as const : ['mayBeDeliveredAbove', step.mayBeDeliveredAbove] as const;
        if (now.get(`${side} ${step.item}`) && Number(percent) === 0) met[side]++;
        now.set(`${side} ${step.item}`, Number(percent));
      }
    }
    expect(Object.values(met).every((times) => times > 0), JSON.stringify(met)).toBe(true);
  });

  it('leave an item both percentages when it is switched off and on', () => {
    const places = world(TODAY, true);
    const model = createModel();
    settle(model, places);
    const percentages = { mayExceed: '2.50', mayBeDeliveredAbove: '7.50' };
    const { units: _, ...lamp } = places.items.find(({ code }) => code === 'LAMP')!;
    expect(model.saveItem({ ...lamp, ...percentages })).toMatchObject({ ok: true });
    for (const active of [false, true]) {
      expect(play(model, { do: 'switch item', item: 'LAMP', active }, [], places)).toMatchObject({ ok: true });
      expect(model.item('LAMP')).toMatchObject({ active, ...percentages });
    }
  });

  it('hold nothing that is refused when refusals are off', () => {
    for (const seed of SEEDS) {
      const { steps, answers } = retell({ seed, kinds: { refusals: false } });
      expect(steps.length).toBeGreaterThanOrEqual(200);
      expect(answers.filter((answer) => !answer.ok)).toEqual([]);
    }
  });

  it('hold only the kinds that are switched on', () => {
    const off = Object.fromEntries(KINDS.map((kind) => [kind, false])) as Record<Kind, boolean>;
    const doneBy = (trade: StoryOptions['trade']) => new Set(SEEDS.flatMap((seed) => retell({ seed, kinds: { ...off, receipt: true }, trade }).steps.map((step) => step.do)));
    const none = Object.fromEntries(TRADE_KINDS.map((kind) => [kind, false]));
    const onlyOrders = doneBy(none);
    for (const step of ['reserve', 'release', 'share out', 'deliver', 'receive', 'save document', 'save return', 'reverse document'] as const) {
      expect(onlyOrders).not.toContain(step);
    }
    expect(onlyOrders).toContain('confirm');
    expect(doneBy({ ...none, deliveries: true })).toContain('deliver');
    for (const seed of SEEDS) {
      const { model } = retell({ seed, trade: { reservations: false } });
      expect(model.orders().flatMap((id) => model.order(id).lines).filter((line) => line.reserved !== '0' || line.for)).toEqual([]);
    }
  });
});
