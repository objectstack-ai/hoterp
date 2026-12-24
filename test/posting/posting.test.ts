import { defineAction } from '@objectstack/spec/ui';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POSTING_REFUSALS, postingBody } from '../../src/posting/posting';
import { refusals } from '../../src/posting/refusals';
import config from '../fixtures/config';
import { day, UNITS } from '../fixtures/stock-company';
import { openStockroom } from '../movements/stockroom';

/**
 * What the shared posting routine does for documents that stage 1 does not have: one that writes no ledger row, and one that takes goods
 * out of two warehouses, and one that takes up to a quantity, as a production report does. The probe hands the routine what such a document would.
 */
const Probe = defineAction({
  name: 'erp_probe_posting',
  label: 'Probe',
  objectName: 'erp_stock_movement',
  type: 'script',
  params: [{ name: 'posting', label: 'Posting', type: 'text' }],
  refusals: refusals(...POSTING_REFUSALS),
  body: postingBody(`
    let answer;
    const check = async (balances, taken) => { answer = { taken: taken.map(({ asked, taken, most }) => ({ asked, taken, most })) }; };
    const overtaken = await ctx.api.transaction(() => postRows({
      ...JSON.parse(input.posting), check, atPosting: async (posted_at) => { await ctx.api.object('erp_stock_movement').update({ id: ctx.recordId, note: posted_at }); },
    }), { require: true });
    return { ...answer, overtaken: overtaken.length };
  `),
});
const app = {
  ...config,
  objects: config.objects!.map((object) => (object.name === 'erp_stock_movement' ? { ...object, actions: [...object.actions!, Probe] } : object)),
  actions: [...config.actions!, Probe],
} as typeof config;

describe('The posting routine', () => {
  let room: Awaited<ReturnType<typeof openStockroom>>;
  beforeAll(async () => {
    room = await openStockroom(app);
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(() => room.addsUp());

  const probe = async (posting: Record<string, unknown>) => {
    const { id } = await room.draft({ type: 'issue', from: 'MAIN', lines: [] });
    return room.call('clerk', 'POST', `/actions/erp_stock_movement/erp_probe_posting/${id}`, {
      params: { posting: JSON.stringify({ today: day(), ...posting }) },
    });
  };
  const issueOf = (item: string, warehouse: string, quantity: number, date = day()) => ({
    item: room.idOf(item), warehouse: room.idOf(warehouse), batch: null, quantity: -quantity, unit: UNITS.piece, date, reason: 'sale',
    source: { object: 'erp_stock_movement', record: 'probe', line: 'probe', line_number: 1, document_number: 'PROBE' },
  });

  /** The whole sentence, with what it lists in the order of the item codes. */
  const sorted = (message?: string) => message?.replace(/: (.+)\.$/, (_, list) => `: ${list.split(/, (?=[A-Z])/).sort().join(', ')}.`);

  it('refuses a posting that does not say its date', async () => {
    expect(await probe({ rows: [] })).toMatchObject({ ok: false, status: 500 });
  });

  it('refuses a closed period also for a document without ledger rows (rule 13)', async () => {
    await room.closeThrough(day(-3));
    expect(await probe({ date: day(-3), rows: [] })).toMatchObject({
      ok: false, code: 'PERIOD_CLOSED',
      message: `Stock is closed through ${day(-3)}, so nothing dated ${day(-3)} is posted. Use a later date, or ask a stock manager to reopen the period.`,
    });
    expect(await probe({ date: day(-2), rows: [] })).toMatchObject({ ok: true });
  });

  it('answers the posting time of its rows, and one for a document without any', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    const time = async () => Date.parse((await room.rows('erp_stock_movement')).find(({ note }) => note)!.note);
    expect(await probe({ date: day(), rows: [issueOf('DESK', 'MAIN', 1)] })).toMatchObject({ ok: true });
    const [row] = await room.rows('erp_stock_ledger', { source_record: 'probe' });
    expect(await time()).toBe(Date.parse(row.posted_at));
    await room.empty();
    expect(await probe({ date: day(), rows: [] })).toMatchObject({ ok: true });
    expect(Date.now() - (await time())).toBeLessThan(60_000);
  });

  it('names the warehouse of every shortage', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    await room.receive('SHOP', [{ item: 'SCREW', quantity: 5 }]);
    const answer = await probe({ date: day(), rows: [issueOf('DESK', 'MAIN', 11), issueOf('SCREW', 'SHOP', 7)] });
    expect(answer).toMatchObject({ ok: false, code: 'NOT_ENOUGH_STOCK' });
    // The shortages are in the order of the ids of their balances.
    expect(sorted(answer.message)).toBe('Not enough stock: DESK (11 asked, 10 on hand) in MAIN, SCREW (7 asked, 5 on hand) in SHOP.');
  });

  it('names the warehouse of every shortage on a past day', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    await room.receive('SHOP', [{ item: 'SCREW', quantity: 5 }]);
    const answer = await probe({ date: day(-2), rows: [issueOf('DESK', 'MAIN', 3, day(-2)), issueOf('SCREW', 'SHOP', 4, day(-2))] });
    expect(answer).toMatchObject({ ok: false, code: 'NOT_ENOUGH_STOCK_THEN' });
    expect(sorted(answer.message)).toBe(
      `Not enough stock on past days: DESK (${day(-2)} would end with -3) in MAIN, SCREW (${day(-2)} would end with -4) in SHOP.`,
    );
  });

  describe('a row that takes up to its quantity (rule 116 of stage 4)', () => {
    const upTo = (...row: Parameters<typeof issueOf>) => ({ ...issueOf(...row), reason: 'used_in_making', up_to: true });
    const seed = (object: string, values: Record<string, unknown>) => room.stack.seed(object, [values]);

    it('takes all of it, or what is on hand, and says how much that is', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }, { item: 'SCREW', quantity: 5 }]);
      expect(await probe({ date: day(), rows: [upTo('DESK', 'MAIN', 4), upTo('SCREW', 'MAIN', 7)] })).toMatchObject({
        ok: true, data: { taken: [{ asked: 4, taken: 4, most: 10 }, { asked: 7, taken: 5, most: 5 }] },
      });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 6 });
      expect((await room.quantities()).sort((a, b) => a - b)).toEqual([-5, -4, 5, 10]);
    });

    it('takes nothing where nothing is or ever was, and writes no ledger row for it', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 1 }]);
      await room.issue('MAIN', [{ item: 'DESK', quantity: 1 }]);
      expect(await probe({ date: day(), rows: [upTo('DESK', 'MAIN', 4), upTo('LEG', 'SHOP', 2)] })).toMatchObject({
        ok: true, data: { taken: [{ asked: 4, taken: 0, most: 0 }, { asked: 2, taken: 0, most: 0 }] },
      });
      expect(await room.quantities()).toEqual([1, -1]);
    });

    it('rows of one item and warehouse share what is there in their order', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
      expect(await probe({ date: day(), rows: [upTo('DESK', 'MAIN', 7), upTo('DESK', 'MAIN', 7), upTo('DESK', 'MAIN', 1)] })).toMatchObject({
        ok: true, data: { taken: [{ taken: 7, most: 10 }, { taken: 3, most: 10 }, { taken: 0, most: 10 }] },
      });
      expect(await room.onHand()).toEqual({});
    });

    it('beside a row that has to go in full, it takes what that one leaves', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
      expect(await probe({ date: day(), rows: [upTo('DESK', 'MAIN', 7), issueOf('DESK', 'MAIN', 6)] })).toMatchObject({ ok: true, data: { taken: [{ taken: 4 }] } });
      expect(await room.onHand()).toEqual({});
    });

    it('takes no more than there is at the end of any day from its date on (rule 14)', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }], { date: day(-5) });
      await room.issue('MAIN', [{ item: 'DESK', quantity: 7 }], { date: day(-3) });
      await room.receive('MAIN', [{ item: 'DESK', quantity: 20 }]);
      expect(await probe({ date: day(-4), rows: [upTo('DESK', 'MAIN', 12, day(-4))] })).toMatchObject({ ok: true, data: { taken: [{ asked: 12, taken: 3, most: 3 }] } });
      expect(await room.stockOn(day(-3))).toEqual({ 'DESK MAIN': 0 });
      // Before anything was there.
      expect(await probe({ date: day(-6), rows: [upTo('DESK', 'MAIN', 1, day(-6))] })).toMatchObject({ ok: true, data: { taken: [{ taken: 0 }] } });
    });

    it('leaves what is reserved for others (rule 42)', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
      const [{ id: sales_order }] = await seed('erp_sales_order', { customer: room.idOf('NORTH'), currency: 'USD', status: 'confirmed' });
      await seed('erp_sales_order_line', { sales_order, item: room.idOf('DESK'), warehouse: room.idOf('MAIN'), quantity: 8, unit: UNITS.piece, base_unit: UNITS.piece, reserved_quantity: 8 });
      expect(await probe({ date: day(), rows: [upTo('DESK', 'MAIN', 5)] })).toMatchObject({ ok: true, data: { taken: [{ asked: 5, taken: 2, most: 2 }] } });
      expect(await probe({ date: day(), rows: [upTo('DESK', 'MAIN', 5)] })).toMatchObject({ ok: true, data: { taken: [{ taken: 0, most: 0 }] } });
    });

    it('is dated like every other row: not in a closed period', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }], { date: day(-9) });
      await room.closeThrough(day(-3));
      expect(await probe({ date: day(-3), rows: [upTo('DESK', 'MAIN', 1, day(-3))] })).toMatchObject({ ok: false, code: 'PERIOD_CLOSED' });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 10 });
    });

    it('is not for an item with batches, nor for what comes in', async () => {
      await room.batch('GLUE', 'L1');
      await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 5 }]);
      const glue = { ...upTo('GLUE', 'MAIN', 1), unit: UNITS.kilogram };
      expect(await probe({ date: day(), rows: [{ ...glue, batch: room.idOf('L1') }] })).toMatchObject({ ok: false, status: 500 });
      expect(await probe({ date: day(), rows: [glue] })).toMatchObject({ ok: false, code: 'ITEM_CHANGED' });
      expect(await probe({ date: day(), rows: [{ ...upTo('DESK', 'MAIN', 1), quantity: 1 }] })).toMatchObject({ ok: false, status: 500 });
      expect(await room.onHand()).toEqual({ 'GLUE L1 MAIN': 5 });
    });

    it('marks what was counted to be counted again, only where it has taken something (rule 22a)', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }], { date: day(-5) });
      const { id: count, count_number } = await room.create('clerk', 'erp_stock_count', { warehouse: room.idOf('MAIN') });
      const [balance] = await room.rows('erp_stock_balance');
      await room.stack.kernel.getService<any>('objectql').update('erp_stock_balance', { id: balance.id, last_counted_at: new Date().toISOString(), last_stocktake: count }, { context: { isSystem: true } });
      expect(await probe({ date: day(-1), rows: [upTo('LEG', 'MAIN', 3, day(-1))] })).toMatchObject({ ok: true, data: { overtaken: 0 } });
      expect(await room.toCountAgain()).toEqual({});
      expect(await probe({ date: day(-1), rows: [upTo('DESK', 'MAIN', 3, day(-1))] })).toMatchObject({ ok: true, data: { overtaken: 1 } });
      expect(await room.toCountAgain()).toEqual({ 'DESK MAIN': count_number });
    });
  });
});
