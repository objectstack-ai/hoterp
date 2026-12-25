import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../kit/app';
import { outcomes } from '../kit/concurrency';
import { runHeldRoom } from '../quality/held-room';

/** The last paragraph of rule 213 of docs/stages/06-quality/design.md, with several people at once. */
describe('Returns of a receipt while something of it waits or is held, with several people at once', () => {
  let room: Awaited<ReturnType<typeof runHeldRoom>>;
  let deciders: User[];
  let clerks: User[];
  beforeAll(async () => {
    room = await runHeldRoom();
    [deciders, clerks] = await Promise.all([room.app.users(8, 'erp_quality_manager'), room.app.users(8, 'erp_stock_clerk')]);
  });
  afterAll(() => room?.close());
  afterEach(async () => {
    await room.ordersAddUp();
    await room.addsUp();
    await room.heldAddsUp();
  });

  /** Goods of their own for each round. */
  let made = 0;
  const newItem = async () => {
    const code = `BACK-${++made}`;
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', decimals: 0 })).id);
    expect(await room.call('qualityManager', 'PATCH', `/data/erp_item/${room.idOf(code)}`, { inspect_when_received: room.idOf('LOOK') })).toMatchObject({ ok: true });
    return code;
  };
  const stock = async (item: string) => {
    const { on_hand, waiting, held, usable } = await room.at(item);
    return { on_hand, waiting, held, usable };
  };
  /** A receipt of 100 for an order, of which 60 are accepted and 40 wait, beside 200 others of the same item. */
  const partlyInspected = async () => {
    const item = await newItem();
    await room.holds(item, 200);
    const order = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item, quantity: 100 }] });
    const receipt = await room.received({ with: 'BOARDMILL', lines: [{ for: order.lines[0], quantity: 100 }] });
    const [{ id: all }] = await room.inspections({ source_record: receipt.id });
    expect(await room.split(all, 40)).toMatchObject({ ok: true });
    await room.finished(all);
    const [{ id: waits }] = await room.inspections({ source_record: receipt.id, status: 'open' });
    expect(await room.start(waits)).toMatchObject({ ok: true });
    /** A draft return of that receipt line, raised by hand. It names no hold. */
    const draftOf = (quantity: number, by: User) => room.draftReturn('purchase', receipt, { lines: [{ of: receipt.lines[0], quantity }] }, by);
    return { item, receipt, line: order.lines[0], waits, draftOf };
  };
  const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

  it('a hold is made while returns of the same receipt line are posted: what is held is never sent back as something else (rule 213)', async () => {
    const seen = new Set<boolean>();
    for (let round = 0; round < 6; round++) {
      const { item, line, waits, draftOf } = await partlyInspected();
      const some = clerks.slice(0, 4);
      // 92 are right as soon as 8 are held, and too many while 40 wait. 93 are always too many.
      const drafts = await Promise.all(some.map((by, i) => draftOf(i % 2 ? 92 : 93, by)));
      // The first two rounds leave no doubt who comes first, also on a busy machine; in the others it is close.
      const [finish, post] = round < 2 ? [round * 2000, (1 - round) * 2000] : [(round % 3) * 40, (round % 4) * 40];
      const [finished, ...posted] = await Promise.all([
        later(finish).then(() => room.finish(waits, { rejected: 8, reason: 'material' }, deciders[round])),
        ...drafts.map((draft, i) => later(post + (i >> 1) * 30).then(() => room.postGoods('purchase', draft, some[i]))),
      ]);
      expect(finished.ok, finished.message).toBe(true);
      const { ok = 0, GOES_BACK_FROM_HOLD: refused = 0 } = outcomes(posted);
      expect(ok + refused, JSON.stringify(outcomes(posted))).toBe(4);
      expect(ok).toBeLessThanOrEqual(1);
      expect(posted.filter(({ ok }, i) => ok && i % 2 === 0)).toEqual([]);
      expect((await room.line('purchase', line)).returned).toBe(92 * ok);
      expect(await stock(item)).toEqual({ on_hand: 300 - 92 * ok, waiting: 0, held: 8, usable: 292 - 92 * ok });
      seen.add(ok === 1);
    }
    expect(seen.size, 'the hold came first now and then, and now and then the returns').toBe(2);
  }, 240_000);

  // A piece that goes from its hold to a new inspection is never missed between the two, or one that is not good would go back as a good one.
  it('held goods go to a new inspection one by one while somebody tries to return one more than the good ones: never', async () => {
    for (let round = 0; round < 4; round++) {
      const { item, line, waits, draftOf } = await partlyInspected();
      const { data: { hold_id: hold } } = await room.finish(waits, { rejected: 32, reason: 'material' }, deciders[0]);
      const some = clerks.slice(0, 4);
      const drafts = await Promise.all(some.map((by) => draftOf(69, by)));
      let deciding = true;
      const [posted] = await Promise.all([
        Promise.all(drafts.map(async (draft, i) => {
          const answers = [];
          while (deciding) answers.push(await room.postGoods('purchase', draft, some[i]));
          return answers;
        })),
        Promise.all(deciders.map(async (by) => {
          for (let n = 0; n < 4; n++) expect(await room.decide(hold as string, 'again', 1, {}, by)).toMatchObject({ ok: true });
        })).finally(() => (deciding = false)),
      ]);
      expect(Object.keys(outcomes(posted.flat()))).toEqual(['GOES_BACK_FROM_HOLD']);
      expect((await room.line('purchase', line)).returned).toBe(0);
      expect(await stock(item)).toEqual({ on_hand: 300, waiting: 32, held: 0, usable: 268 });
    }
  }, 240_000);

  it('the good ones and the held ones of a receipt line go back at once, each on a return of their own', async () => {
    for (let round = 0; round < 3; round++) {
      const { item, line, waits, draftOf } = await partlyInspected();
      const { data: { hold_id: hold } } = await room.finish(waits, { rejected: 8, reason: 'material' }, deciders[0]);
      const back = await room.decide(hold as string, 'back');
      const drafts = await Promise.all([0, 1, 2, 3].map((i) => draftOf(92, clerks[i])));
      const [held, ...good] = await Promise.all([room.postGoods('purchase', back.data, clerks[4]), ...drafts.map((draft, i) => room.postGoods('purchase', draft, clerks[i]))]);
      expect(held.ok, held.message).toBe(true);
      expect(good.filter(({ ok }) => ok), JSON.stringify(outcomes(good))).toHaveLength(1);
      expect(await room.line('purchase', line)).toMatchObject({ delivered: 100, returned: 100 });
      expect(await stock(item)).toEqual({ on_hand: 200, waiting: 0, held: 0, usable: 200 });
    }
    expect(room.app.serverLog()).not.toMatch(/deadlock/i);
  }, 240_000);
});
