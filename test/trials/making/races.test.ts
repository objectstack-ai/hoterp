import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UNITS } from '../../fixtures/stock-company';
import { allAtOnce, outcomes } from '../../kit/concurrency';
import type { User } from '../../kit/app';
import { runWorkshop } from '../../making/workshop';
import { orderroom } from '../../orders/orderroom';

const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
const jitter = () => later(Math.random() * 25);

// The races under *To try in the skeleton PR* of docs/stages/04/design.md, with the probes beside this file and `up_to` of src/posting/posting.ts.
// What came out is in docs/stages/04/trials.md.
describe('production with several people at once', () => {
  let room: Awaited<ReturnType<typeof runWorkshop>>;
  let makers: User[];
  let sales: User[];
  let next = 0;
  beforeAll(async () => {
    room = await runWorkshop('test/trials/making/objectstack.config.ts');
    makers = await room.app.users(40, 'erp_shop_floor');
    sales = await room.app.users(10, 'erp_sales');
  });
  afterAll(() => room?.close());

  const newItem = async (batch_tracked = false) => {
    const code = `T${++next}`;
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: UNITS.piece, decimals: 0, batch_tracked })).id);
    return code;
  };
  /** A released order with one operation. Materials are taken when it is reported. */
  const order = async (product: string, quantity: number, materials: Record<string, number>, operations = ['Make']) => {
    const { id } = await room.draftWorkOrder({ product, quantity });
    const steps: string[] = [];
    for (const [i, name] of operations.entries()) steps.push((await room.create('production', 'erp_work_order_operation', { work_order: id, operation_number: (i + 1) * 10, name, reported: true })).id);
    for (const [item, base_quantity] of Object.entries(materials)) await room.create('production', 'erp_work_order_material', { work_order: id, item: room.idOf(item), base_quantity, how_taken: 'when_reported' });
    const released = await room.press('erp_work_order', 'probe_release', id, 'production');
    expect(released.ok, `${released.code} ${released.message}`).toBe(true);
    return { id, steps };
  };
  const report = (step: string, good_quantity: number, by: User, others = {}) => room.press('erp_work_order_operation', 'probe_report', step, by, { good_quantity, ...others });
  const materialOf = async (work_order: string) => (await room.rows('erp_work_order_material', { work_order }))[0];
  const onHand = async (item: string) => (await room.rows('erp_stock_balance', { item: room.idOf(item) })).reduce((sum, row) => sum + Number(row.on_hand), 0);

  it('two orders report anyway for the same 20 at the same moment: 20 are taken, and the rest is owed', async () => {
    let first = 0;
    for (let round = 0; round < 20; round++) {
      const [LEG, one, two] = [await newItem(), await newItem(), await newItem()];
      await room.receive('MAIN', [{ item: LEG, quantity: 20 }]);
      const orders = [await order(one, 4, { [LEG]: 4 }), await order(two, 4, { [LEG]: 4 })];
      const answers = await Promise.all(orders.map(({ steps }, i) => jitter().then(() => report(steps[0], 4, makers[i], { report_anyway: true }))));
      expect(outcomes(answers), answers.map(({ message }) => message).join()).toEqual({ ok: 2 });
      const taken = (await Promise.all(orders.map(({ id }) => materialOf(id)))).map(({ taken_quantity, owed_quantity }) => [Number(taken_quantity), Number(owed_quantity)]);
      expect(taken.map(([some]) => some).sort((a, b) => a - b)).toEqual([4, 16]);
      for (const [some, owed] of taken) expect(owed).toBe(16 - some);
      if (taken[0][0] === 16) first++;
      expect(await onHand(LEG)).toBe(0);
    }
    console.log(`report anyway, 20 rounds: the first order was faster ${first} times`);
    await room.addsUp();
  }, 300_000);

  it('40 people report 3 for one order of 50', async () => {
    for (let round = 0; round < 2; round++) {
      const [LEG, DESK] = [await newItem(), await newItem()];
      await room.receive('MAIN', [{ item: LEG, quantity: 1_000 }]);
      const { id, steps } = await order(DESK, 50, { [LEG]: 4 });
      const start = performance.now();
      expect(outcomes(await allAtOnce(makers, (by) => report(steps[0], 3, by)))).toEqual({ ok: 16, MORE_THAN_GIVEN: 24 });
      console.log(`40 reports for one order: ${Math.round(performance.now() - start)} ms`);
      expect(Number((await room.rows('erp_work_order', { id }))[0].made_quantity)).toBe(48);
      expect([await onHand(LEG), await onHand(DESK)]).toEqual([1_000 - 192, 48]);
    }
    await room.addsUp();
    await room.workAddsUp();
  }, 300_000);

  // Confirm writes the balance rows and the lock rows of what it reserves; a report writes those of its materials and of its product, in the same order of ids.
  it('reports beside sales orders that reserve the same material and the same product in batches', async () => {
    for (let round = 0; round < 10; round++) {
      const [LEG, DESK] = [await newItem(), await newItem(true)];
      await room.receive('MAIN', [{ item: LEG, quantity: 60 }]);
      const orders = await Promise.all(Array.from({ length: 10 }, () => order(DESK, 2, { [LEG]: 4 })));
      const sold = await Promise.all(sales.map((by, i) => orderroom(room).draftOrder('sales', { with: 'NORTH', lines: (i % 2 ? [LEG, DESK] : [DESK, LEG]).map((item) => ({ item, quantity: 2 })) }, by)));
      const [reported, confirmed] = await Promise.all([
        Promise.all(orders.map(({ steps }, i) => jitter().then(() => report(steps[0], 2, makers[i], { report_anyway: true })))),
        Promise.all(sold.map(({ id }, i) => jitter().then(() => room.press('erp_sales_order', 'erp_confirm_sales_order', id, sales[i])))),
      ]);
      expect(outcomes([...reported, ...confirmed]), [...reported, ...confirmed].map(({ message }) => message).join()).toEqual({ ok: 20 });
      for (const item of [LEG, DESK]) {
        const reserved = (await room.rows('erp_sales_order_line', { item: room.idOf(item) })).reduce((sum, row) => sum + Number(row.reserved_quantity), 0);
        expect(await onHand(item), `${item}: ${reserved} reserved`).toBeGreaterThanOrEqual(reserved);
      }
      expect(await onHand(DESK)).toBe(20);
    }
    for (const { id, batch_number } of await room.rows('erp_batch')) room.know(batch_number, id); // each order made one
    await room.addsUp();
  }, 300_000);

  it('Reopen against a report of the same order', async () => {
    const seen = { 'posted, then reopened': 0, 'reopened, and refused': 0 };
    for (let round = 0; round < 15; round++) {
      const [LEG, DESK] = [await newItem(), await newItem()];
      await room.receive('MAIN', [{ item: LEG, quantity: 8 }]);
      const { id, steps } = await order(DESK, 2, { [LEG]: 4 });
      const [posted, reopened] = await Promise.all([jitter().then(() => report(steps[0], 2, makers[0])), later(Math.random() * 600).then(() => room.press('erp_work_order', 'probe_reopen_work', id, 'production'))]);
      expect(reopened).toMatchObject({ ok: true, data: { reopened: true } });
      if (!posted.ok) expect(posted.code).toBe('WORK_ORDER_NOT_RELEASED');
      seen[posted.ok ? 'posted, then reopened' : 'reopened, and refused']++;
      expect(await onHand(LEG)).toBe(posted.ok ? 0 : 8);
    }
    console.log(JSON.stringify(seen));
    await room.addsUp();
  }, 300_000);
});
