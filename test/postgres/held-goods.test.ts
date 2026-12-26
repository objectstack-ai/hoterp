import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { runHeldRoom } from '../quality/held-room';

/** Rules 212 to 214 and 216 of docs/stages/06-quality/design.md, with several people at once. */
describe('Held goods with several people at once', () => {
  let room: Awaited<ReturnType<typeof runHeldRoom>>;
  let deciders: User[];
  let clerks: User[];
  beforeAll(async () => {
    room = await runHeldRoom();
    [deciders, clerks] = await Promise.all([room.app.users(20, 'erp_quality_manager'), room.app.users(40, 'erp_stock_clerk')]);
  });
  afterAll(() => room?.close());
  afterEach(async () => {
    await room.ordersAddUp();
    await room.addsUp();
    await room.heldAddsUp();
  });

  /** Goods of their own for each round, so that it starts with empty stock. */
  let made = 0;
  const newItem = async (inspected = true) => {
    const code = `HELD-${++made}`;
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', decimals: 0 })).id);
    if (inspected) expect(await room.call('qualityManager', 'PATCH', `/data/erp_item/${room.idOf(code)}`, { inspect_when_received: room.idOf('LOOK') })).toMatchObject({ ok: true });
    return code;
  };
  /** A receipt without an order, finished with some of it rejected. */
  const inspected = async (quantity: number, rejected: number) => {
    const item = await newItem();
    const receipt = await room.receipt(item, quantity);
    return { item, receipt, ...(await room.finishedOf(receipt.lines[0], rejected)) };
  };
  const reverse = (id: string, by: User | 'manager' = 'manager') => room.press('erp_stock_movement', 'erp_reverse_movement', id, by);
  const stock = async (item: string) => {
    const { on_hand, waiting, held, usable } = await room.at(item);
    return { on_hand, waiting, held, usable };
  };

  it('twenty people scrap 3 each of 20: 6 succeed (EX-06-127)', async () => {
    const { item, hold } = await inspected(20, 20);
    expect(outcomes(await allAtOnce(deciders, (by) => room.decide(hold, 'scrap', 3, {}, by)))).toEqual({ ok: 6, HOLD_HAS_LESS: 14 });
    expect(await stock(item)).toEqual({ on_hand: 2, waiting: 0, held: 2, usable: 0 });
    expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 2 });
    expect(await room.decisionsOn(hold)).toHaveLength(6);
  });

  it('a return that names a hold is posted while the hold is decided otherwise: one of the two finds less', async () => {
    for (const [round, otherwise] of (['scrap', 'good', 'use', 'again', 'scrap', 'good', 'use', 'again'] as const).entries()) {
      const { item, hold } = await inspected(20, 8);
      const draft = await room.decide(hold, 'back', 6);
      const [posted, decided] = await Promise.all([room.post(draft.data.id, clerks[round]), room.decide(hold, otherwise, 5, { note: 'As good as new' }, deciders[round])]);
      const kept = posted.ok ? 6 : 5;
      expect([posted.ok, decided.ok].filter(Boolean), `${otherwise}: ${posted.message} ${decided.message}`).toHaveLength(1);
      expect(posted.ok ? decided.code : posted.code).toBe(posted.ok ? 'HOLD_HAS_LESS' : 'HELD_GOODS_GONE');
      expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 8 - kept });
      expect((await stock(item)).held).toBe(8 - kept);
      await room.heldAddsUp();
    }
  }, 120_000);

  it('forty people issue and deliver the same goods while it is decided about what is held of them, and get nothing of that', async () => {
    for (let round = 0; round < 4; round++) {
      const { item, hold } = await inspected(80, 30);
      const order = await room.confirmed('sales', { with: 'NORTH', reserve_stock: 'by_hand', lines: [{ item, quantity: 60 }] });
      const issues = await Promise.all(clerks.slice(0, 20).map((by) => room.draft({ type: 'issue', from: 'MAIN', lines: [{ item, quantity: 3 }] }, by)));
      const deliveries = await Promise.all(clerks.slice(20).map((by) => room.draftGoods('sales', { with: 'NORTH', lines: [{ for: order.lines[0], quantity: 3 }] }, by)));
      const back = await room.decide(hold, 'back', 6);
      const decisions = Promise.all([
        room.decide(hold, 'good', 5, {}, deciders[0]), room.decide(hold, 'scrap', 4, {}, deciders[1]), room.decide(hold, 'use', 1, { note: 'Good enough' }, deciders[2]),
        room.decide(hold, 'again', 2, {}, deciders[3]), room.post(back.data.id, 'manager'),
      ]);
      const taken = await allAtOnce(clerks, (by, i) => (i < 20 ? room.post(issues[i].id, by) : room.postGoods('sales', deliveries[i - 20], by)));
      for (const answer of await decisions) expect(answer.ok, answer.message).toBe(true);
      const { ok: n = 0, NOT_ENOUGH_STOCK: refused = 0 } = outcomes(taken);
      expect(n + refused, JSON.stringify(outcomes(taken))).toBe(40);
      // 50 were usable, and 6 more are after the decisions.
      expect(n).toBeGreaterThanOrEqual(16);
      expect(n).toBeLessThanOrEqual(18);
      expect(await stock(item), `round ${round}`).toEqual({ on_hand: 70 - 3 * n, waiting: 2, held: 12, usable: 56 - 3 * n });
      expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 12, not_ok: 25 });
    }
  }, 240_000);

  it('ten people put aside 3 each of 20 while ten others issue 3 each: together they get what is usable', async () => {
    for (let round = 0; round < 3; round++) {
      const item = await newItem(false);
      await room.holds(item, 20);
      const some = clerks.slice(0, 20);
      const drafts = await Promise.all(some.map((by) => room.draft({ type: 'issue', from: 'MAIN', lines: [{ item, quantity: 3 }] }, by)));
      const answers = await allAtOnce(some, (by, i) => (i % 2 ? room.hold(item, 3, { by }) : room.post(drafts[i].id, by)));
      const [issued, held] = [0, 1].map((side) => answers.filter(({ ok }, i) => ok && i % 2 === side).length);
      expect(outcomes(answers), `round ${round}`).toEqual({ ok: 6, NOT_ENOUGH_STOCK: 14 });
      expect(await stock(item)).toEqual({ on_hand: 20 - 3 * issued, waiting: 0, held: 3 * held, usable: 2 });
    }
  }, 120_000);

  it('a receipt is reversed while its inspection is finished with 4 rejected: nothing is left (EX-06-139)', async () => {
    for (let round = 0; round < 10; round++) {
      const item = await newItem();
      const receipt = await room.receipt(item, 10);
      const [{ id }] = await room.inspections({ source_record: receipt.id });
      expect(await room.start(id)).toMatchObject({ ok: true });
      const [reversed, finished] = await Promise.all([reverse(receipt.id), room.finish(id, { rejected: 4, reason: 'material' }, deciders[round])]);
      expect(reversed.ok, reversed.message).toBe(true);
      if (!finished.ok) expect(['INSPECTION_CLOSED', 'DOCUMENT_BUSY'], finished.message).toContain(finished.code);
      expect(await stock(item)).toEqual({ on_hand: 0, waiting: 0, held: 0, usable: 0 });
      expect((await room.one(id)).status).toBe(finished.ok ? 'done' : 'cancelled');
      for (const { status } of await room.rows('erp_hold', { source_record: receipt.id })) expect(status).toBe('cancelled');
      await room.heldAddsUp();
    }
  }, 120_000);

  it('a receipt is reversed while eight people split its inspection: every part is cancelled, and nothing waits', async () => {
    for (let round = 0; round < 6; round++) {
      const item = await newItem();
      const receipt = await room.receipt(item, 100);
      const [{ id }] = await room.inspections({ source_record: receipt.id });
      const [reversed, ...split] = await Promise.all([reverse(receipt.id), ...deciders.slice(0, 8).map((by) => room.split(id, 10, by))]);
      expect(reversed.ok, reversed.message).toBe(true);
      const { ok: parts = 0, INSPECTION_CLOSED: _, DOCUMENT_BUSY: __, ...others } = outcomes(split);
      expect(others).toEqual({});
      const inspections = await room.inspections({ source_record: receipt.id });
      expect(inspections).toHaveLength(1 + parts);
      expect(inspections.every(({ status }) => status === 'cancelled')).toBe(true);
      expect(await stock(item)).toEqual({ on_hand: 0, waiting: 0, held: 0, usable: 0 });
    }
  }, 120_000);

  it('a receipt is reversed while some of its held goods are scrapped: one of the two is refused', async () => {
    for (let round = 0; round < 10; round++) {
      const { item, receipt, hold } = await inspected(10, 4);
      const [reversed, scrapped] = await Promise.all([reverse(receipt.id), room.decide(hold, 'scrap', 3, {}, deciders[round])]);
      expect([reversed.ok, scrapped.ok].filter(Boolean), `${reversed.message} ${scrapped.message}`).toHaveLength(1);
      expect(scrapped.ok ? reversed.code : scrapped.code).toBe(scrapped.ok ? 'HELD_GOODS_TAKEN' : 'HOLD_CLOSED');
      expect(await stock(item)).toEqual(scrapped.ok ? { on_hand: 7, waiting: 0, held: 1, usable: 6 } : { on_hand: 0, waiting: 0, held: 0, usable: 0 });
    }
  }, 120_000);

  it('what was scrapped is reversed, the rest decided and new goods put aside, all at once and on the same shelf: nobody waits for ever', async () => {
    for (let round = 0; round < 5; round++) {
      const { item, hold } = await inspected(100, 40);
      const scraps = await Promise.all(deciders.slice(0, 6).map((by) => room.decide(hold, 'scrap', 2, {}, by)));
      const answers = await Promise.all([
        ...scraps.map(({ data }) => reverse(data.id)),
        ...deciders.slice(6, 14).map((by, i) => room.decide(hold, i % 2 ? 'good' : 'scrap', 2, {}, by)),
        ...clerks.slice(0, 8).map((by) => room.hold(item, 2, { by })),
      ]);
      expect(outcomes(answers), answers.map(({ message }) => message).join('\n')).toEqual({ ok: 22 });
      expect(await room.heldAs(hold)).toMatchObject({ left: 24, not_ok: 32 });
      expect(await stock(item)).toEqual({ on_hand: 92, waiting: 0, held: 40, usable: 52 });
    }
  }, 240_000);
});
