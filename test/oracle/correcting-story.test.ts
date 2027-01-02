import { describe, expect, it } from 'vitest';
import { brokenConversions, convertingBooksOf } from './converting-holds';
import { correctable, CORRECTING_STEPS } from './correcting-story';
import { brokenCosts } from './cost-holds';
import { formatDecimal, parseDecimal } from './decimal';
import { booksOf, broken } from './holds';
import { createModel, type Answer, type Day, type Model } from './model';
import { brokenMoney, moneyBooksOf } from './money-holds';
import { brokenInMaking, makingBooksOf } from './making-holds';
import { play, settle, story, world, type AnyStep, type StoryOptions } from './story';

const TODAY = '2026-12-23';
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
/** Every fourth story is of stock and orders alone, every fourth with bills, with work orders, or with costs and conversions. */
const partsOf = (seed: number): Partial<StoryOptions> => [{}, { money: true }, { making: true, workOrderReservations: true }, { money: true, costs: true, conversions: true }][seed % 4];

const stateOf = (model: Model) => JSON.stringify([
  model.ledger(), model.orders().map((id) => model.order(id)), correctable(model), model.movements().map((id) => model.movement(id)), model.documents().map((id) => model.document(id)), model.balances(),
  moneyBooksOf(model), model.money.matches(), model.making.orders().map((id) => model.making.order(id)), model.correcting.notPosted(),
]);
type Row = ReturnType<Model['ledger']>[number];
const net = (rows: Row[], isDated = false) => {
  const sums = new Map<string, bigint>();
  for (const { item, warehouse, batch, shelf, date, quantity } of rows) {
    const key = [item, warehouse, batch, shelf, ...(isDated ? [date] : [])].join();
    sums.set(key, (sums.get(key) ?? 0n) + parseDecimal(quantity)!);
  }
  return [...sums].filter(([, sum]) => sum !== 0n).map(([key, sum]) => `${key}: ${formatDecimal(sum)}`).sort();
};
/** What the materials of all work orders have reserved together. */
const reservedOf = ({ making }: Model) => making.orders().flatMap((id) => making.order(id).materials).reduce((sum, { reserved }) => sum + parseDecimal(reserved ?? '0')!, 0n);
const freeOf = (model: Model) => new Map(booksOf(model).free.map(({ item, warehouse, free }) => [`${item} ${warehouse}`, parseDecimal(free)!]));

/** Plays a story with corrections, the way a card's test does. `before` looks at the model just before a step. */
function retell(seed: number, { before, after }: { before?: (model: Model, step: AnyStep) => void; after?: (model: Model, step: AnyStep, answer: Answer) => void } = {}) {
  const parts = partsOf(seed);
  const steps = story({ seed, today: TODAY, trade: true, corrections: true, length: 300, ...parts });
  const moments: number[] = [];
  const places = world(TODAY, true, Boolean(parts.making), Boolean(parts.money));
  let moment = Date.parse(TODAY);
  const model = createModel({ now: () => moment, billing: Boolean(parts.money), workOrderReservations: parts.workOrderReservations, costs: Boolean(parts.costs) });
  settle(model, places);
  for (const step of steps) {
    moments.push((moment = step.do === 'next day' ? Date.parse(step.day) : moment + 60_000));
    before?.(model, step);
    const answer = play(model, step, moments, places);
    after?.(model, step, answer);
  }
  return { steps, model };
}

describe('random corrections', () => {
  const met = new Map<string, number>();
  const meet = (what: string) => void met.set(what, (met.get(what) ?? 0) + 1);

  it.each(SEEDS)('seed %i leaves what the design promises', (seed) => {
    let state = '';
    let window: Day | undefined;
    let left: ReturnType<Model['costs']['leftWithout']> = [];
    let free = new Map<string, bigint>();
    let reserved = 0n;
    let last: { document: string; as: string; reversal: string; date: Day } | undefined;
    const { model } = retell(seed, {
      before: (now, step) => {
        if (step.do !== 'correct') return;
        free = freeOf(now);
        reserved = reservedOf(now);
        state = stateOf(now);
        const all = Object.values(correctable(now)).flat();
        const isReceipt = now.documents().includes(step.document) ? now.document(step.document).kind === 'receipt' : now.movements().includes(step.document) && now.movement(step.document).type === 'receipt';
        left = isReceipt ? now.costs.leftWithout(step.document) : [];
        window = all.some(({ id, status, isReversal }) => id === step.document && status === 'posted' && !isReversal) ? now.correcting.window(step.document, [step.by]).date : undefined;
        expect(stateOf(now), 'the window writes nothing').toBe(state);
      },
      after: (now, step, answer) => {
        const say = JSON.stringify(step);
        if (step.do === 'correct') {
          last = undefined;
          meet(answer.ok ? 'corrected' : `refused ${answer.rule}`);
          if (!answer.ok && answer.leftWithout) meet('goods have left, and the day is closed');
          if (!answer.ok) return expect(stateOf(now), say).toBe(state);
          const { document, as } = step;
          const reversal = `${document}, reversed for ${as}`;
          const all = correctable(now);
          const what = (Object.keys(all) as (keyof typeof all)[]).find((one) => all[one].some(({ id }) => id === as))!;
          meet(what);
          const [old, back, draft] = [document, reversal, as].map((id) => all[what].find((one) => one.id === id)!);
          expect([old.status, back.status, draft.status], say).toEqual(['reversed', 'reversal', 'draft']);
          const date = step.date ?? window!;
          expect([back.date, draft.date, answer.corrected!.date], say).toEqual([date, date, date]);
          if (date !== old.date) meet('on another day');
          // Rule 408: what has left without anything else being there gets the day of the receipt, or there is no correction.
          expect([answer.corrected!.leftWithout, answer.corrected!.giveDate], say).toEqual([left, left.length > 0 && date !== old.date ? old.date : null]);
          if (left.length > 0) meet('goods have left');
          expect(net(now.ledger().filter((row) => row.document === document || row.document === reversal)), say).toEqual([]);
          expect(now.ledger().filter((row) => row.document === as), say).toEqual([]);
          expect(now.correcting.links(as).corrects).toBe(document);
          expect(now.correcting.links(document).correctedBy).toBe(as);
          expect(now.correcting.notPosted()).toContain(as);
          const delivery = what === 'document' ? now.document(as) : undefined;
          const isIssue = what === 'issue' && now.making.issue(as).kind === 'issue';
          if (isIssue && reservedOf(now) > reserved) meet('reserved for a work order again');
          if (what === 'issue' && !isIssue) expect(reservedOf(now) <= reserved, say).toBe(true);
          if (delivery?.kind === 'delivery' || isIssue) {
            const then = freeOf(now);
            for (const { item, warehouse } of now.ledger().filter((row) => row.document === document)) {
              const key = `${item} ${warehouse}`;
              expect(then.get(key)! >= (free.get(key) ?? 0n), `${say}: free of ${key}`).toBe(true);
            }
          }
          last = { document, as, reversal, date };
        } else if (step.do.startsWith('post') && answer.ok && last && Object.values(step).includes(last.as)) {
          // Posted again with nothing changed: the books say what they said.
          const { document, as, reversal, date } = last;
          const rows = now.ledger();
          const [first] = rows.filter((row) => row.document === document);
          if (first) {
            const isSameDay = first.date === date;
            // A conversion names the batch that it makes after itself.
            const all = rows.filter((row) => [document, reversal, as].includes(row.document)).map((row) => (row.batch === as ? { ...row, batch: document } : row));
            expect(net(all, isSameDay), say).toEqual(net(all.filter((row) => row.document === document), isSameDay));
            meet('posted again as it was');
          }
          expect(now.correcting.notPosted()).not.toContain(as);
          last = undefined;
        } else last = undefined;
        if (step.do === 'delete correction' && answer.ok) {
          meet('draft deleted');
          expect(now.correcting.links(step.draft).corrects).toBe(null);
        }
        if (step.do.startsWith('post') && !answer.ok && answer.rule === 408) meet('to be saved anew');
      },
    });
    expect(broken(booksOf(model))).toEqual([]);
    const parts = partsOf(seed);
    if (parts.making) expect(brokenInMaking(makingBooksOf(model))).toEqual([]);
    if (parts.money) expect(brokenMoney(moneyBooksOf(model))).toEqual([]);
    if (parts.costs) {
      model.costs.run();
      const books = convertingBooksOf(model);
      expect([...brokenCosts(books), ...brokenConversions(books)]).toEqual([]);
    }
    // Rule 401: every line of what was corrected still says what the ledger says.
    model.keeping.install();
    model.keeping.checkNow();
    model.keeping.run();
    expect(model.keeping.checks().at(-1)!.status).toBe('done');
    expect(model.keeping.differences()).toEqual([]);
  });

  it('are of every kind of document, and meet most of what refuses them', () => {
    const often = ['movement', 'document', 'bill', 'payment', 'issue', 'conversion', 'on another day', 'posted again as it was', 'draft deleted'];
    // Rights, too little there, a reversal before its document, already reversed, a date that is closed or too early, and what only *Correct* refuses.
    const seldom = ['refused role', 'refused 6', 'refused 18', 'refused 40', 'refused 42', 'refused 59', 'refused 408', 'to be saved anew', 'reserved for a work order again', 'goods have left', 'goods have left, and the day is closed'];
    expect(often.filter((what) => (met.get(what) ?? 0) < 10)).toEqual([]);
    expect(seldom.filter((what) => !met.has(what))).toEqual([]);
  });

  it('are the same for the same seed, and leave the other stories as they were', () => {
    const told = (corrections?: boolean) => story({ seed: 7, today: TODAY, trade: true, money: true, corrections });
    expect(told(true)).toEqual(told(true));
    expect(told(false)).toEqual(told());
    expect(told().some((step) => CORRECTING_STEPS.has(step.do))).toBe(false);
  });
});
