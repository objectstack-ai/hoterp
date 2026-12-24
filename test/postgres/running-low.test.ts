import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { runOrderroom } from '../orders/orderroom';

/** Rule 47 of docs/stages/02/design.md on reorder levels, with several people at once. */
describe('Order on reorder levels with several people at once', () => {
  let room: Awaited<ReturnType<typeof runOrderroom>>;
  let buyers: User[];
  beforeAll(async () => {
    room = await runOrderroom();
    buyers = await room.app.users(10, 'erp_purchasing');
  });
  afterAll(() => room?.close());

  /** An item of its own for each story: MAIN holds 90 and MILL is the preferred supplier. Answers its code and its level. */
  let items = 0;
  const runningLow = async (minimum: number, target: number) => {
    const code = `SCREW-${++items}`;
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', decimals: 0, preferred_supplier: room.idOf('MILL') })).id);
    await room.receive('MAIN', [{ item: code, quantity: 90 }]);
    return { code, level: (await room.create('manager', 'erp_reorder_level', { item: room.idOf(code), warehouse: room.idOf('MAIN'), minimum, target })).id as string };
  };
  const order = (buyer: User, levels: string[]) => room.pressTicked('erp_reorder_level', 'erp_order_low_stock', levels, buyer);
  /** What purchase orders ask for of an item, line by line. */
  const askedFor = async (code: string) => (await room.rows('erp_purchase_order_line', { item: room.idOf(code) })).map(({ quantity }) => Number(quantity)).sort((a, b) => a - b);

  it('EX-02-98 two buyers press Order, and so do ten', async () => {
    for (const many of [2, 2, 2, 10, 10, 10]) {
      const { code, level } = await runningLow(100, 400);
      const answers = await allAtOnce(buyers.slice(0, many), (buyer) => order(buyer, [level]));
      expect(outcomes(answers)).toEqual({ ok: 1, NOTHING_TO_ORDER: many - 1 });
      expect(await askedFor(code)).toEqual([310]);
      const { order: number } = answers.find(({ ok }) => ok)!.data.made[0];
      for (const { ok, message } of answers) if (!ok) expect(message).toBe(`These drafts already ask for ${code} @ MAIN: ${number}.\nNothing was ordered.`);
    }
  });

  it('two buyers who ticked the same levels in opposite order do not block each other', async () => {
    const levels = await Promise.all(Array.from({ length: 12 }, () => runningLow(100, 400)));
    const ids = levels.map(({ level }) => level);
    expect(outcomes(await allAtOnce(buyers, (buyer, i) => order(buyer, i % 2 ? ids : [...ids].reverse())))).toEqual({ ok: 1, NOTHING_TO_ORDER: 9 });
    for (const { code } of levels) expect(await askedFor(code)).toEqual([310]);
  });

  it('what a draft asks for is not ordered again while somebody confirms it', async () => {
    for (let round = 0; round < 15; round++) {
      const { code, level } = await runningLow(200, 400);
      const { id } = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: code, quantity: 310 }] });
      const [confirmed, ordered] = await allAtOnce(buyers.slice(0, 2), async (buyer, i) => {
        if (i) await new Promise((done) => setTimeout(done, round * 8)); // Confirm takes about 100 ms, so some press while it writes
        return i ? order(buyer, [level]) : room.press('erp_purchase_order', 'erp_confirm_purchase_order', id, buyer);
      });
      expect(confirmed).toMatchObject({ ok: true });
      expect(ordered, `round ${round}`).toMatchObject({ ok: false, code: 'NOTHING_TO_ORDER' });
      expect(await askedFor(code)).toEqual([310]);
    }
  });
});
