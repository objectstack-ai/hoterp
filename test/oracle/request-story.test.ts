import { describe, expect, it } from 'vitest';
import { booksOf, broken, takenFromReserved, type Books } from './holds';
import { createModel, type Answer, type Model } from './model';
import { play, settle, story, world, type AnyStep, type StoryOptions } from './story';

const TODAY = '2026-12-23';
const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);

/** Plays a story with requests from the beginning, the way a card's test does. */
function retell(options: Omit<StoryOptions, 'today' | 'trade' | 'requests'>, look: (model: Model, step: AnyStep, answer: Answer) => void = () => {}) {
  const steps = story({ today: TODAY, trade: true, requests: true, length: 250, ...options });
  const moments: number[] = [];
  const places = world(TODAY, true);
  let moment = Date.parse(TODAY);
  const model = createModel({ now: () => moment });
  settle(model, places);
  return steps.map((step) => {
    moments.push((moment = step.do === 'next day' ? Date.parse(step.day) : moment + 60_000));
    const answer = play(model, step, moments, places);
    look(model, step, answer);
    return answer;
  });
}
const state = (model: Model) => JSON.stringify([
  model.ledger(), model.requests().map((id) => model.request(id)), model.orders().map((id) => model.order(id)), model.documents().map((id) => model.document(id)),
]);

describe('random stories with purchase requests', () => {
  it('leave the stories without requests as they were', () => {
    expect(story({ seed: 7, today: TODAY, trade: true, requests: false })).toEqual(story({ seed: 7, today: TODAY, trade: true }));
    expect(story({ seed: 7, today: TODAY, trade: true, requests: true })).toEqual(story({ seed: 7, today: TODAY, trade: true, requests: true }));
  });

  it.each(SEEDS)('seed %i leaves what the design promises', (seed) => {
    let before = '';
    let books: Books = { orders: [], documents: [], items: [], free: [] };
    retell({ seed }, (model, step, answer) => {
      const now = state(model);
      if (!answer.ok && before) expect(now, JSON.stringify(step)).toBe(before);
      before = now;
      const after = booksOf(model);
      expect(broken(after), JSON.stringify(step)).toEqual([]);
      if (step.do === 'submit' || step.do.startsWith('request') || step.do === 'order requested') expect(takenFromReserved(books, after)).toEqual([]);
      books = after;
    });
  });

  it('between them do everything and meet every reason to refuse', () => {
    const met = new Set<string>();
    const done = new Set<string>();
    for (const seed of SEEDS) {
      retell({ seed }, (model, step, answer) => {
        if (!answer.ok) return void met.add(`${step.do}: ${answer.rule}`);
        done.add(step.do);
        if ((step.do === 'order requested' || step.do === 'request low' || step.do === 'request missing') && answer.made!.length > 0) done.add(`${step.do} made one`);
        for (const { why } of answer.leftLines ?? []) done.add(`left: ${why}`);
        const requests = model.requests().map((id) => model.request(id));
        const lines = requests.flatMap((request) => request.lines);
        if (lines.some((line) => Number(line.ordered) > Number(line.baseQuantity ?? 0))) done.add('more ordered than requested');
        if (lines.some((line) => Number(line.ordered) > 0 && Number(line.open) > 0)) done.add('ordered in part');
        const orders = model.orders().map((id) => model.order(id));
        if (orders.some(({ lines: some }) => new Set(some.flatMap(({ request }) => (request ? [request.request] : []))).size > 1)) done.add('one order for several requests');
        if (orders.some(({ status, lines: some }) => status === 'closed' && some.some(({ request, delivered }) => request && Number(delivered) > 0))) done.add('a closed order with something received');
      });
    }
    const wanted = [
      'save request', 'delete request', 'submit', 'withdraw', 'close request', 'reject', 'set request line', 'order requested', 'request low', 'request missing',
      'save order for requests', 'order requested made one', 'request low made one', 'request missing made one', 'left: not submitted', 'left: no item',
      'left: nothing left to order', 'left: no warehouse', 'left: no supplier', 'more ordered than requested', 'ordered in part', 'one order for several requests',
      'a closed order with something received',
    ];
    expect(wanted.filter((name) => !done.has(name))).toEqual([]);
    const refused = ['save request: 1', 'save request: 2', 'save request: document', 'submit: 1', 'submit: role', 'withdraw: 46', 'reject: document', 'reject: 46', 'set request line: 46', 'confirm: 46', 'order requested: role'];
    expect(refused.filter((name) => !met.has(name))).toEqual([]);
  });

  it('with half pieces find a draft for a part of a piece with every button, and leave what the design promises', () => {
    const found = new Set<string>();
    for (const seed of SEEDS) {
      retell({ seed, halfPieces: true }, (model, step, answer) => {
        const isPart = (id: string) => (model.orders().includes(id) ? model.order(id) : model.request(id)).lines
          .some(({ item, quantity, unit }) => item !== null && model.item(item).decimals === 0 && (unit ?? model.item(item).unit) === model.item(item).unit && Number(quantity) % 1 !== 0);
        if (answer.ok && answer.partly?.some(isPart)) found.add(step.do);
        expect(broken(booksOf(model)), JSON.stringify(step)).toEqual([]);
      });
    }
    expect([...found].sort()).toEqual(['order low', 'order requested', 'request low', 'request missing']);
    expect(retell({ seed: 1, halfPieces: true, kinds: { refusals: false } }).filter(({ ok }) => !ok)).toEqual([]);
  });

  it('hold nothing that is refused when refusals are off', () => {
    for (const seed of SEEDS.slice(0, 10)) expect(retell({ seed, kinds: { refusals: false } }).filter((answer) => !answer.ok)).toEqual([]);
  });
});
