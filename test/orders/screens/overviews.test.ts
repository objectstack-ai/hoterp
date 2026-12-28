import assert from 'node:assert/strict';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PurchasingHome } from '../../../src/dashboards/purchasing-home.dashboard';
import { SalesHome } from '../../../src/dashboards/sales-home.dashboard';
import { day, PERMISSION_SETS, type Role } from '../../fixtures/stock-company';
import { requesting } from '../../requests/acts';
import { openGoods, type Goodsroom } from '../goods/acts';

// The tiles of the overviews of Sales and Purchasing (docs/stages/02/design.md, *Screens*), asked for as the page asks. That a click lists what was counted: test/browser/orders-screens.spec.ts.
const TILES = ['to_deliver_this_week', 'late_to_deliver', 'late_to_receive', 'to_reserve_by_hand', 'sales_orders_reopened', 'purchase_orders_reopened', 'requested_to_order'] as const;
type Tile = (typeof TILES)[number];
/** What is counted of the plan and of outside work: test/outside/overviews.test.ts. */
const OF_THE_PLAN = ['outside_work_late', 'suggestions_to_order_today', 'suggestions_to_order_late', 'plan_old', 'planning_failed'];
/** Counted in test/orders/blanket/buttons.test.ts. */
const OF_BLANKET_ORDERS = ['blanket_sales_orders_reopened', 'blanket_purchase_orders_reopened'];
const WIDGETS = [...SalesHome.widgets, ...PurchasingHome.widgets];

/** The last day of this week, a Sunday, as `day` counts: 0 when today is one. */
const SUNDAY = (7 - new Date(`${day()}T12:00:00Z`).getUTCDay()) % 7;

describe('The overviews count what orders wait for', () => {
  let room: Goodsroom;
  beforeAll(async () => {
    room = await openGoods();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    await room.addsUp();
    await room.ordersAddUp();
  });

  /** The number on a tile, or 403 when it is refused: the page leaves it out then. */
  const tile = async (id: Tile, by: Role = 'clerk') => {
    const { dataset, values, filter } = WIDGETS.find((widget) => widget.id === id) as any;
    const answer = await room.call(by, 'POST', '/analytics/dataset/query', { datasetName: dataset, selection: { dimensions: [], measures: values, runtimeFilter: filter } });
    return answer.ok ? Number(answer.data.rows[0]?.[values[0]] ?? 0) : answer.status;
  };
  const counted = async () => Object.fromEntries(await Promise.all(TILES.map(async (id) => [id, await tile(id)])));
  const NOTHING = Object.fromEntries(TILES.map((id) => [id, 0]));
  /** Desks promised on these days, one line for each. */
  const promised = (...days: (number | null)[]) => ({
    with: 'NORTH', order_date: day(-30), lines: days.map((on) => ({ item: 'DESK', quantity: 4, promised_on: on === null ? null : day(on) })),
  });

  it('a line is due this week from today to Sunday, late before today, and in none of the two without a date', async () => {
    expect(await counted()).toEqual(NOTHING);
    await room.confirmed('sales', promised(-20, -1, 0, SUNDAY, SUNDAY + 1, null));
    expect(await counted()).toEqual({ ...NOTHING, to_deliver_this_week: 2, late_to_deliver: 2 });
  });

  it('what is not confirmed, delivered in full, closed or cancelled is not waited for, and a part is', async () => {
    await room.desks(100);
    await room.draftOrder('sales', promised(-1, 0));
    const whole = await room.confirmed('sales', promised(-1));
    await room.delivered({ with: 'NORTH', lines: [{ for: whole.lines[0], quantity: 4 }] });
    const part = await room.confirmed('sales', promised(-1));
    await room.delivered({ with: 'NORTH', lines: [{ for: part.lines[0], quantity: 1 }] });
    await room.did('sales', 'cancel', await room.confirmed('sales', promised(-1)));
    expect(await counted()).toEqual({ ...NOTHING, late_to_deliver: 1 });
    await room.did('sales', 'close', part);
    expect(await counted()).toEqual(NOTHING);
  });

  it('a purchase line is late when it is expected before today', async () => {
    const lines = [-1, 0, null].map((on) => ({ item: 'DESK', quantity: 4, expected_on: on === null ? null : day(on) }));
    const { lines: [late] } = await room.confirmed('purchase', { with: 'MILL', order_date: day(-30), lines });
    expect(await counted()).toEqual({ ...NOTHING, late_to_receive: 1 });
    await room.received({ with: 'MILL', lines: [{ for: late, quantity: 4 }] });
    expect(await counted()).toEqual(NOTHING);
  });

  it('a line waits to be reserved by hand until all that is open is reserved, and a service never does', async () => {
    const byHand = (quantity: number) => room.confirmed('sales', {
      with: 'NORTH', reserve_stock: 'by_hand', lines: [{ item: 'DESK', quantity }, { item: 'ASSEMBLY', quantity: 1 }],
    });
    const [{ lines: [line] }, second] = [await byHand(4), await byHand(5)];
    // Reserved when it was confirmed, as far as there is stock: nobody has to press anything for the rest.
    await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 5 }] });
    expect(await counted()).toEqual({ ...NOTHING, to_reserve_by_hand: 2 });
    // Goods that were bought for a line are reserved for it when they come (rule 45), here 3 of 4 and then the last.
    const bought = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 4, sales_order_line: line }] });
    for (const [quantity, reserved, waiting] of [[3, 3, 2], [1, 4, 1]]) {
      await room.received({ with: 'MILL', lines: [{ for: bought.lines[0], quantity }] });
      expect((await room.line('sales', line)).reserved).toBe(reserved);
      expect(await counted()).toEqual({ ...NOTHING, to_reserve_by_hand: waiting });
    }
    // Reserve sets the order to *when confirmed*, also when there is nothing to reserve: from then on the hourly job looks after it (rule 41).
    await room.did('sales', 'reserve', second);
    expect(await counted()).toEqual(NOTHING);
    await room.did('sales', 'release', second);
    expect(await counted()).toEqual({ ...NOTHING, to_reserve_by_hand: 1 });
  });

  it('an order that was confirmed once and is a draft again is to be confirmed, one that never was is not', async () => {
    for (const side of ['sales', 'purchase'] as const) {
      const order = { with: side === 'sales' ? 'NORTH' : 'MILL', lines: [{ item: 'DESK', quantity: 1 }] };
      const reopened = `${side}_orders_reopened`;
      await room.draftOrder(side, order);
      const { id } = await room.confirmed(side, order);
      expect(await counted()).toEqual(NOTHING);
      await room.did(side, 'reopen', { id });
      expect(await counted()).toEqual({ ...NOTHING, [reopened]: 1 });
      await room.did(side, 'confirm', { id });
      expect(await counted()).toEqual(NOTHING);
    }
  });

  it('a requested line waits until it is ordered in full or its request is closed', async () => {
    const requests = requesting(room);
    const waiting = () => tile('requested_to_order', 'purchasing');
    await requests.wanted([['DESK', 1]]);
    const { id, lines: [desks] } = await requests.requested([['DESK', 4], ['SCREW', 100]]);
    expect(await waiting()).toBe(2);
    for (const quantity of [3, 1]) {
      expect(await waiting()).toBe(2);
      await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity, purchase_request_line: desks }] });
    }
    expect(await waiting()).toBe(1);
    await requests.asks('close', id);
    expect(await waiting()).toBe(0);
  });

  it('who may not read orders gets none of these numbers', async () => {
    const reads: Role[] = ['clerk', 'manager', 'sales', 'purchasing', 'production', 'accounts', 'accountsManager'];
    for (const role of Object.keys(PERMISSION_SETS) as Role[]) {
      const numbers = await Promise.all(TILES.map((id) => tile(id, role)));
      // Everybody writes requests, and counts their own.
      expect([role, numbers]).toEqual([role, TILES.map((id) => (reads.includes(role) || id === 'requested_to_order' ? 0 : 403))]);
    }
  });

  // The table is filled by the hourly check: test/orders/reserving/notice.test.ts has who gets its rows, test/browser/orders-reserving.spec.ts how it looks.
  // What is reserved for customers on hold: test/money/credit/limit.test.ts, test/browser/who-owes.spec.ts.
  it('are these seven, two tables, those of the plan and those of blanket orders, and none of them asks by a price', () => {
    expect(WIDGETS.map(({ id }) => id).sort()).toEqual([...TILES, ...OF_THE_PLAN, ...OF_BLANKET_ORDERS, 'reserved_beyond_stock', 'reserved_on_hold'].sort());
    for (const widget of WIDGETS) assert.doesNotMatch(JSON.stringify(widget), /price|discount|amount|total/);
  });
});
