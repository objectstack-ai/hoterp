import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openOrderCosts } from '../costs/order-costs-room';
import { checking } from './checking';

/** Rule 401 of docs/stages/07/design.md for what items are worth: what the costing job has still to do is no difference. And who sees such a number. */
describe('The check of what is kept, on costs', () => {
  let room: Awaited<ReturnType<typeof openOrderCosts>>;
  let acts: ReturnType<typeof checking>;
  beforeAll(async () => {
    room = await openOrderCosts();
    acts = checking(room);
    await room.currency('USD');
    await room.start();
    await room.full();
  });
  afterAll(() => room?.close());
  const worth = async (item: string) => (await room.itemCosts()).get(item)!;

  it('an item whose work order waits to be valued is not looked at until it was', async () => {
    const { id } = await room.released('DESK', 10);
    await room.did(id, 10, 10, 130);
    await room.did(id, 20, 10, 30);
    await room.earlier(60);
    await room.run();
    expect(await acts.differences()).toEqual([]);

    await acts.spoil('erp_item_cost', (await worth('DESK')).id, 'value', 7);
    // More was used for the order: nothing is posted of DESK itself, and its cost is out of date all the same.
    await room.issued(id, [{ item: 'LEG', quantity: 2 }], { date: day(0) });
    expect(await acts.differences()).toEqual([]);

    await room.run();
    await room.earlier(60);
    await room.run();
    expect(await acts.differences()).toMatchObject([['cost_value', 'DESK · Desk', null, null]]);
  });

  it('what an item is worth is shown only to whoever sees costs', async () => {
    const [{ value_kept, value_worked_out }] = await room.rows('erp_difference', { status: 'open' });
    expect(Number(value_kept) - Number(value_worked_out)).toBe(7);
    const email = 'own_accounts@example.com';
    (room.tokens as Record<string, unknown>)[email] = await room.stack.signUp(email);
    const [{ id: user_id }] = await room.rows('sys_user', { email });
    await room.stack.seed('sys_user_permission_set', [{ user_id, permission_set: 'own_accounts' }]);
    const read = async (by: string) => (await room.call(by as never, 'GET', '/data/erp_difference')).data.records.map((row: Record<string, unknown>) => [row.record_name, row.value_kept ?? null, row.value_worked_out ?? null, row.kept ?? null]);
    expect(await read('accounts')).toEqual([['DESK · Desk', value_kept, value_worked_out, null]]);
    expect(await read(email)).toEqual([['DESK · Desk', null, null, null]]);
  });
});
