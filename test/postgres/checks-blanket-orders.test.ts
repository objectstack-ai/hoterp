import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { User } from '../kit/app';
import { allAtOnce } from '../kit/concurrency';
import { blankets } from '../orders/blanket/acts';
import { runOrderroom } from '../orders/orderroom';

/** Rule 404 of docs/stages/07/design.md for blanket orders, at the same moment: what is taken of one is rebuilt while others confirm orders that take of it, and none of these is lost. */
describe('What is taken of a blanket order, rebuilt beside those who order', () => {
  const open = async () => {
    const orders = await runOrderroom('test/costs/objectstack.config.ts');
    return { ...orders, ...blankets(orders) };
  };
  let room: Awaited<ReturnType<typeof open>>;
  let sellers: User[];
  let manager: User;
  beforeAll(async () => {
    room = await open();
    sellers = await room.app.users(4, 'erp_sales');
    [manager] = await room.app.users(1, 'erp_stock_manager');
  });
  afterAll(() => room?.close());

  it('ten times over', async () => {
    const blanket = await room.ba({ lines: [{ item: 'DESK', quantity: 1000, price: 90 }] });
    const [line] = blanket.lines;
    const orders = await Promise.all(sellers.map((_, i) => room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1 + i, price: null }] })));
    const found = async () => {
      const { data } = await room.call('manager', 'POST', '/actions/erp_check/erp_check_now', { params: {} });
      await vi.waitFor(async () => expect((await room.rows('erp_check', { check_number: data.check }))[0]).toMatchObject({ status: 'done' }), { timeout: 60_000, interval: 200 });
      return room.rows('erp_difference', { status: 'open' });
    };
    const quantity = (order: number, round: number) => 1 + order + round;
    for (let round = 0; round < 10; round++) {
      // A reopened order keeps what it takes until it is confirmed again.
      if (round) for (const [i, order] of orders.entries()) {
        expect(await room.press('erp_sales_order', 'erp_reopen_sales_order', order.id, sellers[i])).toMatchObject({ ok: true });
        await room.change('sales', order.lines[0], { quantity: quantity(i, round) });
      }
      await room.app.database.query(`update erp_blanket_sales_order_line set taken_quantity = taken_quantity + 7 where id = '${line}'`);
      const wrong = await found();
      expect(wrong.map(({ kind, kept, worked_out }) => [kind, Number(kept) - Number(worked_out)]), `round ${round}`).toEqual([['taken', 7]]);
      const [rebuilt, ...others] = await allAtOnce([manager, ...sellers], (by, i) => by === manager
        ? by.call('POST', '/actions/erp_difference/erp_rebuild', { params: { _selectedIds: [wrong[0].id], note: 'Counted' } })
        : room.press('erp_sales_order', 'erp_confirm_sales_order', orders[i - 1].id, by));
      expect(rebuilt, rebuilt.message).toMatchObject({ ok: true, data: { rebuilt: 1 } });
      for (const answer of others) expect(answer, answer.message).toMatchObject({ ok: true });
      expect((await room.state('sales', blanket)).taken, `round ${round}`).toBe(orders.reduce((sum, _, i) => sum + quantity(i, round), 0));
      expect(await found()).toEqual([]);
    }
  }, 300_000);
});
