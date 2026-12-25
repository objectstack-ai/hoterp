import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day, UNITS } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { runStockroom } from '../movements/stockroom';

// Rule 204 of docs/stages/06-quality/design.md: goods that wait or are held are nobody's, also when many ask at the same moment.
describe('goods that wait or are held, on PostgreSQL', () => {
  let room: Awaited<ReturnType<typeof runStockroom>>;
  let clerks: User[];
  beforeAll(async () => {
    room = await runStockroom('test/posting/objectstack.config.ts');
    clerks = await room.app.users(40, 'erp_stock_clerk');
  });
  afterAll(() => room?.close());

  /** What an action of this part hands the posting routine for DESK in MAIN. */
  const probe = async (by: User, row: { quantity: number; waiting?: number; held?: number }) => {
    const { id } = await room.create(by, 'erp_stock_movement', { movement_type: 'issue', reason: 'sale', from_warehouse: room.idOf('MAIN') });
    const posting = JSON.stringify({
      today: day(), date: day(),
      rows: [{
        item: room.idOf('DESK'), warehouse: room.idOf('MAIN'), batch: null, unit: UNITS.piece, date: day(), reason: 'purchase',
        source: { object: 'erp_stock_movement', record: id, line: id, line_number: 1, document_number: 'PROBE' }, ...row,
      }],
    });
    return () => by.action('erp_stock_movement', 'erp_probe_posting', { posting }, id);
  };
  const done = async (row: Parameters<typeof probe>[1]) => {
    const answer = await (await probe(clerks[0], row))();
    expect(answer.ok, answer.message).toBe(true);
  };
  const stock = async () => {
    const [row] = await room.rows('erp_stock_balance', { item: room.idOf('DESK') });
    return { on_hand: Number(row.on_hand), waiting: Number(row.waiting), held: Number(row.held), usable: Number(row.usable_here) };
  };
  const issues = () => Promise.all(clerks.map((by) => room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'DESK', quantity: 3 }] }, by)));
  /** The next round begins with nothing. */
  const allOut = async () => {
    const { on_hand, waiting, held } = await stock();
    if (on_hand) await done({ quantity: -on_hand, waiting: -waiting, held: -held });
  };

  it('forty people take 3 each of 50 of which 20 are held: 10 are posted, and the 20 stay (EX-06-108)', async () => {
    for (let round = 0; round < 5; round++) {
      await done({ quantity: 50, waiting: 50 });
      await done({ quantity: 0, waiting: -50, held: 20 });
      const drafts = await issues();
      const answers = await allAtOnce(clerks, (by, i) => room.post(drafts[i].id, by));
      expect(outcomes(answers), `round ${round}`).toEqual({ ok: 10, NOT_ENOUGH_STOCK: 30 });
      expect(await stock()).toEqual({ on_hand: 20, waiting: 0, held: 20, usable: 0 });
      await allOut();
    }
    await room.addsUp();
  }, 200_000);

  it('they ask while the inspection of these 50 is finished with 15 rejected (EX-06-109)', async () => {
    for (let round = 0; round < 5; round++) {
      await done({ quantity: 50, waiting: 50 });
      const drafts = await issues();
      const finish = await probe(clerks[0], { quantity: 0, waiting: -50, held: 15 });
      const [finished, ...answers] = await Promise.all([finish(), ...clerks.map((by, i) => room.post(drafts[i].id, by))]);
      expect(finished.ok, finished.message).toBe(true);
      const { ok: n = 0, NOT_ENOUGH_STOCK: refused = 0 } = outcomes(answers);
      expect(n + refused, JSON.stringify(outcomes(answers))).toBe(40);
      expect(n).toBeLessThanOrEqual(11);
      expect(await stock()).toEqual({ on_hand: 50 - 3 * n, waiting: 0, held: 15, usable: 35 - 3 * n });
      await allOut();
    }
    await room.addsUp();
  }, 200_000);

  // On hand stays the same meanwhile, so only these two numbers tell whoever takes goods that somebody was there.
  it.each(['held', 'waiting'] as const)('twelve people take 3 each of 50 while 20 of them become %s', async (put) => {
    for (let round = 0; round < 3; round++) {
      await done({ quantity: 50 });
      const some = clerks.slice(0, 12);
      const drafts = await Promise.all(some.map((by) => room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'DESK', quantity: 3 }] }, by)));
      const putAside = await probe(clerks[20], { quantity: 0, [put]: 20 });
      const [aside, ...answers] = await Promise.all([putAside(), ...drafts.map(({ id }, i) => room.post(id, some[i]))]);
      const { ok: n = 0, NOT_ENOUGH_STOCK: refused = 0 } = outcomes(answers);
      expect(n + refused, JSON.stringify(outcomes(answers))).toBe(12);
      const kept = aside.ok ? 20 : 0;
      expect(await stock(), `round ${round}: ${n} posted`).toEqual({ on_hand: 50 - 3 * n, waiting: 0, held: 0, [put]: kept, usable: 50 - 3 * n - kept });
      await allOut();
    }
    await room.addsUp();
  }, 200_000);
});
