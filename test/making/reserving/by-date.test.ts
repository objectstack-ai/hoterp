import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day } from '../issues/issues';
import { FULL } from '../work-orders/jobs';
import { openReservingForWork, type ReservingForWork } from './acts';

/** Rule 266 of docs/stages/05/design.md for the materials of work orders. For sales orders, with EX-05-29: test/orders/reserving/by-date.test.ts. */
describe('Materials are reserved at most so many days ahead', () => {
  let shop: ReservingForWork;
  beforeAll(async () => {
    shop = await openReservingForWork();
  });
  afterAll(() => shop?.close());
  beforeEach(() => shop.begin());
  afterEach(async () => {
    vi.useRealTimers();
    await shop.ahead(null);
    await shop.addsUp();
    await shop.workAddsUp();
    await shop.orders.ordersAddUp();
  });
  const legs = (...orders: { id: string }[]) => Promise.all(orders.map(({ id }) => shop.at(id, 'LEG')));
  /** From which day on an order reserves, as Production sees it. */
  const from = async ({ id }: { id: string }) => {
    const { data } = await shop.call('production', 'GET', `/data/erp_work_order/${id}`);
    return (data.record ?? data).reserves_from ?? null;
  };
  const productTakes = async (days: number) => shop.good(shop.call('masterData', 'PATCH', `/data/erp_item/${shop.idOf('DESK')}`, { days_to_get_it: days }));

  it('the day is that of the start, or else the due date less the days of the product, and without one it reserves', async () => {
    await shop.ahead(3);
    await productTakes(2);
    await shop.holds(FULL);
    const orders = [
      await shop.released('DESK', 1, { start_on: day(4) }), await shop.released('DESK', 1, { start_on: day(3) }), await shop.released('DESK', 1, { start_on: day(4), due_on: day(4) }),
      await shop.released('DESK', 1, { due_on: day(6) }), await shop.released('DESK', 1, { due_on: day(5) }), await shop.released('DESK', 1),
    ];
    const near = [0, 4, 0, 0, 4, 4];
    expect(await legs(...orders)).toEqual(near);
    await shop.shareOut();
    expect(await legs(...orders)).toEqual(near);
    expect(await Promise.all(orders.map(from))).toEqual([day(1), null, day(1), day(1), null, null]);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 86_400_000 });
    await shop.shareOut();
    expect(await legs(...orders)).toEqual([4, 4, 4, 4, 4, 4]);
    vi.useRealTimers();
    await productTakes(0);
  });

  it('Reserve takes what is free whatever the day, and what is made for a material is reserved for it (rule 126)', async () => {
    await shop.ahead(3);
    await shop.holds({ ...FULL, LEG: 6 });
    const order = await shop.released('DESK', 10, { start_on: day(30) });
    expect(await legs(order)).toEqual([0]);
    expect(await shop.tryReserve(order.id)).toMatchObject({ ok: true });
    expect(await legs(order)).toEqual([6]);
    // The rest of it waits for its day.
    await shop.holds({ LEG: 5 });
    await shop.shareOut();
    expect([await legs(order), await from(order)]).toEqual([[6], day(27)]);

    const top = (await shop.material(order.id, 'TOP')).id;
    await shop.tryFree(order.id);
    const part = await shop.released('TOP', 2, { bill: null, work_order_material: top });
    await shop.did(part.id, 10, 2);
    expect(await shop.at(order.id, 'TOP')).toBe(2);
  });

  it('Release says from which day on it reserves, beside what is short', async () => {
    await shop.ahead(3);
    await shop.holds({ ...FULL, LEG: 30 });
    const release = async (quantity: number, others: Record<string, unknown>) => {
      const { id } = await shop.draft('DESK', quantity, others);
      return shop.good(shop.tryRelease(id));
    };
    expect(await release(2, { start_on: day(13) })).toMatchObject({ outcome: 'later', from: day(10) });
    expect(await release(10, { start_on: day(13) })).toMatchObject({ outcome: 'short_later', from: day(10), missing: 'LEG 10 (MAIN)' });
    expect((await release(5, { start_on: day(3) })).outcome).toBeUndefined();
    // Of the 30 the last order holds 20. 5 desks need 20: 10 are free. 10 desks need 40: 10 more are not there at all.
    expect(await release(5, { start_on: day(13) })).toMatchObject({ outcome: 'reserved_later', from: day(10), reserved: 'LEG 10 (MAIN)' });
    expect(await release(10, { start_on: day(13) })).toMatchObject({ outcome: 'short_reserved_later', from: day(10), missing: 'LEG 10 (MAIN)', reserved: 'LEG 20 (MAIN)' });
    expect((await release(1, { start_on: day(13), reserve_stock: 'by_hand' })).outcome).toBeUndefined();
  });

  it('released again, an order that waits keeps what it has, cut to what it needs', async () => {
    await shop.holds({ ...FULL, LEG: 50 });
    const order = await shop.released('DESK', 10, { start_on: day(20) });
    await shop.ahead(3);
    await shop.reopen(order.id);
    expect(await shop.edit('erp_work_order', order.id, { quantity: 12 })).toMatchObject({ ok: true });
    await shop.release(order.id);
    expect(await legs(order)).toEqual([40]);
    await shop.reopen(order.id);
    expect(await shop.edit('erp_work_order', order.id, { quantity: 5 })).toMatchObject({ ok: true });
    await shop.release(order.id);
    expect([await legs(order), await shop.free('LEG')]).toEqual([[20], 30]);
  });

  it('released orders learn of the setting from the job, and one by hand when Reserve makes it reserve by itself', async () => {
    const [order, byHand] = [await shop.released('DESK', 1, { start_on: day(20) }), await shop.released('DESK', 1, { start_on: day(20), reserve_stock: 'by_hand' })];
    await shop.ahead(3);
    expect(await Promise.all([order, byHand].map(from))).toEqual([null, null]);
    await shop.shareOut();
    expect(await Promise.all([order, byHand].map(from))).toEqual([day(17), null]);
    expect(await shop.tryReserve(byHand.id)).toMatchObject({ ok: true });
    expect(await from(byHand)).toBe(day(17));
    await shop.ahead(null);
    await shop.shareOut();
    expect(await Promise.all([order, byHand].map(from))).toEqual([null, null]);
  });

  it('Release says nothing of a day when all is reserved already', async () => {
    await shop.holds(FULL);
    const order = await shop.released('DESK', 1, { start_on: day(20) });
    await shop.ahead(3);
    await shop.reopen(order.id);
    expect((await shop.good(shop.tryRelease(order.id))).outcome).toBeUndefined();
  });

  it('the job serves sales orders and materials that are near, and changed dates count at once', async () => {
    const { LEG, ...others } = FULL;
    await shop.ahead(5);
    await shop.holds(others);
    const [far, near] = [await shop.released('DESK', 5, { start_on: day(9) }), await shop.released('DESK', 5, { start_on: day(4) })];
    const sold = async (promised_on: string) => (await shop.orders.confirmed('sales', { with: 'NORTH', lines: [{ item: 'LEG', quantity: 10, promised_on }] })).lines[0];
    const [farther, soon] = [await sold(day(6)), await sold(day(2))];
    const now = async () => [await shop.reservedFor(soon), ...(await legs(near)), await shop.reservedFor(farther), ...(await legs(far))];
    await shop.holds({ LEG: 100 });
    await shop.shareOut();
    expect(await now()).toEqual([10, 20, 0, 0]);
    expect(await shop.press('erp_work_order', 'erp_change_work_order_dates', far.id, 'production', { start_on: day(5) })).toMatchObject({ ok: true });
    await shop.shareOut();
    expect(await now()).toEqual([10, 20, 0, 20]);
  });

  it('an order whose start is put off while the job is at work is not reserved for', async () => {
    const { LEG, ...others } = FULL;
    await shop.ahead(5);
    await shop.holds(others);
    const [soon, moved] = [await shop.released('DESK', 1, { start_on: day(1) }), await shop.released('DESK', 1, { start_on: day(2) })];
    await shop.holds({ LEG: 8 });
    const first = (await shop.material(soon.id, 'LEG')).id;
    // The job has read its queue when it writes the first material. Then the second order gets another day.
    const engine = shop.stack.kernel.getService<any>('objectql');
    const update = engine.update;
    const spied = vi.spyOn(engine, 'update').mockImplementation(async function (this: unknown, ...given: any[]) {
      if (given[1]?.id === first) await update.call(engine, 'erp_work_order', { id: moved.id, start_on: day(9) }, given[2]);
      return update.apply(engine, given);
    });
    try {
      await shop.shareOut();
    } finally {
      spied.mockRestore();
    }
    expect(await legs(soon, moved)).toEqual([4, 0]);
  });
});
