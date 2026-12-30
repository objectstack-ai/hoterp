import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { runReturns } from '../orders/returns/acts';
import { requesting } from '../requests/acts';

/** Rules 46, 47 and 49 of docs/stages/02/design.md, with several people at once. */
describe('Purchase requests with several people at once', () => {
  let room: Awaited<ReturnType<typeof runReturns>> & ReturnType<typeof requesting>;
  let buyers: User[];
  let askers: User[];
  beforeAll(async () => {
    const goods = await runReturns();
    room = { ...goods, ...requesting(goods) };
    [buyers, askers] = await Promise.all([room.app.users(40, 'erp_purchasing'), room.app.users(10)]);
  });
  afterAll(() => room?.close());
  afterEach(() => room.ordersAddUp());

  /** Items of their own for each story. MILL is the preferred supplier. */
  let made = 0;
  const newItem = async (inMain = 0) => {
    const code = `ASKED-${++made}`;
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', decimals: 0, preferred_supplier: room.idOf('MILL') })).id);
    if (inMain) await room.receive('MAIN', [{ item: code, quantity: inMain }]);
    return code;
  };
  /** What purchase orders ask for of an item, line by line. */
  const askedFor = async (code: string) => (await room.rows('erp_purchase_order_line', { item: room.idOf(code) })).map(({ quantity }) => Number(quantity)).sort((a, b) => a - b);
  const after = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

  it('EX-02-78 forty purchase orders for one request', async () => {
    const pair = [await newItem(), await newItem()];
    const { lines } = await room.requested(pair.map((item) => [item, 100]));
    const orders = await Promise.all(buyers.map((buyer, i) => {
      const own = pair.map((item, at) => ({ item, quantity: 1, purchase_request_line: lines[at] }));
      return room.draftOrder('purchase', { with: i % 3 ? 'MILL' : 'PAINTCO', lines: i % 2 ? own : own.reverse() }, buyer);
    }));
    expect(outcomes(await allAtOnce(buyers, (buyer, i) => room.act('purchase', 'confirm', orders[i], {}, buyer)))).toEqual({ ok: 40 });
    for (const line of lines) expect(await room.stillAsked(line)).toEqual([40, 60]);
    // The same way back, while others reopen theirs.
    expect(outcomes(await allAtOnce(buyers, (buyer, i) => room.act('purchase', i % 2 ? 'cancel' : 'close', orders[i], {}, buyer)))).toEqual({ ok: 40 });
    for (const line of lines) expect(await room.stillAsked(line)).toEqual([0, 100]);
  });

  it('goods of twenty closed orders for one request go back at once, while twenty others are closed', async () => {
    const item = await newItem();
    const { lines: [line] } = await room.requested([[item, 100]]);
    const made: { order: { id: string }; back: Awaited<ReturnType<typeof room.draftReturn>> | null }[] = [];
    for (let i = 0; i < buyers.length; i++) {
      const order = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item, quantity: 2, purchase_request_line: line }] });
      await room.did('purchase', 'confirm', order);
      if (i % 2) made.push({ order, back: null });
      else {
        const came = await room.received({ with: 'MILL', lines: [{ for: order.lines[0], quantity: 2 }] });
        await room.did('purchase', 'close', order);
        made.push({ order, back: await room.draftReturn('purchase', came, room.some(came, 1)) });
      }
    }
    expect(await room.stillAsked(line)).toEqual([80, 20]);
    const answers = await allAtOnce(buyers, (buyer, i) => {
      const { order, back } = made[i];
      return back ? room.postGoods('purchase', back) : room.act('purchase', 'close', order, {}, buyer);
    });
    expect(outcomes(answers)).toEqual({ ok: 40 });
    expect(await room.stillAsked(line)).toEqual([20, 80]);
  });

  it('EX-02-80 Withdraw and Order at the same moment', async () => {
    // Which of the two comes first depends on how fast the machine is, so each round moves the start of Withdraw towards the moment at which the other one wins.
    const ends = new Set<string>();
    let [ahead, step] = [0, 80];
    let last: boolean | undefined;
    for (let round = 0; round < 12 || (ends.size < 2 && round < 40); round++) {
      const item = await newItem();
      const { id, lines } = await room.requested([[item, 10]], askers[0]);
      const [withdrawn, ordered] = await allAtOnce([askers[0], buyers[0]], async (user, i) => {
        await after(Math.max(0, i ? -ahead : ahead));
        return i ? room.order(lines, 'MILL', user) : room.ask('withdraw', id, {}, user);
      });
      expect([withdrawn.ok, ordered.ok].sort()).toEqual([false, true]);
      if (ordered.ok) expect([withdrawn.code, await room.status(id), await askedFor(item)]).toEqual(['REQUEST_IS_ORDERED', 'submitted', [10]]);
      else expect([ordered.code, await room.status(id), await askedFor(item)]).toEqual(['NOTHING_TO_ORDER', 'draft', []]);
      ends.add(ordered.ok ? 'ordered' : 'withdrawn');
      if (last === !ordered.ok) step = Math.max(10, step / 2);
      last = ordered.ok;
      ahead += ordered.ok ? -step : step;
    }
    expect([...ends].sort()).toEqual(['ordered', 'withdrawn']);
  });

  it('many buyers order from the same request at once, and never more than was asked for', async () => {
    for (const many of [2, 2, 2, 10, 10]) {
      const items = [await newItem(), await newItem(), await newItem()];
      const { lines } = await room.requested(items.map((item) => [item, 25]));
      const other = await room.requested(items.map((item) => [item, 5]));
      const ticked = [...lines, ...other.lines];
      const answers = await allAtOnce(buyers.slice(0, many), (buyer, i) => room.order(i % 2 ? ticked : [...ticked].reverse(), undefined, buyer));
      expect(outcomes(answers)).toEqual({ ok: 1, NOTHING_TO_ORDER: many - 1 });
      for (const item of items) expect(await askedFor(item)).toEqual([5, 25]);
      const { order } = answers.find(({ ok }) => ok)!.data.made[0];
      for (const { ok, message } of answers) if (!ok) expect(message).toContain(order);
    }
  });

  it('what a draft order holds of a request is not ordered again while somebody confirms it', async () => {
    for (let round = 0; round < 10; round++) {
      const item = await newItem();
      const { lines } = await room.requested([[item, 10]]);
      const draft = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item, quantity: 6, purchase_request_line: lines[0] }] });
      const [confirmed, ordered] = await allAtOnce(buyers.slice(0, 2), async (buyer, i) => {
        if (i) await after(round * 10);
        return i ? room.order(lines, undefined, buyer) : room.act('purchase', 'confirm', draft, {}, buyer);
      });
      expect([confirmed.ok, ordered.ok], `round ${round}: ${ordered.message}`).toEqual([true, true]);
      expect(await askedFor(item)).toEqual([4, 6]);
      expect(await room.stillAsked(lines[0])).toEqual([6, 4]);
    }
  });

  it('Order with a warehouse beside Set Item with another one, and beside another Order: request and draft name the same', async () => {
    for (let round = 0; round < 10; round++) {
      const item = await newItem();
      const { lines } = await room.requested([[item, 10, { warehouse: null }]]);
      const [ordered, other] = await allAtOnce(buyers.slice(0, 2), async (buyer, i) => {
        if (i === round % 2) await after(Math.floor(round / 2) * 15);
        if (!i) return room.order(lines, undefined, buyer, 'MAIN');
        return round % 4 < 2 ? room.ask('set item', lines[0], { item: room.idOf(item), warehouse: room.idOf('SHOP') }, buyer) : room.order(lines, undefined, buyer, 'SHOP');
      });
      const said = `round ${round}: ${ordered.message} ${other.message}`;
      expect(ordered.ok || other.ok, said).toBe(true);
      const drafts = await room.rows('erp_purchase_order_line', { item: room.idOf(item) });
      expect(drafts.map(({ quantity, warehouse }) => [Number(quantity), warehouse]), said).toEqual([[10, room.idOf((await room.placesOf(lines))[0]!)]]);
    }
  });

  it('a request is closed beside the Confirm of an order for it: the order is confirmed before, or refused', async () => {
    for (let round = 0; round < 10; round++) {
      const item = await newItem();
      const { id, lines } = await room.requested([[item, 10]]);
      const draft = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item, quantity: 6, purchase_request_line: lines[0] }] });
      const [closed, confirmed] = await allAtOnce(buyers.slice(0, 2), async (buyer, i) => {
        if (!i) await after(round * 10);
        return i ? room.act('purchase', 'confirm', draft, {}, buyer) : room.ask('close', id, {}, buyer);
      });
      expect(closed).toMatchObject({ ok: true });
      if (!confirmed.ok) expect(confirmed.code).toBe('REQUEST_NOT_OPEN');
      expect(await room.stillAsked(lines[0])).toEqual([confirmed.ok ? 6 : 0, 0]);
    }
  });

  it('ten people press Request on the same levels, in opposite order: one draft', async () => {
    const items = [await newItem(90), await newItem(90), await newItem(90)];
    const levels = await Promise.all(items.map((item) => room.level(item, 100, 400)));
    const answers = await allAtOnce(askers, (asker, i) => room.requestLow(i % 2 ? levels : [...levels].reverse(), asker));
    expect(outcomes(answers)).toEqual({ ok: 1, NOTHING_TO_REQUEST: 9 });
    for (const item of items) expect((await room.rows('erp_purchase_request_line', { item: room.idOf(item) })).map(({ quantity }) => Number(quantity))).toEqual([310]);
  });

  it('several people press Request What Is Missing on one order: one draft', async () => {
    const sellers = await room.app.users(5, 'erp_sales');
    const item = await newItem(4);
    const sold = await room.sold(10, { lines: [{ item, quantity: 10 }] });
    expect(outcomes(await allAtOnce(sellers, (seller) => room.ask('missing', sold.id, {}, seller)))).toEqual({ ok: 1, NOTHING_TO_REQUEST: 4 });
    expect((await room.rows('erp_purchase_request_line', { item: room.idOf(item) })).map(({ quantity }) => Number(quantity))).toEqual([6]);
  });

  it('EX-02-150 two orders for the same request are confirmed at the same moment: one is, and the other names it', async () => {
    for (let round = 0; round < 8; round++) {
      const item = await newItem();
      const { lines: [line] } = await room.requested([[item, 10]]);
      const orders = await Promise.all([0, 1].map((i) => room.draftOrder('purchase', { with: 'MILL', lines: [{ item, quantity: 10, purchase_request_line: line }] }, buyers[i])));
      const answers = await allAtOnce(buyers.slice(0, 2), async (buyer, i) => {
        await after(i * round * 5);
        return room.act('purchase', 'confirm', orders[i], {}, buyer);
      });
      expect(outcomes(answers)).toEqual({ ok: 1, ORDERED_TWICE: 1 });
      const refused = answers.findIndex(({ ok }) => !ok);
      expect(answers[refused].message).toContain(`Ordered already: ${orders[1 - refused].number}: 10. This order asks for 10 (its lines: 1).`);
      expect(await room.stillAsked(line)).toEqual([10, 0]);
    }
  });

  it('orders for one request are closed while a receipt of another is reversed', async () => {
    for (let round = 0; round < 4; round++) {
      const item = await newItem();
      const { lines: [line] } = await room.requested([[item, 100]]);
      const orders: Awaited<ReturnType<typeof room.confirmed>>[] = [];
      for (let i = 0; i < 6; i++) orders.push(await room.confirmed('purchase', { with: 'MILL', lines: [{ item, quantity: 10, purchase_request_line: line }] }));
      const came: { id: string }[] = [];
      for (const order of orders) came.push(await room.received({ with: 'MILL', lines: [{ for: order.lines[0], quantity: 4 }] }));
      for (const order of orders.slice(0, 3)) await room.did('purchase', 'close', order);
      const managers = await room.app.users(3, 'erp_stock_manager');
      const answers = await allAtOnce([...managers, ...buyers.slice(0, 3)], (user, i) =>
        i < 3 ? room.reverseGoods('purchase', came[i], {}, user) : room.act('purchase', 'close', orders[i], {}, user));
      expect(outcomes(answers)).toEqual({ ok: 6 });
      expect(await room.stillAsked(line)).toEqual([12, 88]);
    }
  });
});
