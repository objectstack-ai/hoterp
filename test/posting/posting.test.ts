import { defineAction } from '@objectstack/spec/ui';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { POSTING_REFUSALS, postingBody } from '../../src/posting/posting';
import { refusals } from '../../src/posting/refusals';
import config from '../fixtures/config';
import { day, UNITS } from '../fixtures/stock-company';
import { openStockroom } from '../movements/stockroom';

/**
 * What the shared posting routine does for documents that stage 1 does not have: one that writes no ledger row, and one that takes goods
 * out of two warehouses. The probe hands the routine what such a document would.
 */
const Probe = defineAction({
  name: 'erp_probe_posting',
  label: 'Probe',
  objectName: 'erp_stock_movement',
  type: 'script',
  params: [{ name: 'posting', label: 'Posting', type: 'text' }],
  refusals: refusals(...POSTING_REFUSALS),
  body: postingBody(`await ctx.api.transaction(() => postRows({
    ...JSON.parse(input.posting), atPosting: async (posted_at) => { await ctx.api.object('erp_stock_movement').update({ id: ctx.recordId, note: posted_at }); },
  }), { require: true });`),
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
});
