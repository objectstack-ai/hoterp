import { beforeAll, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { outcomes } from '../kit/concurrency';
import { said, severalInTheShop } from '../outside/at-once';

/** Confirming, reopening and closing a purchase order for outside work beside others: rules 273 and 278, and *Order of writes* of docs/stages/05/design.md. The first half is in outside-ordering.test.ts. */
describe('confirming orders for outside work on PostgreSQL', () => {
  const { here, rounds, both } = severalInTheShop();
  let room: (typeof here)['room'];
  let makers: (typeof here)['makers'];
  let buyers: (typeof here)['buyers'];
  let leads: (typeof here)['leads'];
  beforeAll(() => void ({ room, makers, buyers, leads } = here));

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
