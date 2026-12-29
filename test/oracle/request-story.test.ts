import { describe, expect, it } from 'vitest';
import { booksOf, broken, takenFromReserved, type Books } from './holds';
import { createModel, type Answer, type Model } from './model';
import { play, settle, story, world, type AnyStep, type StoryOptions } from './story';

const TODAY = '2026-12-23';
/** As a whole number, so that nothing is lost when quantities are added. */
const inSteps = (quantity: string) => Math.round(Number(quantity) * 1e5);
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
    for (const seed of [...SEEDS, 64]) {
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

  it('with a warehouse for lines without one write it where rules 46 and 47 say, and nowhere else', () => {
    expect(story({ seed: 7, today: TODAY, trade: true, requests: true, warehouseForLines: false })).toEqual(story({ seed: 7, today: TODAY, trade: true, requests: true }));
    const met = new Set<string>();
    for (const seed of [...SEEDS, 39]) {
      let before: { requests: ReturnType<Model['request']>[]; orders: ReturnType<Model['order']>[]; state: string } | undefined;
      retell({ seed, warehouseForLines: true }, (model, step, answer) => {
        const told = JSON.stringify(step);
        const requests = model.requests().map((id) => model.request(id));
        const orders = model.orders().map((id) => model.order(id));
        const now = state(model);
        if (!answer.ok && before) expect(now, told).toBe(before.state);
        if (step.do === 'submit' && answer.ok) {
          for (const { item, warehouse, open } of model.request(step.request).lines) {
            if (item === null || warehouse !== null || model.item(item).kind === 'service') continue;
            expect(Number(open), told).toBeGreaterThan(0);
            met.add('submitted without a warehouse');
          }
        }
        if (step.do === 'order requested' && step.warehouse === 'WH9') {
          expect(answer.ok, told).toBe(false);
          if (!answer.ok) met.add(`inactive: ${answer.rule}`);
        } else if (step.do === 'order requested' && answer.ok) {
          for (const { why } of answer.leftLines ?? []) met.add(`left: ${why}`);
          const made = answer.made!.flatMap((id) => model.order(id).lines);
          for (const ref of step.lines) {
            const isIt = (one: { request: { request: string; line: number } | null }) => one.request?.request === ref.request && one.request.line === ref.line;
            const [was, is] = [before!.requests, requests].map((list) => list.find(({ id }) => id === ref.request)!.lines.find(({ line }) => line === ref.line)!);
            const drafted = made.find(isIt);
            const naming = before!.orders.filter(({ lines }) => lines.some(isIt)).map(({ status }) => status);
            const gets = step.warehouse !== undefined && drafted !== undefined && was.warehouse === null && model.item(was.item!).kind !== 'service';
            expect({ ...is, ordered: was.ordered, open: was.open }, told).toEqual({ ...was, warehouse: gets ? step.warehouse : was.warehouse });
            if (drafted) expect(drafted.warehouse, told).toBe(is.warehouse);
            if (step.warehouse === undefined || was.item === null) continue;
            const why = answer.leftLines?.find(({ request, line }) => request === ref.request && line === ref.line)?.why;
            const isBlank = was.warehouse === null && model.item(was.item).kind !== 'service';
            if (gets) {
              expect(naming.filter((status) => status !== 'cancelled'), told).toEqual([]);
              met.add(naming.length > 0 ? 'gets it, named by a cancelled order' : 'gets it');
            } else if (drafted) met.add(was.warehouse === null ? 'a service gets none' : 'keeps its own');
            else if (isBlank) {
              if (why === 'no warehouse') {
                expect(naming.some((status) => status !== 'cancelled'), told).toBe(true);
                for (const status of naming) met.add(`gets none, named by an order: ${status}`);
              } else met.add(`gets none: ${why}`);
            }
          }
        }
        expect(broken(booksOf(model)), told).toEqual([]);
        before = { requests, orders, state: now };
      });
    }
    const wanted = [
      'submitted without a warehouse', 'inactive: 29', 'gets it', 'gets it, named by a cancelled order', 'a service gets none', 'keeps its own',
      'gets none, named by an order: draft', 'gets none, named by an order: confirmed', 'gets none: no supplier', 'gets none: nothing left to order', 'left: inactive',
    ];
    expect(wanted.filter((name) => !met.has(name))).toEqual([]);
    for (const seed of SEEDS.slice(0, 5)) expect(retell({ seed, warehouseForLines: true, kinds: { refusals: false } }).filter(({ ok }) => !ok)).toEqual([]);
  });

  it('ask before a request line is ordered twice, and only then', () => {
    const met = { asked: 0, anyway: 0, 'a draft asks for it too': 0, 'the only order': 0, 'no more than is left': 0, 'as it was confirmed last': 0 };
    for (const seed of SEEDS) {
      let ordersBefore: ReturnType<Model['order']>[] = [];
      let refused: { request: string; line: number }[] = [];
      retell({ seed }, (model, step, answer) => {
        const before = ordersBefore;
        const wasRefused = refused;
        refused = [];
        const orders = (ordersBefore = model.orders().map((id) => model.order(id)));
        if (step.do !== 'confirm' || !('order' in step)) return;
        const told = `seed ${seed}: ${JSON.stringify(step)}`;
        const twice = answer.ok ? [] : answer.orderedTwice ?? [];
        for (const { request, line, requested, ordered, drafts } of twice) {
          const is = model.request(request).lines.find((one) => one.line === line)!;
          expect([requested, ordered.length > 0, step.anyway], told).toEqual([is.baseQuantity, true, undefined]);
          expect([...ordered, ...drafts].map(({ order }) => order), told).not.toContain(step.order);
          met.asked++;
          if (drafts.length > 0) met['a draft asks for it too']++;
        }
        if (!answer.ok) return void (refused = twice);
        const lines = orders.find(({ id }) => id === step.order)!.lines;
        for (const ref of step.anyway ? wasRefused : lines.map((one) => one.request)) {
          if (!ref) continue;
          const isIt = (one: { request: typeof ref | null }) => one.request?.request === ref.request && one.request.line === ref.line;
          const total = (some: { ordered: string }[]) => some.reduce((sum, { ordered }) => sum + inSteps(ordered), 0);
          const { baseQuantity, ordered } = model.request(ref.request).lines.find(({ line }) => line === ref.line)!;
          const mine = total(lines.filter(isIt));
          // What it asked for before is what it counted when it was confirmed last.
          const others = inSteps(ordered) - mine;
          // It was refused before, so it asks for more than the others have left.
          if (step.anyway) {
            expect([others > 0, mine > Math.max(0, inSteps(baseQuantity!) - others)], told).toEqual([true, true]);
            met.anyway++;
          } else if (others <= 0) met['the only order']++;
          else if (mine <= inSteps(baseQuantity!) - others) met['no more than is left']++;
          else {
            expect(mine, told).toBeLessThanOrEqual(total(before.find(({ id }) => id === step.order)!.lines.filter(isIt)));
            met['as it was confirmed last']++;
          }
        }
      });
    }
    expect(Object.entries(met).filter(([, times]) => times === 0)).toEqual([]);
  });

  it('hold nothing that is refused when refusals are off', () => {
    for (const seed of SEEDS.slice(0, 10)) expect(retell({ seed, kinds: { refusals: false } }).filter((answer) => !answer.ok)).toEqual([]);
  });
});
