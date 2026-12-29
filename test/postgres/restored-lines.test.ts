import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { runOrderroom } from '../orders/orderroom';

/** Rule 25a of docs/stages/01/design.md: a line comes back only to a draft that may still be changed, also when somebody confirms or posts it in the same instant. */
describe('A line comes back from the recycle bin while its draft is confirmed or posted', () => {
  let room: Awaited<ReturnType<typeof runOrderroom>>;
  beforeAll(async () => {
    room = await runOrderroom();
  });
  afterAll(() => room?.close());
  afterEach(() => room.ordersAddUp());
  const ROUNDS = 40;

  /** Deletes a line, and then restores it beside `closes`. Answers whether it came back. */
  const beside = async (object: string, line: string, round: number, closes: () => Promise<{ ok: boolean; message?: string }>) => {
    const { owner } = room.app;
    expect(await owner.call('DELETE', `/data/${object}/${line}`)).toMatchObject({ ok: true });
    const [entry] = await room.rows('sys_recycle_bin', { object_name: object, record_id: line });
    // A restore is quicker than Confirm and Post, so it begins at another moment of them in each round.
    const later = new Promise((begin) => setTimeout(begin, round * 5));
    const [restored, closed] = await Promise.all([later.then(() => owner.call('POST', `/data/${object}/recycle-bin/${entry.id}/restore`, {})), closes()]);
    expect(closed.ok, closed.message).toBe(true);
    const there = (await room.rows(object, { id: line })).length === 1;
    expect(there).toBe(restored.ok);
    return there;
  };

  it.each([['sales', 'NORTH', 'sales'], ['purchase', 'MILL', 'purchasing']] as const)('an order of %s is held while its line comes back', async (side, one, by) => {
    const object = `erp_${side}_order`;
    for (let round = 0; round < ROUNDS; round++) {
      const { id, lines } = await room.draftOrder(side, { with: one, lines: [{ item: 'DESK', quantity: 1, price: 100 }, { item: 'SCREW', quantity: 1, price: 5 }] });
      const there = await beside(`${object}_line`, lines[1], round, () => room.press(object, `erp_confirm_${side}_order`, id, by));
      const now = await room.rows(`${object}_line`, { [object.slice(4)]: id });
      expect(now.map(({ confirmed }) => Boolean(confirmed))).toEqual(there ? [true, true] : [true]);
      expect(Number((await room.rows(object, { id }))[0].total)).toBe(there ? 105 : 100);
    }
  });

  it('a movement is held while its line comes back', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { id } = await room.create('manager', 'erp_stock_movement', { movement_type: 'receipt', reason: 'found', to_warehouse: room.idOf('MAIN') });
      const [, line] = [await room.create('manager', 'erp_stock_movement_line', { stock_movement: id, item: room.idOf('DESK'), quantity: 1 }), await room.create('manager', 'erp_stock_movement_line', { stock_movement: id, item: room.idOf('SCREW'), quantity: 1 })];
      const there = await beside('erp_stock_movement_line', line.id, round, () => room.press('erp_stock_movement', 'erp_post_movement', id, 'manager'));
      expect(await room.rows('erp_stock_ledger', { source_record: id })).toHaveLength(there ? 2 : 1);
    }
    await room.addsUp();
  });
});
