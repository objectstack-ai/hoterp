import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import type { Answer, User } from '../kit/app';
import { outcomes } from '../kit/concurrency';
import { ordering } from '../outside/ordering';
import { runShop } from '../outside/shop';

const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
const jitter = (most: number) => later(Math.random() * most);
const said = (answers: Answer[]) => answers.map(({ code, message }) => `${code} ${message}`).join();
const ROUNDS = 20;

/** Ordering outside work with several people at once: rules 273 and 278, and *Order of writes* of docs/stages/05/design.md. */
describe('ordering outside work on PostgreSQL', () => {
  let room: Awaited<ReturnType<typeof runShop>> & ReturnType<typeof ordering>;
  let makers: User[];
  let buyers: User[];
  let leads: User[];
  beforeAll(async () => {
    const shop = await runShop();
    room = { ...shop, ...ordering(shop) };
    await room.ready();
    await room.receive('MAIN', [{ item: 'TUBE', quantity: 100_000 }]);
    [makers, buyers, leads] = [await room.app.users(3, 'erp_shop_floor'), await room.app.users(5, 'erp_purchasing'), await room.app.users(2, 'erp_production')];
  });
  afterAll(async () => {
    // The database broke no deadlock, also none that was tried again.
    if (room) expect(room.app.serverLog()).not.toMatch(/deadlock/i);
    await room?.close();
  });

  /** Plays 20 rounds, and says how often each thing happened. After them every number that is kept is what it has to be. */
  const rounds = async (play: (round: number) => Promise<string>) => {
    const seen: Record<string, number> = {};
    for (let round = 0; round < ROUNDS; round++) {
      const what = await play(round);
      seen[what] = (seen[what] ?? 0) + 1;
    }
    console.log(`${expect.getState().currentTestName!.split(' > ').at(-1)}: ${JSON.stringify(seen)}`);
    await room.workAddsUp();
    return seen;
  };
  const both = (...calls: (() => Promise<Answer>)[]) => Promise.all(calls.map((call) => jitter(60).then(call)));

  it('of five people who order the same operations at the same moment one gets the drafts', () =>
    rounds(async () => {
      const works = [(await room.usualOrder()).id, (await room.usualOrder(8, 0)).id];
      const answers = await Promise.all(buyers.map((by, i) => jitter(40).then(() => room.tryOrder(i % 2 ? [...works].reverse() : works, 20, by))));
      expect(outcomes(answers), said(answers)).toEqual({ ok: 1, NO_OUTSIDE_WORK_TO_ORDER: 4 });
      for (const [i, work] of works.entries())
        expect((await room.rows('erp_purchase_order_line', { work_order_operation: (await room.operation(work, 20)).id })).map(({ quantity }) => Number(quantity))).toEqual([[20], [8]][i]);
      return 'one draft for both work orders';
    }).then(() => undefined), 600_000);

  it('Order Outside Work beside reports of an order that is made for the other one, which hold both work orders (rule 126)', () =>
    rounds(async (round) => {
      // The other one takes FRAME, and coats them again.
      const wants = async () => {
        const other = await room.draftWorkOrder({ product: 'FRAME', quantity: 20, bill: null });
        const steps = { work_order: other.id, operation_number: 20, name: 'Coat', service: room.idOf('COATING'), supplier: room.idOf('Bright Coating') };
        await room.create('production', 'erp_work_order_operation', steps);
        const { id: material } = await room.create('production', 'erp_work_order_material', { work_order: other.id, item: room.idOf('FRAME'), base_quantity: 1, how_taken: 'by_hand' });
        return { ...other, material: material as string };
      };
      // Its id is the lower one in half of the rounds, or about that: ids are not given in order.
      const early = round % 2 ? await wants() : undefined;
      const mine = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
      const other = early ?? (await wants());
      await room.good(room.call('production', 'PATCH', `/data/erp_work_order/${mine.id}`, { work_order_material: other.material }));
      for (const { id } of [mine, other]) await room.good(room.release(id));
      const coats = [(await room.operation(mine.id, 20)).id, (await room.operation(other.id, 20)).id];
      const answers = await Promise.all([
        jitter(40).then(() => room.pressTicked('erp_work_order_operation', 'erp_order_outside_work', coats, buyers[0])),
        jitter(40).then(() => room.pressTicked('erp_work_order_operation', 'erp_order_outside_work', [...coats].reverse(), buyers[1])),
        ...makers.slice(0, 3).map((maker) => jitter(40).then(() => room.report(mine.id, 10, 2, {}, maker))),
      ]);
      // One of the two who order gets all of it, and the other finds nothing left.
      expect(outcomes(answers), said(answers)).toEqual({ ok: 4, NO_OUTSIDE_WORK_TO_ORDER: 1 });
      for (const coat of coats) expect((await room.rows('erp_purchase_order_line', { work_order_operation: coat })).map(({ quantity }) => Number(quantity))).toEqual([20]);
      expect(Number((await room.operation(mine.id, 10)).good_quantity)).toBe(6);
      return 'one draft for both, and three reports';
    }).then(() => undefined), 600_000);

  it('another supplier for the operation, while somebody adds a line for it and confirms', () =>
    rounds(async () => {
      const { id } = await room.usualOrder();
      await room.good(room.reopen(id));
      const order = await room.purchase('Bright Coating', []);
      const confirm = async () => {
        const added = await room.addLine(order.id, { for: [id], quantity: 20 });
        return added.ok ? room.confirmOrder(order.id, buyers[0]) : added;
      };
      const [confirmed, changed] = await Promise.all([confirm(), later(Math.random() * 150).then(() => room.change(id, 20, { supplier: room.idOf('Oak Works') }))]);
      // Never both: a confirmed line is for the supplier of its operation.
      expect([confirmed.ok, changed.ok].filter(Boolean), said([confirmed, changed])).toHaveLength(1);
      if (!confirmed.ok) expect(confirmed.code).toBe('LINE_NOT_FOR_OPERATION');
      return confirmed.ok ? 'confirmed, and the change refused' : 'changed, and Confirm refused';
    }).then(() => undefined), 600_000);

  it('Confirm beside reports of the operation before', () =>
    rounds(async () => {
      const { id } = await room.usualOrder(20, 0);
      const order = await room.purchase('Bright Coating', [{ for: [id], quantity: 20 }]);
      const answers = await both(() => room.confirmOrder(order.id, buyers[0]), ...makers.map((maker) => () => room.report(id, 10, 4, {}, maker)));
      expect(outcomes(answers), said(answers)).toEqual({ ok: 4 });
      expect(await room.numbers(id)).toEqual([20, 20, 0, 0]);
      expect(Number((await room.operation(id, 20)).to_send_quantity)).toBe(12);
      return 'both';
    }).then(() => undefined), 600_000);

  it('Confirm beside Finish of the work order: Finish names the purchase order, or Confirm is refused', async () => {
    const seen = await rounds(async () => {
      const { id } = await room.usualOrder();
      const order = await room.purchase('Bright Coating', [{ for: [id], quantity: 20 }]);
      const [confirmed, finished] = await both(() => room.confirmOrder(order.id, buyers[0]), () => room.press('erp_work_order', 'erp_finish_work_order', id, leads[0], { finish_anyway: true }));
      expect(finished.ok, said([finished])).toBe(true);
      if (!confirmed.ok) {
        expect(confirmed.code, said([confirmed])).toBe('LINE_NOT_FOR_OPERATION');
        expect(await room.numbers(id)).toEqual([0, 0, 0, 0]);
        return 'finished, and Confirm refused';
      }
      expect((finished.data.result ?? finished.data).purchase_orders).toBe(order.number);
      expect(await room.numbers(id)).toEqual([20, 0, 0, 20]);
      return 'confirmed, and named by Finish';
    });
    expect(Object.keys(seen).length).toBeGreaterThan(0);
  }, 600_000);

  it('Confirm beside Reopen of a closed purchase order for the same operation, and of the same one', () =>
    rounds(async () => {
      const { id } = await room.usualOrder();
      const closed = await room.confirmedPurchase('Bright Coating', [{ for: [id], quantity: 5 }]);
      await room.good(room.closeOrder(closed.id));
      const draft = await room.purchase('Bright Coating', [{ for: [id], quantity: 15 }]);
      const [reopened, confirmed, again] = await both(() => room.reopenOrder(closed.id, buyers[0]), () => room.confirmOrder(draft.id, buyers[1]), () => room.confirmOrder(closed.id, buyers[2]));
      expect([reopened.ok, confirmed.ok], said([reopened, confirmed])).toEqual([true, true]);
      if (!again.ok) expect(again.code, said([again])).toBe('ORDER_IS_CLOSED');
      expect(await room.numbers(id)).toEqual([20, 20, 0, 0]);
      return again.ok ? 'reopened, then confirmed again' : 'only reopened';
    }).then(() => undefined), 600_000);

  it('a line is deleted beside a report, and Close and Confirm beside Release of the work order', () =>
    rounds(async () => {
      const { id } = await room.usualOrder(20, 0);
      const order = await room.confirmedPurchase('Bright Coating', [{ for: [id], quantity: 20 }, { item: 'HANGER', quantity: 1, price: 1, warehouse: room.idOf('MAIN') }]);
      await room.good(room.reopenOrder(order.id));
      const first = await both(() => buyers[0].call('DELETE', `/data/erp_purchase_order_line/${order.lines[0]}`), () => room.report(id, 10, 4, {}, makers[0]));
      expect(outcomes(first), said(first)).toEqual({ ok: 2 });
      expect(await room.numbers(id)).toEqual([0, 20, 20, 0]);

      const early = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
      const other = await room.confirmedPurchase('Bright Coating', [{ for: [early.id], quantity: 25 }]);
      const second = await both(() => room.closeOrder(other.id, buyers[0]), () => room.press('erp_work_order', 'erp_release_work_order', early.id, leads[0]));
      expect(outcomes(second), said(second)).toEqual({ ok: 2 });
      expect(await room.numbers(early.id)).toEqual([0, 20, 20, 0]);

      const third = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
      const booked = await room.purchase('Bright Coating', [{ for: [third.id], quantity: 15, expected_on: day(5) }]);
      const last = await both(() => room.confirmOrder(booked.id, buyers[0]), () => room.press('erp_work_order', 'erp_release_work_order', third.id, leads[0]));
      expect(outcomes(last), said(last)).toEqual({ ok: 2 });
      expect(await room.numbers(third.id)).toEqual([15, 20, 5, 0]);
      expect(await room.expectedOn(third.id)).toBe(day(5));
      return 'all six';
    }).then(() => undefined), 600_000);
});
