import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Role } from '../../fixtures/stock-company';
import { day } from '../issues/issues';
import { refused } from '../reports/floor';
import { FULL } from '../work-orders/jobs';
import { openReservingForWork, type ReservingForWork } from './acts';

/** Rules 124 and 125 of docs/stages/04/design.md, with the numbers of its examples. What is made for a customer: made-for.test.ts. */
describe('Materials that are reserved for work orders', () => {
  let shop: ReservingForWork;
  beforeAll(async () => {
    shop = await openReservingForWork();
  });
  afterAll(() => shop?.close());
  beforeEach(() => shop.begin());
  afterEach(async () => {
    await shop.addsUp();
    await shop.workAddsUp();
    await shop.orders.ordersAddUp();
  });
  /** Reserved and free of LEG. */
  const legs = async (id: string) => [await shop.at(id, 'LEG'), await shop.free('LEG')];
  const onHand = async (item: string) => (await shop.onHand())[`${item} MAIN`] ?? 0;

  it('EX-04-53 held for the job', async () => {
    await shop.holds({ ...FULL, LEG: 50 });
    const { id, number } = await shop.released('DESK', 10);
    expect(await legs(id)).toEqual([40, 10]);
    expect(await shop.sells('LEG', 11)).toMatchObject(refused('RESERVED_FOR_OTHERS', `11 LEG cannot leave MAIN: 50 can be used there, and 40 are reserved for ${number}.`));
    expect(await shop.sells('LEG', 10)).toMatchObject({ ok: true });
    await shop.did(id, 10, 6);
    expect([await onHand('LEG'), ...(await legs(id))]).toEqual([16, 16, 0]);
  });

  it('EX-04-54 a broken leg when all are held', async () => {
    await shop.holds({ ...FULL, LEG: 40 });
    const { id } = await shop.released('DESK', 10);
    await shop.issues.issued(id, [{ item: 'LEG', quantity: 1 }]);
    expect([await onHand('LEG'), await shop.at(id, 'LEG'), await shop.at(id, 'LEG', 'still_needed')]).toEqual([39, 39, 40]);
    expect(await shop.sells('LEG', 1)).toMatchObject(refused('RESERVED_FOR_OTHERS'));
  });

  it('EX-04-55 who gets the legs', async () => {
    const { LEG, ...others } = FULL;
    await shop.holds(others);
    const { id } = await shop.released('DESK', 10, { start_on: day(3) });
    const [north, south] = [
      await shop.orders.confirmed('sales', { with: 'NORTH', lines: [{ item: 'LEG', quantity: 10, promised_on: day(1) }] }),
      await shop.orders.confirmed('sales', { with: 'SOUTH', lines: [{ item: 'LEG', quantity: 5, promised_on: day(3) }] }),
    ];
    await shop.holds({ LEG: 30 });
    await shop.shareOut();
    expect([await shop.reservedFor(north.lines[0]), await shop.at(id, 'LEG'), await shop.reservedFor(south.lines[0])]).toEqual([10, 20, 0]);
  });

  it('EX-04-92 a pail for one job', async () => {
    await shop.holds({ ...FULL, GLUE: 3 });
    const [a, b] = [await shop.released('DESK', 10), await shop.released('DESK', 40)];
    const glue = async () => [await shop.at(a.id, 'GLUE'), await shop.at(b.id, 'GLUE'), await shop.free('GLUE')];
    expect(await glue()).toEqual([0.5, 2, 0.5]);
    const tooMuch = await shop.issues.draftIssue(a.id, { lines: [{ item: 'GLUE', batch: 'L1', quantity: 2.5 }] });
    expect(await shop.issues.post(tooMuch)).toMatchObject({ code: 'RESERVED_FOR_OTHERS', message: expect.stringContaining(`reserved for ${b.number}`) });
    await shop.issues.issued(a.id, [{ item: 'GLUE', batch: 'L1', quantity: 1 }]);
    expect([(await shop.onHand())['GLUE L1 MAIN'], ...(await glue())]).toEqual([2, 0, 2, 0]);
  });

  it('EX-04-104 two issues, with reservations', async () => {
    await shop.holds({ GLUE: 6 });
    const [a, b] = [await shop.released('DESK', 100), await shop.released('DESK', 100)];
    expect([await shop.at(a.id, 'GLUE'), await shop.at(b.id, 'GLUE')]).toEqual([5, 1]);
    const [first, second] = [await shop.issues.issueMaterials(a.id), await shop.issues.issueMaterials(b.id)];
    expect([await shop.issues.linesOf(first.id), await shop.issues.linesOf(second.id)]).toEqual([[[4, 'GLUE', null, 5]], [[4, 'GLUE', null, 1]]]);
    await shop.issues.fillIn(first.id);
    expect(await shop.issues.post(first.id)).not.toHaveProperty('code');
    expect(await shop.issues.issueMaterials(b.id)).toMatchObject({ code: 'NOTHING_TO_ISSUE', message: expect.stringContaining('GLUE') });
  });

  it('EX-04-105 a reservation does not move', async () => {
    await shop.holds({ ...FULL, LEG: 40 });
    const { id } = await shop.released('DESK', 10);
    await shop.reopen(id);
    expect(await shop.edit('erp_work_order_material', (await shop.material(id, 'LEG')).id, { warehouse: shop.idOf('SHOP') })).toMatchObject({ ok: false, status: 409, message: expect.stringContaining('its item and its warehouse stay') });
    expect(await legs(id)).toEqual([40, 0]);
    expect(await shop.edit('erp_work_order', id, { quantity: 5 })).toMatchObject({ ok: true });
    await shop.release(id);
    expect(await legs(id)).toEqual([20, 20]);
  });

  it('EX-04-111 released before orders were connected', async () => {
    await shop.holds({ ...FULL, LEG: 30 });
    const { id } = await shop.released('DESK', 10);
    // As the upgrade finds an order that was released before: nothing is written in the new fields.
    await shop.write('erp_work_order', { id, reserve_stock: null });
    for (const material of await shop.materials(id)) await shop.write('erp_work_order_material', { id: material.id, reserved_quantity: null });
    const legsOf = () => shop.at(id, 'LEG');
    await shop.shareOut();
    expect(await legsOf()).toBe(0);
    expect(await shop.sells('LEG', 5)).toMatchObject({ ok: true });
    await shop.reopen(id);
    await shop.release(id);
    await shop.shareOut();
    expect(await legsOf()).toBe(0);
    expect(await shop.tryReserve(id)).toMatchObject({ ok: true });
    expect(await legsOf()).toBe(25);
    await shop.holds({ LEG: 10 });
    await shop.shareOut();
    expect([await legsOf(), await shop.free('LEG'), await shop.at(id, 'LEG', 'still_needed')]).toEqual([35, 0, 40]);
  });
  it('EX-04-111 it waits in the queue as soon as somebody has pressed Reserve, also when nothing was there then', async () => {
    const { LEG: _, ...others } = FULL;
    await shop.holds(others);
    const { id } = await shop.released('DESK', 10);
    await shop.write('erp_work_order', { id, reserve_stock: null });
    for (const material of await shop.materials(id)) await shop.write('erp_work_order_material', { id: material.id, reserved_quantity: null });
    expect(await shop.tryReserve(id)).toMatchObject({ ok: true });
    await shop.holds({ LEG: 30 });
    await shop.shareOut();
    expect(await legs(id)).toEqual([30, 0]);
  });
  it('EX-04-111 an order that had never been released then reserves when it is', async () => {
    await shop.holds(FULL);
    const { id } = await shop.draft('DESK', 10);
    await shop.write('erp_work_order', { id, reserve_stock: null });
    await shop.release(id);
    expect([await shop.at(id, 'LEG'), (await shop.order(id)).reserve_stock]).toEqual([40, 'when_released']);
  });

  it('EX-04-123 a greedy draft', async () => {
    await shop.holds({ GLUE: 8 });
    const [a, b] = [await shop.released('DESK', 100), await shop.released('DESK', 60)];
    expect([await shop.at(a.id, 'GLUE'), await shop.at(b.id, 'GLUE')]).toEqual([5, 3]);
    const { id: draft } = await shop.issues.issueMaterials(b.id);
    expect(await shop.issues.linesOf(draft)).toEqual([[4, 'GLUE', null, 3]]);
    const [line] = await shop.issues.lines(draft);
    expect(await shop.call('clerk', 'PATCH', `/data/erp_material_issue_line/${line.id}`, { quantity: 5 })).toMatchObject({ ok: true });
    expect(await shop.issues.linesOf((await shop.issues.issueMaterials(a.id)).id)).toEqual([[4, 'GLUE', null, 5]]);
  });

  it('rule 124: Free Materials gives back everything, and the order takes nothing more until somebody presses Reserve', async () => {
    await shop.holds({ ...FULL, LEG: 50 });
    const { id } = await shop.released('DESK', 10);
    expect(await shop.tryFree(id)).toMatchObject({ ok: true });
    expect([await shop.of(id, 'reserved_quantity'), (await shop.order(id)).reserve_stock]).toEqual([{ TOP: 0, LEG: 0, SCREW: 0, GLUE: 0 }, 'by_hand']);
    await shop.shareOut();
    await shop.reopen(id);
    await shop.release(id);
    expect(await legs(id)).toEqual([0, 50]);
    expect(await shop.sells('LEG', 45)).toMatchObject({ ok: true });
    expect(await shop.tryReserve(id)).toMatchObject({ ok: true });
    expect(await legs(id)).toEqual([5, 0]);
    await shop.reopen(id);
    // While it is a draft, what it has stays, and can be given back.
    expect(await legs(id)).toEqual([5, 0]);
    expect(await shop.tryReserve(id)).toMatchObject(refused('WORK_ORDER_IS_DRAFT', expect.stringContaining('Release it')));
    expect(await shop.tryFree(id)).toMatchObject({ ok: true });
    expect(await legs(id)).toEqual([0, 5]);
  });

  it('rule 124: nothing is free of an order that was never released', async () => {
    const { id } = await shop.draft('DESK', 10);
    expect(await shop.tryFree(id)).toMatchObject(refused('WORK_ORDER_IS_DRAFT', expect.stringContaining('never been released')));
  });

  it('rule 124: an order that is by hand reserves nothing when it is released', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10, { reserve_stock: 'by_hand' });
    expect(await shop.of(id, 'reserved_quantity')).toEqual({ TOP: 0, LEG: 0, SCREW: 0, GLUE: 0 });
  });

  it.each(['finish', 'cancel'] as const)('rule 124: %s frees what the order has reserved', async (ends) => {
    await shop.holds({ ...FULL, LEG: 50 });
    const { id } = await shop.released('DESK', 10);
    expect(await (ends === 'finish' ? shop.tryFinish(id, true) : shop.tryCancel(id))).toMatchObject({ ok: true });
    expect(await legs(id)).toEqual([0, 50]);
  });

  it('rule 124: a report takes its own, and what is free beyond it, but not what is reserved for another order', async () => {
    await shop.holds({ ...FULL, LEG: 50 });
    const a = await shop.released('DESK', 5);
    const b = await shop.released('DESK', 7);
    expect([await shop.at(a.id, 'LEG'), await shop.at(b.id, 'LEG'), await shop.free('LEG')]).toEqual([20, 28, 2]);
    await shop.tryFree(a.id);
    // Nothing is reserved for A any more: 22 are free, enough for 5 pieces.
    await shop.did(a.id, 10, 5);
    expect(await shop.free('LEG')).toBe(2);
    await shop.did(b.id, 10, 7);
    expect([await onHand('LEG'), await shop.at(b.id, 'LEG'), await shop.free('LEG')]).toEqual([2, 0, 2]);
  });

  it('rule 124: an issue uses what is reserved for its order before it takes from what is free', async () => {
    await shop.holds({ ...FULL, LEG: 10 });
    const { id } = await shop.released('DESK', 10);
    await shop.holds({ LEG: 20 }); // after Release, so they are free
    expect(await legs(id)).toEqual([10, 20]);
    await shop.issues.issued(id, [{ item: 'LEG', quantity: 15 }]);
    expect([await onHand('LEG'), ...(await legs(id))]).toEqual([15, 0, 15]);
  });

  it('rule 124: how many pieces there is enough for counts what is reserved for the order itself', async () => {
    await shop.holds({ ...FULL, LEG: 30 });
    const a = await shop.released('DESK', 5);
    const b = await shop.released('DESK', 10);
    expect([await shop.at(a.id, 'LEG'), await shop.at(b.id, 'LEG')]).toEqual([20, 10]);
    expect(await shop.report(b.id, 10, 5)).toMatchObject(refused('MATERIALS_MISSING', expect.stringMatching(/20 needed, 10 can be taken\.[^]*\b2\b/)));
    await shop.did(b.id, 10, 5, 0, { report_anyway: true });
    expect([await onHand('LEG'), await shop.at(b.id, 'LEG'), await shop.at(b.id, 'LEG', 'owed'), await shop.at(a.id, 'LEG')]).toEqual([20, 0, 10, 20]);
  });

  describe('rule 42: two lines of one item use what they have reserved together', () => {
    /** 4 LEG and 1 LEG for each desk, of which Release reserves the first line as much as there is. */
    const twoLines = async (how_taken: string, quantity: number, there: number) => {
      await shop.holds({ LEG: there });
      const { id } = await shop.draft('DESK', quantity, { bill: null, lines: [4, 1].map((base_quantity) => ({ item: 'LEG', base_quantity, how_taken })) });
      await shop.release(id);
      return id;
    };
    const both = async (id: string, field: string) => (await shop.materials(id)).map((line) => Number(line[`${field}_quantity`]));
    it('EX-04-100 a report, with the first line holding them all', async () => {
      const id = await twoLines('when_reported', 10, 30);
      expect(await both(id, 'reserved')).toEqual([30, 0]);
      expect(await shop.report(id, 10, 10)).toMatchObject(refused('MATERIALS_MISSING', expect.stringMatching(/50 needed, 30 can be taken\.[^]*\b6\b/)));
      await shop.did(id, 10, 3);
      expect([await both(id, 'taken'), await both(id, 'reserved')]).toEqual([[12, 3], [15, 0]]);
      await shop.did(id, 10, 7, 0, { report_anyway: true });
      expect([await both(id, 'taken'), await both(id, 'owed'), await both(id, 'reserved')]).toEqual([[27, 3], [13, 7], [0, 0]]);
    });
    it('an issue, and a line that it does not name keeps what it has', async () => {
      const id = await twoLines('by_hand', 10, 30);
      const issue = (lines: { material: number; quantity: number }[]) => shop.issues.draftIssue(id, { lines });
      expect(await shop.issues.post(await issue([{ material: 2, quantity: 3 }]))).toMatchObject({ code: 'RESERVED_FOR_OTHERS' });
      expect(await shop.issues.post(await issue([{ material: 1, quantity: 4 }, { material: 2, quantity: 3 }]))).not.toHaveProperty('code');
      expect([await both(id, 'issued'), await both(id, 'reserved'), await shop.free('LEG')]).toEqual([[4, 3], [23, 0], 0]);
    });
  });

  it('a report leaves what waits for inspection, also what of it is reserved for its order (rules 124 and 204)', async () => {
    await shop.holds({ ...FULL, LEG: 20 });
    const { id } = await shop.released('DESK', 5);
    const waiting = (count: number) => shop.stack.kernel.getService<any>('objectql').update('erp_stock_balance', { waiting: count }, {
      multi: true, where: { item: shop.idOf('LEG'), warehouse: shop.idOf('MAIN'), on_hand: { $gt: 0 } }, context: { isSystem: true },
    });
    await waiting(12);
    expect(await shop.report(id, 10, 5)).toMatchObject(refused('MATERIALS_MISSING', expect.stringMatching(/20 needed, 8 can be taken\.[^]*\b2\b/)));
    await shop.did(id, 10, 5, 0, { report_anyway: true });
    expect([await onHand('LEG'), await shop.at(id, 'LEG', 'owed')]).toEqual([12, 12]);
    await waiting(0);
  });

  it('EX-04-126 a broken leg and two lines of legs', async () => {
    await shop.holds({ LEG: 10 });
    const { id } = await shop.released('DESK', 2, { bill: null, lines: [4, 1].map((base_quantity) => ({ item: 'LEG', base_quantity, how_taken: 'when_reported' })) });
    const both = async (field: string) => (await shop.materials(id)).map((line) => Number(line[`${field}_quantity`]));
    expect(await both('reserved')).toEqual([8, 2]);
    expect(await shop.issues.post(await shop.issues.draftIssue(id, { lines: [{ material: 1, quantity: 1 }] }))).not.toHaveProperty('code');
    expect([await onHand('LEG'), await both('reserved'), await both('still_needed')]).toEqual([9, [7, 2], [8, 2]]);
    expect(await shop.report(id, 10, 2)).toMatchObject(refused('MATERIALS_MISSING', expect.stringMatching(/LEG[^]*\b1\b/)));
    await shop.did(id, 10, 2, 0, { report_anyway: true });
    expect([await both('taken'), await both('owed'), await onHand('LEG'), await both('reserved')]).toEqual([[7, 2], [1, 0], 0, [0, 0]]);
    await shop.receive('MAIN', [{ item: 'LEG', quantity: 1 }]);
    await shop.did(id, 10, 0, 0, { minutes: 5 });
    expect([await both('taken'), await both('owed'), await onHand('LEG')]).toEqual([[8, 2], [0, 0], 0]);
  });

  it('EX-04-127 the glue of the other line', async () => {
    await shop.holds({ GLUE: 5 });
    const { id, number } = await shop.released('TOP', 10, { bill: null, lines: [0.3, 0.4].map((base_quantity) => ({ item: 'GLUE', base_quantity, how_taken: 'by_hand' })) });
    const both = async (field: string) => (await shop.materials(id)).map((line) => Number(line[`${field}_quantity`]));
    expect(await both('reserved')).toEqual([3, 2]);
    await shop.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 1 }]);
    expect(await shop.free('GLUE')).toBe(1);
    const glue = (material: number, quantity: number) => ({ material, item: 'GLUE', batch: 'L1', quantity });
    expect(await shop.issues.post(await shop.issues.draftIssue(id, { lines: [glue(2, 4)] }))).toMatchObject({ code: 'RESERVED_FOR_OTHERS', message: expect.stringContaining(number) });
    expect(await shop.issues.post(await shop.issues.draftIssue(id, { lines: [glue(1, 1), glue(2, 4)] }))).not.toHaveProperty('code');
    expect([(await shop.onHand())['GLUE L1 MAIN'], await both('reserved'), await shop.free('GLUE'), await both('still_needed')]).toEqual([1, [1, 0], 0, [2, 0]]);
  });

  it('rule 124: an order can use its own also when more is reserved than there is', async () => {
    await shop.holds({ ...FULL, LEG: 40 });
    const { id } = await shop.released('DESK', 10);
    await shop.issue('MAIN', [{ item: 'LEG', quantity: 30 }], { reason: 'scrap' });
    await shop.issues.issued(id, [{ item: 'LEG', quantity: 1 }]);
    await shop.did(id, 10, 2);
    expect([await onHand('LEG'), await shop.at(id, 'LEG')]).toEqual([1, 31]);
  });

  it('rule 124: what is issued from another warehouse uses no reservation, which is only cut to what is still needed', async () => {
    await shop.holds({ GLUE: 1 });
    await shop.receive('SHOP', [{ item: 'GLUE', batch: 'L1', quantity: 2 }]);
    const { id } = await shop.released('DESK', 10);
    expect(await shop.at(id, 'GLUE')).toBe(0.5);
    await shop.issues.issued(id, [{ item: 'GLUE', batch: 'L1', quantity: 0.3 }], { warehouse: 'SHOP' });
    expect([await shop.at(id, 'GLUE'), await shop.at(id, 'GLUE', 'still_needed')]).toEqual([0.2, 0.2]);
    const issue = await shop.issues.issued(id, [{ item: 'GLUE', batch: 'L1', quantity: 0.2 }], { warehouse: 'SHOP' });
    expect([await shop.at(id, 'GLUE'), await shop.free('GLUE')]).toEqual([0, 1]);
    // What comes back is needed again, and waits for the next run of the job.
    expect(await shop.issues.reverse(issue)).not.toHaveProperty('code');
    expect([await shop.at(id, 'GLUE'), await shop.at(id, 'GLUE', 'still_needed')]).toEqual([0, 0.2]);
    await shop.shareOut();
    expect(await shop.at(id, 'GLUE')).toBe(0.2);
  });

  it('rule 124: the reservation of a deleted material is free', async () => {
    await shop.holds({ ...FULL, LEG: 50 });
    const { id } = await shop.released('DESK', 10);
    await shop.reopen(id);
    expect(await shop.remove('erp_work_order_material', (await shop.material(id, 'LEG')).id)).toMatchObject({ ok: true });
    expect(await shop.free('LEG')).toBe(50);
  });

  it('rule 125: on the same day and time a sales order goes first, an earlier Release before a later one, and a material without a day last', async () => {
    const { LEG, ...others } = FULL;
    await shop.holds(others);
    const late = await shop.released('DESK', 1);
    const [first, second] = [await shop.released('DESK', 1, { start_on: day(2) }), await shop.released('DESK', 1, { start_on: day(2) })];
    const sold = await shop.orders.confirmed('sales', { with: 'NORTH', lines: [{ item: 'LEG', quantity: 4, promised_on: day(2) }] });
    const moment = '2026-01-05T08:00:00.000Z';
    await shop.write('erp_work_order', { id: second.id, first_released_at: moment });
    await shop.write('erp_sales_order', { id: sold.id, first_confirmed_at: moment });
    const has = async () => [await shop.reservedFor(sold.lines[0]), await shop.at(second.id, 'LEG'), await shop.at(first.id, 'LEG'), await shop.at(late.id, 'LEG')];
    for (const [quantity, reserved] of [[4, [4, 0, 0, 0]], [4, [4, 4, 0, 0]], [6, [4, 4, 4, 2]]] as [number, number[]][]) {
      await shop.holds({ LEG: quantity });
      await shop.shareOut();
      expect(await has()).toEqual(reserved);
    }
  });

  it('Release says what is reserved for other orders, and Check Materials counts what the order has itself', async () => {
    await shop.holds({ ...FULL, LEG: 50 });
    const a = await shop.released('DESK', 10);
    const b = await shop.draft('DESK', 5);
    expect(await shop.good(shop.tryRelease(b.id))).toMatchObject({ outcome: 'reserved', reserved: 'LEG 10 (MAIN)' });
    const check = async (order: string) => {
      const { data } = await shop.press('erp_work_order', 'erp_check_materials', order, 'shopFloor');
      const { needed, there, short } = data.materials.find(({ item }: { item: string }) => item === 'LEG');
      return [needed, there, short].map(Number);
    };
    expect([await check(a.id), await check(b.id)]).toEqual([[40, 40, 0], [20, 10, 10]]);
  });

  it('Reserved beyond Stock and a delivery name the work order that holds the goods', async () => {
    await shop.holds({ ...FULL, LEG: 50 });
    const { id, number } = await shop.released('DESK', 10);
    const sold = await shop.orders.confirmed('sales', { with: 'NORTH', lines: [{ item: 'LEG', quantity: 20 }] });
    expect(await shop.reservedFor(sold.lines[0])).toBe(10);
    expect(await shop.orders.deliver(sold.lines[0], 11)).toMatchObject(refused('RESERVED_FOR_OTHERS', expect.stringContaining(number)));
    await shop.orders.did('sales', 'release', sold, {}, 'manager');
    await shop.issue('MAIN', [{ item: 'LEG', quantity: 20 }], { reason: 'scrap' });
    expect(await shop.press('erp_sales_order', 'erp_deliver', sold.id, 'clerk')).toMatchObject(refused('NOTHING_TO_DELIVER', expect.stringContaining(number)));
    const list = await shop.call('sales', 'POST', '/actions/erp_sales_order_line/erp_reserved_beyond_stock', { params: {} });
    expect(list.data.beyond).toEqual([{ item: 'LEG', warehouse: 'MAIN', usable: 30, reserved: 40, orders: [number] }].map((row) => expect.objectContaining({ ...row, usable: '30', reserved: '40' })));
    expect(await shop.at(id, 'LEG')).toBe(40);
  });

  it('Free Materials on ticked materials of several orders gives back only theirs, and sets these orders to by hand', async () => {
    await shop.holds({ ...FULL, LEG: 60 });
    const [a, b, c] = [await shop.released('DESK', 10), await shop.released('DESK', 5), await shop.released('DESK', 1)];
    const ticked = await Promise.all([shop.material(a.id, 'LEG'), shop.material(b.id, 'TOP')]);
    expect(await shop.pressTicked('erp_work_order_material', 'erp_free_material_lines', ticked.map(({ id }) => id), 'manager')).toMatchObject({ ok: true });
    expect([await shop.at(a.id, 'LEG'), await shop.at(a.id, 'TOP'), await shop.at(b.id, 'LEG'), await shop.at(b.id, 'TOP')]).toEqual([0, 10, 20, 0]);
    expect(await Promise.all([a, b, c].map(async ({ id }) => (await shop.order(id)).reserve_stock))).toEqual(['by_hand', 'by_hand', 'when_released']);
    await shop.shareOut();
    // C had come too late for legs, and now gets its 4.
    expect([await shop.at(a.id, 'LEG'), await shop.at(c.id, 'LEG'), await shop.free('LEG')]).toEqual([0, 4, 36]);
    // An order that is over is refused, and then nothing is given back for the others either.
    expect(await shop.tryCancel(c.id)).toMatchObject({ ok: true });
    const mixed = [(await shop.material(b.id, 'LEG')).id, (await shop.material(c.id, 'LEG')).id];
    expect(await shop.pressTicked('erp_work_order_material', 'erp_free_material_lines', mixed, 'production')).toMatchObject(refused('WORK_ORDER_IS_CANCELLED'));
    expect(await shop.at(b.id, 'LEG')).toBe(20);
  });

  // Who may press *Make What Is Missing*: test/making/missing/examples.test.ts.
  it('EX-04-96 who may, with orders', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 1);
    const sold = await shop.orders.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1, price: 1234.56 }] });
    const opens = (by: Role) => shop.call(by, 'GET', `/data/erp_sales_order_line/${sold.lines[0]}`);
    const [production, sales] = [await opens('production'), await opens('sales')];
    expect([production.ok, 'price' in production.data.record, Number(sales.data.record.price)]).toEqual([true, false, 1234.56]);
    expect(await shop.call('production', 'GET', `/data/erp_sales_order/${sold.id}`)).toMatchObject({ ok: true });
    expect(await shop.call('shopFloor', 'GET', `/data/erp_sales_order/${sold.id}`)).toMatchObject({ ok: false, status: 403 });
    expect(await shop.tryReserve(id, 'shopFloor')).toMatchObject({ ok: false, status: 403 });
    expect(await shop.at(id, 'LEG')).toBe(4);
    expect(await shop.tryFree(id, 'manager')).toMatchObject({ ok: true });
    expect(await shop.at(id, 'LEG')).toBe(0);
  });
});
