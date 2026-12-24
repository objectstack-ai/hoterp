import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Answer, User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { runGoods } from '../orders/goods/acts';
import { day } from '../fixtures/stock-company';

/** Rules 33 to 35, 40, 42, 44 and 45 of docs/stages/02/design.md, with several people at once. */
describe('Receipts and deliveries with several people at once', () => {
  let room: Awaited<ReturnType<typeof runGoods>>;
  let managers: User[];
  let sellers: User[];
  beforeAll(async () => {
    room = await runGoods();
    [managers, sellers] = await Promise.all([room.app.users(20, 'erp_stock_manager'), room.app.users(20, 'erp_sales')]);
  });
  afterAll(() => room?.close());
  afterEach(async () => {
    await room.ordersAddUp();
    await room.addsUp();
  });

  /** Items of their own for each story, so that it starts with empty stock. */
  let made = 0;
  const newItem = async (inMain = 0, others: Record<string, unknown> = {}) => {
    const code = `RACED-${++made}`;
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', decimals: 0, ...others })).id);
    if (inMain) await room.receive('MAIN', [{ item: code, quantity: inMain }]);
    return code;
  };
  const newBatches = async (item: string, quantities: number[]) => {
    const batches: string[] = [];
    for (const [i, quantity] of quantities.entries()) {
      batches.push(`${item}-L${i + 1}`);
      await room.batch(item, batches[i], day(30));
      if (quantity) await room.receive('MAIN', [{ item, batch: batches[i], quantity }]);
    }
    return batches;
  };
  const onHand = async (item: string) => Object.entries(await room.onHand()).filter(([place]) => place.startsWith(`${item} `)).reduce((sum, [, quantity]) => sum + quantity, 0);
  const sold = (item: string, quantity: number, others = {}) => room.sold(quantity, { lines: [{ item, quantity }], ...others });
  const delivery = (lines: { for: string; quantity: number; batch?: string }[], by: User) => room.draftGoods('sales', { with: 'NORTH', lines }, by);
  const issue = (lines: { item: string; quantity: number; batch?: string }[], by: User) => room.draft({ type: 'issue', reason: 'own_use', from: 'MAIN', lines }, by);

  it('EX-02-10 Ten deliveries at once', async () => {
    for (let round = 0; round < 5; round++) {
      const desk = await newItem(50);
      const { line } = await sold(desk, 10);
      const ten = managers.slice(0, 10);
      const drafts = await Promise.all(ten.map((by) => delivery([{ for: line, quantity: 3 }], by)));
      expect(outcomes(await allAtOnce(ten, (by, i) => room.postGoods('sales', drafts[i], by)))).toEqual({ ok: 3, MORE_THAN_ORDERED: 7 });
      expect(await room.line('sales', line)).toMatchObject({ delivered: 9, open: 1, reserved: 1 });
      expect(await onHand(desk)).toBe(41);
    }
  });

  it('EX-02-17 Two batches at the same moment', async () => {
    for (let round = 0; round < 3; round++) {
      const glue = await newItem(0, { batch_tracked: true });
      const batches = await newBatches(glue, [10, 10]);
      await sold(glue, 15);
      const drafts = await Promise.all(managers.map((by, i) => issue([{ item: glue, batch: batches[i % 2], quantity: 5 }], by)));
      expect(outcomes(await allAtOnce(managers, (by, i) => room.post(drafts[i].id, by)))).toEqual({ ok: 1, RESERVED_FOR_OTHERS: 19 });
      expect(await onHand(glue)).toBe(15);
    }
  });

  it('EX-02-35 Reopened while a delivery is posted', async () => {
    const seen = new Set<string>();
    for (let round = 0; round < 12; round++) {
      const desk = await newItem(10);
      const order = await sold(desk, 5);
      const draft = await delivery([{ for: order.line, quantity: 5 }], managers[0]);
      const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
      // The first two rounds leave no doubt who comes first, also on a busy machine; in the others it is close.
      const [post, reopen] = round < 2 ? [round * 1500, (1 - round) * 1500] : [(round % 3) * 15, (round % 4) * 10];
      const [posted, reopened] = await Promise.all([
        later(post).then(() => room.postGoods('sales', draft, managers[0])),
        later(reopen).then(() => room.act('sales', 'reopen', order, {}, sellers[0])),
      ]);
      expect(reopened.ok).toBe(true);
      expect((await room.head('sales', order)).status).toBe('draft');
      if (!posted.ok) expect(posted).toMatchObject({ code: 'ORDER_NOT_READY' });
      const delivered = posted.ok ? 5 : 0;
      expect(await room.line('sales', order.line)).toMatchObject({ delivered, open: 5 - delivered, reserved: 5 - delivered });
      expect(await onHand(desk)).toBe(10 - delivered);
      seen.add(String(posted.ok));
    }
    expect(seen.size, 'both came first now and then').toBe(2);
  });

  it('EX-02-62 Two receipts for one order at once', async () => {
    for (let round = 0; round < 5; round++) {
      const glue = await newItem(0, { batch_tracked: true });
      const batches = await newBatches(glue, [0, 0]);
      const { line } = await sold(glue, 6, { with: 'SOUTH' });
      const drafts = await Promise.all([0, 1].map(async (i) => {
        const bought = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: glue, quantity: 5, sales_order_line: line }] });
        return room.draftGoods('purchase', { with: 'MILL', lines: [{ for: bought.lines[0], quantity: 5, batch: batches[i] }] }, managers[i]);
      }));
      expect(outcomes(await allAtOnce(managers.slice(0, 2), (by, i) => room.postGoods('purchase', drafts[i], by)))).toEqual({ ok: 2 });
      expect(await room.line('sales', line)).toMatchObject({ reserved: 6 });
      expect(await room.free(glue)).toBe(4);
    }
  });

  // It checks the outcome. It does not show that Post holds the lock row of the warehouse (`locksOf`): without it these rounds come out the same.
  it('EX-02-83 A receipt for one order while another is confirmed', async () => {
    for (let round = 0; round < 8; round++) {
      const glue = await newItem(0, { batch_tracked: true });
      const batches = await newBatches(glue, [6, 0]);
      const north = await sold(glue, 10, { reserve_stock: 'by_hand' });
      const bought = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: glue, quantity: 10, sales_order_line: north.line }] });
      const receipt = await room.draftGoods('purchase', { with: 'MILL', lines: [{ for: bought.lines[0], quantity: 10, batch: batches[1] }] }, managers[0]);
      const south = await room.draftOrder('sales', { with: 'SOUTH', lines: [{ item: glue, quantity: 12 }] });
      const answers = await Promise.all([room.postGoods('purchase', receipt, managers[0]), room.act('sales', 'confirm', south, {}, sellers[0])]);
      expect(outcomes(answers)).toEqual({ ok: 2 });
      expect(await room.line('sales', north.line)).toMatchObject({ reserved: 10 });
      expect(await room.line('sales', south.lines[0])).toMatchObject({ reserved: 6 });
      expect(await room.free(glue)).toBe(0);
    }
  });

  it('deliveries, issues, Confirm, receipts and Reverse of the same goods in opposite order never deadlock, and never leave more reserved than there is', async () => {
    const [desk, lamp] = [await newItem(300), await newItem(300)];
    const glue = await newItem(0, { batch_tracked: true });
    const [batch] = await newBatches(glue, [300]);
    const goods = [desk, lamp, glue];
    const turned = <T>(list: T[], i: number) => (i % 2 ? [...list].reverse() : list);
    const batchOf = (item: string) => (item === glue ? { batch } : {});
    for (let round = 0; round < 3; round++) {
      const ten = Array.from({ length: 8 }, (_, i) => i);
      const lines = (i: number, quantity: number) => turned(goods, i).map((item) => ({ item, quantity }));
      // Two orders for every four deliveries, so that these meet at the orders as well as at the goods.
      const orders = await Promise.all([0, 1].map((i) => room.confirmed('sales', { with: 'NORTH', lines: lines(i, 12) })));
      const lineOf = (order: { lines: string[] }, i: number, item: string) => order.lines[turned(goods, i).indexOf(item)];
      const [deliveries, issues, drafts, receipts, sent] = await Promise.all([
        Promise.all(ten.map((n) => delivery(turned([0, 1], n).flatMap((i) => lines(n, 1).map(({ item }) => ({ for: lineOf(orders[i], i, item), quantity: 1, ...batchOf(item) }))), managers[n]))),
        Promise.all(ten.map((n) => issue(lines(n, 1).map((line) => ({ ...line, ...batchOf(line.item) })), managers[n]))),
        Promise.all(ten.map((n) => room.draftOrder('sales', { with: 'NORTH', lines: lines(n, 2) }, sellers[n]))),
        Promise.all([0, 1].map(async (i) => {
          const bought = await room.confirmed('purchase', { with: 'MILL', lines: lines(i, 2).map((line) => ({ ...line, sales_order_line: lineOf(orders[i], i, line.item) })) });
          return room.draftGoods('purchase', { with: 'MILL', lines: lines(i, 2).map(({ item, quantity }, l) => ({ for: bought.lines[l], quantity, ...batchOf(item) })) }, managers[i]);
        })),
        room.delivered({ with: 'NORTH', lines: goods.map((item) => ({ for: lineOf(orders[0], 0, item), quantity: 1, ...batchOf(item) })) }, 'manager'),
      ]);
      const calls: (() => Promise<Answer>)[] = [
        ...deliveries.map((one, i) => () => room.postGoods('sales', one, managers[i])),
        ...issues.map((one, i) => () => room.post(one.id, managers[i + 8])),
        ...drafts.map((one, i) => () => room.act('sales', 'confirm', one, {}, sellers[i])),
        ...receipts.map((one, i) => () => room.postGoods('purchase', one, managers[i + 16])),
        () => room.reverseGoods('sales', sent, {}, managers[18]),
      ];
      expect(outcomes(await Promise.all(calls.map((call) => call())))).toEqual({ ok: calls.length });
      for (const item of goods) expect(await room.free(item)).toBeGreaterThanOrEqual(0);
    }
    expect(room.app.serverLog()).not.toMatch(/deadlock/i);
  }, 180_000);

  it('never leaves more reserved than there is, whoever comes first', async () => {
    for (let round = 0; round < 3; round++) {
      const desk = await newItem(20);
      const orders = await Promise.all([0, 1, 2, 3].map(() => sold(desk, 4)));
      const deliveries = await Promise.all(orders.flatMap(({ line }, i) => [0, 1].map((n) => delivery([{ for: line, quantity: 3 }], managers[2 * i + n]))));
      const issues = await Promise.all([8, 9, 10, 11].map((n) => issue([{ item: desk, quantity: 3 }], managers[n])));
      const drafts = await Promise.all([0, 1, 2, 3].map((n) => room.draftOrder('sales', { with: 'SOUTH', lines: [{ item: desk, quantity: 2 }] }, sellers[n])));
      const answers = await Promise.all([
        ...deliveries.map((one, i) => room.postGoods('sales', one, managers[i])),
        ...issues.map((one, i) => room.post(one.id, managers[i + 8])),
        ...drafts.map((one, i) => room.act('sales', 'confirm', one, {}, sellers[i])),
      ]);
      expect(Object.keys(outcomes(answers)).filter((code) => !['ok', 'MORE_THAN_ORDERED', 'RESERVED_FOR_OTHERS', 'NOT_ENOUGH_STOCK'].includes(code))).toEqual([]);
      expect(await room.free(desk)).toBeGreaterThanOrEqual(0);
      for (const { line } of orders) expect((await room.line('sales', line)).delivered).toBe(3);
    }
  });

  it('a receipt is posted and reversed beside the deletion of the sales order, or of its line, that the goods were bought for', async () => {
    const answers: Answer[] = [];
    for (let round = 0; round < 12; round++) {
      const [whole, reverse] = [round % 2 === 1, round % 4 > 1];
      const desk = await newItem();
      const order = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: desk, quantity: 12 }] });
      // Twelve lines for the same one: the deletion writes them all, and so does Post.
      const bought = await room.confirmed('purchase', { with: 'MILL', lines: Array.from({ length: 12 }, () => ({ item: desk, quantity: 1, sales_order_line: order.lines[0] })) });
      const receipt = await room.draftGoods('purchase', { with: 'MILL', lines: bought.lines.map((line) => ({ for: line, quantity: 1 })) }, managers[0]);
      if (reverse) answers.push(await room.postGoods('purchase', receipt, managers[0]));
      const press = () => (reverse ? room.reverseGoods('purchase', receipt, {}, managers[0]) : room.postGoods('purchase', receipt, managers[0]));
      const remove = async () => {
        await new Promise((resolve) => setTimeout(resolve, round * 30));
        return room.call(sellers[0], 'DELETE', whole ? `/data/erp_sales_order/${order.id}` : `/data/erp_sales_order_line/${order.lines[0]}`);
      };
      answers.push(...(await Promise.all([press(), remove()])));
      expect(await onHand(desk)).toBe(reverse ? 0 : 12);
    }
    expect(outcomes(answers)).toEqual({ ok: answers.length });
    expect(room.app.serverLog()).not.toMatch(/deadlock/i);
  }, 120_000);

  // Without reading the order lines again after the order is taken, Reverse loses what was delivered in between.
  it('a delivery is reversed beside other deliveries of the same order line', async () => {
    for (let round = 0; round < 6; round++) {
      const desk = await newItem(50);
      const { line } = await sold(desk, 30);
      const sent = await room.delivered({ with: 'NORTH', lines: [{ for: line, quantity: 3 }] }, 'manager');
      const five = managers.slice(0, 5);
      const drafts = await Promise.all(five.map((by) => delivery([{ for: line, quantity: 2 }], by)));
      const answers = await Promise.all([
        ...five.map((by, i) => room.postGoods('sales', drafts[i], by)),
        new Promise((done) => setTimeout(done, round * 12)).then(() => room.reverseGoods('sales', sent, {}, managers[6])),
      ]);
      expect(outcomes(answers)).toEqual({ ok: 6 });
      expect(await room.line('sales', line)).toMatchObject({ delivered: 10, open: 20 });
    }
  });

  it('one delivery that several people post and reverse is posted once and reversed once', async () => {
    const desk = await newItem(50);
    const { line } = await sold(desk, 10);
    const draft = await delivery([{ for: line, quantity: 10 }], managers[0]);
    expect(outcomes(await allAtOnce(managers.slice(0, 10), (by) => room.postGoods('sales', draft, by)))).toEqual({ ok: 1, ALREADY_POSTED: 9 });
    expect(outcomes(await allAtOnce(managers.slice(0, 10), (by) => room.reverseGoods('sales', draft, {}, by)))).toEqual({ ok: 1, ALREADY_REVERSED: 9 });
    expect(await room.line('sales', line)).toMatchObject({ delivered: 0, open: 10 });
    expect(await onHand(desk)).toBe(50);
  });
});
