import { describe, expect, it } from 'vitest';
import { brokenCosts, costBooksOf } from './cost-holds';
import { formatDecimal, parseDecimal } from './decimal';
import { booksOf, broken, takenFromReserved, type Books } from './holds';
import { brokenInMaking, makingBooksOf } from './making-holds';
import { MAKING_KINDS } from './making-story';
import { createModel, type Answer, type Model } from './model';
import { KINDS, play, settle, story, world, type AnyStep, type Kind, type StoryOptions } from './story';

const TODAY = '2026-12-23';
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

/** Plays a story with work orders from the beginning, the way a posting card's test does. */
function retell(options: Omit<StoryOptions, 'today'>, look: (model: Model, step: AnyStep, answer: Answer) => void = () => {}) {
  const steps = story({ today: TODAY, making: true, ...options });
  const moments: number[] = [];
  const places = world(TODAY, options.trade !== undefined, true, false, Boolean(options.quality));
  let moment = Date.parse(TODAY);
  const model = createModel({ now: () => moment, workOrderReservations: options.workOrderReservations });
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
  const { making } = model;
  return JSON.stringify([
    model.ledger(), model.countings(), making.bills().map(making.bill), making.orders().map(making.order), making.issues().map(making.issue), making.reports().map(making.reportOf),
  ]);
};

describe('random stories with work orders', () => {
  it('are the same for the same seed, and leave the stories without work orders as they were', () => {
    expect(story({ seed: 7, today: TODAY, making: true })).toEqual(story({ seed: 7, today: TODAY, making: true }));
    expect(story({ seed: 7, today: TODAY, making: false })).toEqual(story({ seed: 7, today: TODAY }));
    const reserving = { seed: 7, today: TODAY, making: true, workOrderReservations: true };
    expect(story({ ...reserving, makeMissing: false })).toEqual(story(reserving));
  });

  // A made batch is WO-000001 in the app and 000001 here. So rule 17, which goes by the number last, chooses the same one in both.
  it('batches of what is made, where they have a name of their own, come after the made ones in the app too', () => {
    const typed = SEEDS.flatMap((seed) => story({ seed, today: TODAY, making: true })).flatMap((step) => ('report' in step && typeof step.report === 'object' && step.report.batch ? [step.report.batch] : []));
    const given = world(TODAY, false, true).batches.filter(({ item }) => ['TABL', 'VARN'].includes(item)).map(({ number }) => number);
    expect(typed.length).toBeGreaterThan(0);
    expect([...given, ...typed].filter((number) => !/^\d/.test(number) && number < 'WO-999999')).toEqual([]);
  });

  it.each(SEEDS)('seed %i leaves what the design promises', (seed) => {
    let before = '';
    const { model } = retell({ seed }, (model, step, answer) => {
      const now = state(model);
      // Rule 5: a refused document leaves no trace.
      if (!answer.ok && before) expect(now, JSON.stringify(step)).toBe(before);
      before = now;
      expect(brokenInMaking(makingBooksOf(model)), JSON.stringify(step)).toEqual([]);
    });
    for (const day of new Set(model.ledger().map((row) => row.date))) {
      expect(model.balances(day).filter((balance) => balance.onHand.startsWith('-'))).toEqual([]);
    }
  });

  it.each(SEEDS.slice(0, 15))('seed %i with sales and purchase orders as well: rule 42 holds for reports and issues too', (seed) => {
    let books: Books = { orders: [], documents: [], items: [], free: [] };
    retell({ seed, trade: true, length: 300 }, (model, step) => {
      const after = booksOf(model);
      expect([...broken(after), ...brokenInMaking(makingBooksOf(model))], JSON.stringify(step)).toEqual([]);
      const mayTake = step.do === 'post count' || step.do === 'next day' || step.do === 'correct batch' || (step.do === 'post' && model.movement(step.movement).reason === 'scrap');
      if (!mayTake) expect(takenFromReserved(books, after), JSON.stringify(step)).toEqual([]);
      books = after;
    });
  });

  it.each([false, true].flatMap((trade) => SEEDS.slice(0, 12).map((seed) => [seed, trade] as const)))('seed %i with reservations for work orders, and with sales orders %s: rules 42 and 124 to 126', (seed, trade) => {
    let books: Books = { orders: [], documents: [], items: [], free: [] };
    let before = '';
    // Some with inspection, where goods that wait and pieces that are held come in later.
    retell({ seed, trade: trade || undefined, quality: seed % 3 === 0, workOrderReservations: true, length: 300 }, (model, step, answer) => {
      const [after, making] = [booksOf(model), makingBooksOf(model)];
      if (!answer.ok && before) expect(state(model), JSON.stringify(step)).toBe(before);
      before = state(model);
      expect([...broken(after), ...brokenInMaking(making)], JSON.stringify(step)).toEqual([]);
      const mayTake = ['post count', 'next day', 'correct batch', 'hold goods', 'inspect goods', 'block batch'].includes(step.do) ||
        (step.do === 'post' && model.movement(step.movement).reason === 'scrap');
      if (!mayTake) expect(takenFromReserved(books, after), JSON.stringify(step)).toEqual([]);
      if (step.do === 'share out') {
        const waiting = model.making.orders().map(model.making.order).filter(({ status, reserve }) => status === 'released' && reserve === 'when released')
          .flatMap(({ materials }) => materials.filter(({ stillNeeded, reserved }) => Number(stillNeeded) > Number(reserved)));
        expect(waiting.filter(({ item, warehouse }) => Number(model.available(item, warehouse!).free) > 0)).toEqual([]);
      }
      books = after;
    });
  });

  it('with reservations for work orders do everything that part 4B adds', () => {
    const met = new Set<string>();
    for (const seed of SEEDS.slice(0, 15)) {
      const reservedBy = new Map<string, string>();
      retell({ seed, trade: true, workOrderReservations: true, length: 300 }, ({ making }, step, answer) => {
        if (!answer.ok) return void met.add(`${step.do}, rule ${answer.rule}`);
        met.add(step.do);
        if (step.do === 'free materials' && step.lines) met.add('ticked lines are freed');
        for (const { id, for: ref, materials, status, revision } of making.orders().map(making.order)) {
          if (ref) met.add(ref.isMaterial ? 'made for a material' : 'made for a sales order line');
          if (status === 'draft' && revision > 0 && materials.some(({ reserved }) => reserved !== '0')) met.add('a reopened order keeps what is reserved');
          for (const { line, item, reserved } of materials) {
            const key = `${id} ${line} ${item}`;
            const was = Number(reservedBy.get(key) ?? 0);
            if (['post report', 'report work'].includes(step.do) && was > Number(reserved)) met.add('a report uses what is reserved');
            if (['post report', 'report work'].includes(step.do) && was < Number(reserved)) met.add('what is made is reserved for a material');
            if (step.do === 'post document' && was < Number(reserved)) met.add('what is bought is reserved for a material');
            if (step.do === 'post material issue' && was > Number(reserved)) met.add('an issue uses what is reserved');
            if (step.do === 'reverse made' && was > Number(reserved)) met.add('a reversal releases what was made for a material');
            if (step.do === 'share out' && was < Number(reserved)) met.add('goods that came later are reserved');
            reservedBy.set(key, reserved);
          }
        }
      });
    }
    const all = [
      'reserve for work order', 'reserve for work order, rule 124', 'free materials', 'ticked lines are freed', 'share out', 'save work order, rule 126', 'made for a material',
      'made for a sales order line', 'a reopened order keeps what is reserved', 'a report uses what is reserved', 'an issue uses what is reserved', 'what is made is reserved for a material',
      'what is bought is reserved for a material', 'a reversal releases what was made for a material', 'goods that came later are reserved', 'post, rule 42', 'post material issue, rule 42',
      'post document, rule 42',
    ];
    expect(all.filter((name) => !met.has(name))).toEqual([]);
  });

  /** *Projected* of every item and warehouse by rules 48 and 127, added up from what the documents show. Without inspection nothing waits. */
  const projectedOf = (model: Model, goods: Books['free']) => {
    const { making } = model;
    const sums = new Map(goods.map(({ item, warehouse }) => [`${item} ${warehouse}`, parseDecimal(model.available(item, warehouse).usable)!]));
    const add = (item: string | null, warehouse: string | null, quantity: bigint) => {
      const key = `${item} ${warehouse}`;
      if (sums.has(key)) sums.set(key, sums.get(key)! + quantity);
    };
    for (const id of model.requests()) for (const { item, warehouse, open } of model.request(id).lines) add(item, warehouse, parseDecimal(open)!);
    for (const { kind, lines } of model.orders().map((id) => model.order(id))) {
      for (const { item, warehouse, open } of lines) add(item, warehouse, parseDecimal(open)! * (kind === 'purchase' ? 1n : -1n));
    }
    for (const { product, to, open, materials } of making.orders().map(making.order)) {
      add(product, to, parseDecimal(open)!);
      for (const { item, warehouse, stillNeeded } of materials) add(item, warehouse, -parseDecimal(stillNeeded)!);
    }
    return [...sums].map(([key, quantity]) => [key, formatDecimal(quantity)]);
  };
  it.each([false, true].flatMap((requests) => SEEDS.slice(0, 12).map((seed) => [seed, requests] as const)))('seed %i that makes what is missing, and with requests %s: rules 47 to 49, 127 and 128', (seed, requests) => {
    let books: Books = { orders: [], documents: [], items: [], free: [] };
    let before = '';
    retell({ seed, trade: true, requests, workOrderReservations: true, makeMissing: true, length: 300 }, (model, step, answer) => {
      const after = booksOf(model);
      if (!answer.ok && before) expect(state(model), JSON.stringify(step)).toBe(before);
      expect([...broken(after), ...brokenInMaking(makingBooksOf(model))], JSON.stringify(step)).toEqual([]);
      const shown = after.free.map(({ item, warehouse }) => [`${item} ${warehouse}`, model.available(item, warehouse).projected]);
      expect(shown, JSON.stringify(step)).toEqual(projectedOf(model, after.free));
      if (answer.ok) {
        // Pressed again, nothing is left, whichever of the buttons is taken.
        const nothing = { ok: true, made: [] };
        if (step.do === 'make missing') expect(model.making.makeMissing(step.order, 'again'), JSON.stringify(step)).toMatchObject(nothing);
        if (step.do === 'request materials') {
          // Rule 128: it names every draft that asks for a part, that of the first press among them.
          const { drafts = [], ...rest } = model.requestMissing(step.order, 'again') as Extract<Answer, { ok: true }>;
          const asking = new Set([...(answer.drafts ?? []), ...(answer.partly ?? []), ...answer.made!]);
          expect({ ...rest, drafts: [...drafts].sort() }, JSON.stringify(step)).toEqual({ ...nothing, drafts: [...asking].sort() });
          expect(model.making.makeMissing(step.order, 'again'), JSON.stringify(step)).toMatchObject(nothing);
        }
        if (step.do === 'make low' || step.do === 'request low') expect(model.making.makeLow(step.levels, 'again'), JSON.stringify(step)).toMatchObject(nothing);
        if (['make low', 'make missing', 'request materials'].includes(step.do)) expect(takenFromReserved(books, after)).toEqual([]);
      }
      before = state(model);
      books = after;
    });
  });

  it('with what is missing do everything that rule 128 adds', () => {
    const met = new Set<string>();
    for (const seed of [...SEEDS, 109]) {
      retell({ seed, trade: true, requests: true, workOrderReservations: true, makeMissing: true, length: 300 }, (model, step, answer) => {
        if (!answer.ok) return void met.add(`${step.do}, rule ${answer.rule}`);
        met.add(step.do);
        const made = answer.made ?? [];
        const isLow = step.do === 'make low' || step.do === 'order low' || step.do === 'request low';
        if (isLow || step.do === 'make missing' || step.do === 'request materials') {
          const on = step.do === 'make missing' ? (model.orders().includes(step.order) ? ' on a sales order' : ' on a work order') : '';
          met.add(`${step.do}${on}: ${made.length === 0 ? 'nothing' : made.length > 1 ? 'some' : 'one'}`);
          for (const { why } of answer.left ?? []) met.add(`${step.do}: ${why}`);
          if (answer.canBeMade) met.add(`${step.do}: something that can be made`);
          if (answer.drafts?.some((id) => model.making.orders().includes(id))) met.add(`${step.do}: a draft work order asks for it`);
          if (answer.drafts?.some((id) => !model.making.orders().includes(id))) met.add(`${step.do}: a request or purchase order asks for it`);
        }
        if (step.do === 'post report' && model.making.order(model.making.reportOf(step.report).order).for) met.add('something made for somebody is reported');
      });
    }
    const all = [
      'save level', 'make low: one', 'make low: some', 'make low: nothing left to make', 'make low: no active bill', 'make low: a draft work order asks for it',
      'make low: a request or purchase order asks for it', 'order low: a draft work order asks for it', 'request low: a draft work order asks for it', 'make low, rule role',
      'make missing on a sales order: one', 'make missing on a work order: one', 'make missing on a sales order: nothing', 'make missing on a work order: nothing', 'make missing: no active bill',
      'make missing, rule 128', 'make missing, rule role', 'make missing: a draft work order asks for it', 'make missing: a request or purchase order asks for it',
      'request materials: a draft work order asks for it', 'request materials: a request or purchase order asks for it', 'request materials: something that can be made', 'request materials: one', 'request materials: nothing', 'request materials, rule 128', 'submit materials request', 'withdraw materials request',
      'delete materials request', 'something made for somebody is reported',
    ];
    expect(all.filter((name) => !met.has(name))).toEqual([]);
  });

  it('between them do everything and meet every reason to refuse', () => {
    const met = new Set<number | string>();
    const accepted = new Set<string>();
    const postings = { all: 0, accepted: 0 };
    for (const seed of SEEDS) {
      retell({ seed }, (model, step, answer) => {
        const posts = ['post material issue', 'post report', 'report work', 'reverse made'].includes(step.do);
        if (posts) {
          postings.all++;
          if (answer.ok) postings.accepted++;
        }
        if (!answer.ok) {
          if (step.do === 'release work order' && answer.rule === 107) met.add('a report of what is no longer reported');
          if (step.do === 'post material issue' && answer.rule === 110) {
            const { order, lines } = model.making.issue(step.issue);
            if (lines.some(({ material, item }) => model.making.order(order).materials.some((one) => one.line === material && one.item !== item))) met.add('a material that became another item');
          }
          if (answer.cameBack) met.add(`${step.do}, and more is back than had left`);
          return void met.add(answer.rule);
        }
        accepted.add(step.do);
        if (posts && answer.again) accepted.add(`${step.do}, to be counted again`);
        if (step.do === 'release work order' && answer.missing) accepted.add('something is short');
        if (step.do === 'release work order' && answer.withoutMaterials) accepted.add('without materials');
        if (step.do === 'finish' && answer.waiting) accepted.add('pieces wait');
        if (step.do === 'finish' && answer.beyond) accepted.add('taken beyond the pieces');
        if (step.do === 'finish' && answer.drafts) accepted.add('drafts are left');
        if (step.do === 'issue materials' && answer.made!.length === 0) accepted.add('nothing to hand out');
        if (step.do === 'return materials' && answer.made!.length > 1) accepted.add('goods go back to two warehouses');
        for (const { revision, toMake, made, materials, operations } of model.making.orders().map(model.making.order)) {
          if (revision > 2) accepted.add('a third revision');
          if (revision > 0 && Number(made) > Number(toMake)) accepted.add('more than ordered');
          if (materials.some(({ owed }) => owed !== '0')) accepted.add('owed');
          if (materials.some(({ released, quantity }) => released && quantity === '0')) accepted.add('something nobody planned');
          if (operations.filter(({ scrapped }) => scrapped !== '0').length > 1) accepted.add('scrap at two operations');
        }
      });
    }
    for (const rule of [6, 8, 12, 14, 16, 18, 101, 102, 103, 104, 106, 107, 108, 110, 113, 114, 115, 116, 'role', 'a report of what is no longer reported', 'a material that became another item', 'post material issue, and more is back than had left']) expect([...met]).toContain(rule);
    const all: string[] = [
      'save bill', 'activate', 'new version', 'save work order', 'load bill', 'release work order', 'reopen work order', 'cancel work order', 'delete work order', 'finish',
      'copy work order', 'change work dates', 'issue materials', 'return materials', 'save material issue', 'fill material issue', 'post material issue',
      'delete material issue', 'save report', 'post report', 'delete report', 'start work', 'report work', 'stop work', 'reverse made',
      'post material issue, to be counted again', 'post report, to be counted again', 'reverse made, to be counted again', 'something is short', 'without materials',
      'pieces wait', 'taken beyond the pieces', 'drafts are left', 'nothing to hand out', 'goods go back to two warehouses', 'a third revision', 'more than ordered', 'owed', 'something nobody planned',
      'scrap at two operations',
    ];
    expect(all.filter((name) => !accepted.has(name))).toEqual([]);
    expect(postings.accepted / postings.all).toBeGreaterThan(2 / 3);
  });

  it('asked for goods that come back too early meet rule 113 on a reversal too', () => {
    const met = { refused: 0, reversed: 0 };
    for (const seed of SEEDS) {
      const { model } = retell({ seed, making: { 'back too early': true } }, (_, step, answer) => {
        if (step.do !== 'reverse made') return;
        if (answer.ok) met.reversed++;
        else if (answer.cameBack) met.refused++;
      });
      expect(brokenInMaking(makingBooksOf(model)), `seed ${seed}`).toEqual([]);
    }
    expect(met.refused).toBeGreaterThan(5);
    expect(met.reversed).toBeGreaterThan(5);
  });

  it('leave work orders that cost nothing when everything they used came back', () => {
    const met = { backLater: 0, backOnTheDay: 0, reversed: 0, orders: 0 };
    for (const seed of SEEDS) {
      let moment = Date.parse(TODAY);
      const model = createModel({ now: () => moment, costs: true });
      const places = world(TODAY, false, true);
      settle(model, places);
      const moments: number[] = [];
      story({ seed, today: TODAY, making: true, length: 300 }).forEach((step, at) => {
        moments.push((moment = step.do === 'next day' ? Date.parse(step.day) : moment + 60_000));
        // What a story buys gets a cost, another one each time.
        const isBought = step.do === 'save' && step.movement.type === 'receipt' && step.movement.reason === 'purchase';
        play(model, isBought ? { ...step, by: 'manager', movement: { ...step.movement, lines: step.movement.lines.map((line) => ({ ...line, unitCost: 1 + ((at * 7) % 23) })) } } : step, moments, places);
      });
      expect(brokenCosts(costBooksOf(model)), `seed ${seed}`).toEqual([]);

      const orderOf = new Map([...model.making.issues().map((id) => [id, model.making.issue(id).order] as const), ...model.making.reports().map((id) => [id, model.making.reportOf(id).order] as const)]);
      const ledger = model.ledger();
      const reversed = new Set(ledger.map(({ reverses }) => reverses));
      const worth = new Map<number, bigint>();
      for (const { row, amount } of model.costs.valueRows()) worth.set(row, (worth.get(row) ?? 0n) + parseDecimal(amount)!);
      const uses = new Map<string, typeof ledger>();
      for (const row of ledger) {
        if (!orderOf.has(row.document) || row.reason === 'made') continue;
        const key = JSON.stringify([orderOf.get(row.document), row.item, row.batch]);
        uses.set(key, [...(uses.get(key) ?? []), row]);
      }
      for (const [key, rows] of uses) {
        const through = (day: string) => rows.filter(({ date, row, reverses }) => date <= day && reverses === null && !reversed.has(row)).reduce((sum, { quantity }) => sum - parseDecimal(quantity)!, 0n);
        const back = rows.filter(({ reason, reverses, row }) => reason === 'brought back' && reverses === null && !reversed.has(row));
        for (const { date } of back) met[rows.some((one) => one.date === date && one.reason === 'used in making') ? 'backOnTheDay' : 'backLater']++;
        if (rows.some(({ reverses }) => reverses !== null)) met.reversed++;
        expect(rows.filter(({ date }) => through(date) < 0n), `seed ${seed}, ${key} came back before it had left`).toEqual([]);
        if (through('9999') !== 0n) continue;
        // Rule 77: on a day on which goods go back, what comes in at the average does so at another one than the rest leaves at.
        const wentBack = model.costs.wentBack().filter(({ item }) => item === rows[0].item).map(({ date }) => date);
        if (rows.some((one) => wentBack.includes(one.date) && one.reverses === null && rows.some(({ date, row, reverses, reason }) => date === one.date && row !== one.row && (reverses === one.row || reason === 'brought back')))) continue;
        met.orders++;
        const cost = rows.reduce((sum, { row }) => sum - (worth.get(row) ?? 0n), 0n);
        const cents = cost < 0n ? -cost : cost;
        expect(cents <= BigInt(rows.length) * parseDecimal('0.01')!, `seed ${seed}, ${key} has cost ${formatDecimal(cost)}`).toBe(true);
      }
    }
    expect(Object.entries(met).filter(([, times]) => times < 10)).toEqual([]);
  });

  it('hold nothing that is refused when refusals are off', () => {
    for (const seed of SEEDS) {
      const { steps, answers } = retell({ seed, kinds: { refusals: false } });
      expect(steps.length).toBeGreaterThanOrEqual(200);
      expect(answers.filter((answer) => !answer.ok)).toEqual([]);
    }
    for (const makeMissing of [false, true]) {
      const { answers } = retell({ seed: 1, trade: true, requests: makeMissing, workOrderReservations: true, makeMissing, kinds: { refusals: false } });
      expect(answers.filter((answer) => !answer.ok)).toEqual([]);
    }
  });

  it('hold only the kinds that are switched on', () => {
    const off = Object.fromEntries(KINDS.map((kind) => [kind, false])) as Record<Kind, boolean>;
    const none = Object.fromEntries(MAKING_KINDS.map((kind) => [kind, false]));
    const doneBy = (making: StoryOptions['making'], kinds = {}) =>
      new Set(SEEDS.slice(0, 10).flatMap((seed) => retell({ seed, kinds: { ...off, receipt: true, ...kinds }, making }).steps.map((step) => step.do)));
    const onlyOrders = doneBy(none);
    expect(onlyOrders).toContain('release work order');
    for (const step of ['save bill', 'reopen work order', 'issue materials', 'return materials', 'save material issue', 'save report', 'report work', 'reverse made'] as const) {
      expect(onlyOrders).not.toContain(step);
    }
    expect(doneBy({ ...none, reports: true })).toContain('report work');
    expect(doneBy({ ...none, reports: true }, { reversal: true })).toContain('reverse made');
    for (const seed of SEEDS.slice(0, 10)) {
      const { model } = retell({ seed, making: { 'report anyway': false }, kinds: { reversal: false }, trade: undefined });
      expect(model.making.reports().filter((id) => model.making.reportOf(id).anyway)).toEqual([]);
    }
  });
});
