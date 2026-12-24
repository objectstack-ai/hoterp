import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Answer, User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { runReturns } from '../orders/returns/acts';

/** Rules 38, 40, 42 and 45 of docs/stages/02/design.md, with several people at once. */
describe('Returns with several people at once', () => {
  let room: Awaited<ReturnType<typeof runReturns>>;
  let managers: User[];
  let sellers: User[];
  beforeAll(async () => {
    room = await runReturns();
    [managers, sellers] = await Promise.all([room.app.users(20, 'erp_stock_manager'), room.app.users(4, 'erp_sales')]);
  });
  afterAll(() => room?.close());
  afterEach(async () => {
    await room.ordersAddUp();
    await room.addsUp();
  });

  /** Items of their own for each story, so that it starts with empty stock. */
  let made = 0;
  const newItem = async (inMain = 0) => {
    const code = `BACK-${++made}`;
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', decimals: 0 })).id);
    if (inMain) await room.receive('MAIN', [{ item: code, quantity: inMain }]);
    return code;
  };
  const onHand = async (item: string) => (await room.onHand())[`${item} MAIN`] ?? 0;
  /** An order of NORTH that is confirmed and delivered. */
  const delivered = async (item: string, quantity: number) => {
    const order = await room.sold(quantity, { lines: [{ item, quantity }] });
    return { order, delivery: await room.delivered({ with: 'NORTH', lines: [{ for: order.line, quantity }] }) };
  };

  it('ten returns at once of one delivery never bring back more than it moved', async () => {
    for (let round = 0; round < 5; round++) {
      const desk = await newItem(10);
      const { order, delivery } = await delivered(desk, 10);
      const ten = managers.slice(0, 10);
      const drafts = await Promise.all(ten.map((by, i) => room.draftReturn('sales', delivery, room.some(delivery, 3, i % 2 === 1), by)));
      expect(outcomes(await allAtOnce(ten, (by, i) => room.postGoods('sales', drafts[i], by)))).toEqual({ ok: 3, MORE_THAN_MOVED: 7 });
      expect(await room.line('sales', order.line)).toMatchObject({ delivered: 10, returned: 9 });
      expect(await onHand(desk)).toBe(9);
    }
  });

  it('ten returns at once of one receipt never send back more than it moved', async () => {
    const desk = await newItem(100);
    const { lines: [bought] } = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: desk, quantity: 10 }] });
    const receipt = await room.received({ with: 'MILL', lines: [{ for: bought, quantity: 10 }] });
    const ten = managers.slice(0, 10);
    const drafts = await Promise.all(ten.map((by) => room.draftReturn('purchase', receipt, room.some(receipt, 3), by)));
    expect(outcomes(await allAtOnce(ten, (by, i) => room.postGoods('purchase', drafts[i], by)))).toEqual({ ok: 3, MORE_THAN_MOVED: 7 });
    expect(await room.line('purchase', bought)).toMatchObject({ delivered: 10, returned: 9 });
    expect(await onHand(desk)).toBe(101);
  });

  it('a return and the reversal of what it returns: one of them is refused, whoever comes first', async () => {
    const seen = new Set<string>();
    const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
    for (let round = 0; round < 12; round++) {
      const desk = await newItem(5);
      const { order, delivery } = await delivered(desk, 5);
      const back = await room.draftReturn('sales', delivery, room.some(delivery, 2), managers[0]);
      // The first two rounds leave no doubt who comes first, also on a busy machine; in the others it is close.
      const [post, reverse] = round < 2 ? [round * 1500, (1 - round) * 1500] : [(round % 3) * 15, (round % 4) * 10];
      const [returned, reversed] = await Promise.all([
        later(post).then(() => room.postGoods('sales', back, managers[0])),
        later(reverse).then(() => room.reverseGoods('sales', delivery, {}, managers[1])),
      ]);
      expect([returned.ok, reversed.ok].filter(Boolean)).toHaveLength(1);
      if (returned.ok) expect(reversed).toMatchObject({ code: 'HAS_RETURN' });
      else expect(returned).toMatchObject({ code: 'NOTHING_TO_RETURN' });
      expect(await room.line('sales', order.line)).toMatchObject(returned.ok ? { delivered: 5, returned: 2 } : { delivered: 0, returned: 0 });
      expect(await onHand(desk)).toBe(returned.ok ? 2 : 5);
      seen.add(String(returned.ok));
    }
    expect(seen.size, 'both came first now and then').toBe(2);
  });

  it('returns, deliveries, a reversal and Confirm of the same goods in opposite order never deadlock', async () => {
    const goods = [await newItem(300), await newItem(300), await newItem(300)];
    const turned = <T>(list: T[], i: number) => (i % 2 ? [...list].reverse() : list);
    const lines = (i: number, quantity: number) => turned(goods, i).map((item) => ({ item, quantity }));
    for (let round = 0; round < 3; round++) {
      // Two orders and a purchase order for them, whose goods go back beside everything else.
      const orders = await Promise.all([0, 1].map((i) => room.confirmed('sales', { with: 'NORTH', lines: lines(i, 20) })));
      const all = (i: number, quantity: number) => orders[i].lines.map((line) => ({ for: line, quantity }));
      const sent = await Promise.all([0, 1].map((i) => room.delivered({ with: 'NORTH', lines: all(i, 6) }, managers[i])));
      const wrong = await room.delivered({ with: 'NORTH', lines: all(0, 1) }, 'manager');
      const received = await Promise.all([0, 1].map(async (i) => {
        const bought = await room.confirmed('purchase', { with: 'MILL', lines: lines(i, 4).map((line, l) => ({ ...line, sales_order_line: orders[i].lines[l] })) });
        return room.received({ with: 'MILL', lines: bought.lines.map((line) => ({ for: line, quantity: 4 })) }, managers[i]);
      }));
      const undone = await room.cameBack('purchase', received[0], { lines: received[0].lines.map((of) => ({ of, quantity: 1 })) }, managers[0]);
      const [back, deliveries, toSupplier, confirms] = await Promise.all([
        Promise.all([0, 1, 2, 3].map((n) => room.draftReturn('sales', sent[n % 2], { lines: sent[n % 2].lines.map((of) => ({ of, quantity: 1, replacement: n > 1 })) }, managers[n]))),
        Promise.all([0, 1, 2, 3].map((n) => room.draftGoods('sales', { with: 'NORTH', lines: turned([0, 1], n).flatMap((i) => all(i, 1)) }, managers[n + 4]))),
        Promise.all([0, 1].map((n) => room.draftReturn('purchase', received[n], { lines: received[n].lines.map((of) => ({ of, quantity: 1 })) }, managers[n + 8]))),
        Promise.all([0, 1, 2, 3].map((n) => room.draftOrder('sales', { with: 'SOUTH', lines: lines(n, 2) }, sellers[n]))),
      ]);
      const calls: (() => Promise<Answer>)[] = [
        ...back.map((one, i) => () => room.postGoods('sales', one, managers[i])),
        ...deliveries.map((one, i) => () => room.postGoods('sales', one, managers[i + 4])),
        ...toSupplier.map((one, i) => () => room.postGoods('purchase', one, managers[i + 8])),
        ...confirms.map((one, i) => () => room.act('sales', 'confirm', one, {}, sellers[i])),
        () => room.reverseGoods('sales', wrong, {}, managers[10]),
        () => room.reverseGoods('purchase', undone, {}, managers[11]),
      ];
      expect(outcomes(await Promise.all(calls.map((call) => call())))).toEqual({ ok: calls.length });
      for (const item of goods) expect(await room.free(item)).toBeGreaterThanOrEqual(0);
      for (const { lines: ids } of orders) for (const id of ids) expect(await room.line('sales', id)).toMatchObject({ delivered: 10, returned: 2, to_replace: 1 });
    }
    expect(room.app.serverLog()).not.toMatch(/deadlock/i);
  }, 180_000);

  it('one return that several people post and reverse is posted once and reversed once', async () => {
    const desk = await newItem(10);
    const { order, delivery } = await delivered(desk, 10);
    const draft = await room.draftReturn('sales', delivery, room.some(delivery, 4), managers[0]);
    expect(outcomes(await allAtOnce(managers.slice(0, 10), (by) => room.postGoods('sales', draft, by)))).toEqual({ ok: 1, ALREADY_POSTED: 9 });
    expect(await onHand(desk)).toBe(4);
    expect(outcomes(await allAtOnce(managers.slice(0, 10), (by) => room.reverseGoods('sales', draft, {}, by)))).toEqual({ ok: 1, ALREADY_REVERSED: 9 });
    expect(await room.line('sales', order.line)).toMatchObject({ delivered: 10, returned: 0, open: 0 });
    expect(await onHand(desk)).toBe(0);
  });
});
