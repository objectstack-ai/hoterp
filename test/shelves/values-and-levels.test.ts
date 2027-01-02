import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openCosting } from '../costs/costing-room';
import { withShelves } from './shelfroom';

/** What a shelf does not change: values and reorder levels, which look at the warehouse. The numbers are those of docs/stages/07/examples.md, part 7E. */
describe('Values and reorder levels beside shelves', () => {
  const open = async () => withShelves(await openCosting());
  let room: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    room = await open();
    await room.currency('USD');
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.empty();
    await room.shelvesOfMain();
  });
  afterEach(() => room.addsUp());

  it('EX-07-152 lying on the wrong shelf', async () => {
    await room.receive('MAIN', room.linesOn(['DESK', 10, 'A1'], ['DESK', 5, 'B1']).map((line) => ({ ...line, unit_cost: 100 })));
    const count = await room.startCount();
    for (const [shelf, counted_quantity] of [['A1', 9], ['B1', 6]] as const) room.well(await room.addLine(count.id, { item: room.idOf('DESK'), shelf: room.shelfOf(shelf), counted_quantity }));
    room.well(await room.postCount(count.id));
    expect(await room.on('DESK')).toEqual({ A1: 9, B1: 6 });
    expect(await room.run()).toBeUndefined();
    const ledger = new Map((await room.rows('erp_stock_ledger')).map((row) => [row.id, row]));
    const values = await room.rows('erp_value_ledger');
    const corrected = values.filter(({ stock_ledger }) => ledger.get(stock_ledger)!.source_record === count.id).map(({ amount }) => Number(amount));
    expect(corrected.sort((a, b) => a - b)).toEqual([-100, 100]);
    expect(values.reduce((sum, { amount }) => sum + Number(amount), 0)).toBe(1500);
  });

  it('what is moved within a warehouse has no value rows', async () => {
    await room.receive('MAIN', room.linesOn(['DESK', 10, 'A1']).map((line) => ({ ...line, unit_cost: 100 })), { date: day(-1) });
    const transfer = await room.carried(['DESK', 4, 'A1', 'B1']);
    expect(await room.run()).toBeUndefined();
    const moved = (await room.rows('erp_stock_ledger', { source_record: transfer.id })).map(({ id }) => id);
    expect(moved).toHaveLength(2);
    expect((await room.rows('erp_value_ledger')).filter(({ stock_ledger }) => moved.includes(stock_ledger))).toEqual([]);
    expect(await room.itemCosts().then((costs) => Number(costs.get('DESK')!.quantity))).toBe(10);
  });

  it('EX-07-161 low or not', async () => {
    await room.put('DESK', { A1: 4, B1: 8 });
    const { id } = await room.create('manager', 'erp_reorder_level', { item: room.idOf('DESK'), warehouse: room.idOf('MAIN'), minimum: 10, target: 20 });
    const isLow = async () => {
      await room.stack.kernel.getService<any>('job').trigger('erp_check_reorder_levels');
      return room.well(await room.call('manager', 'GET', `/data/erp_reorder_level/${id}`)).record.is_low;
    };
    expect(await isLow()).toBe(false);
    await room.carried(['DESK', 4, 'A1', 'B1']);
    expect(await isLow()).toBe(false);
    await room.issue('MAIN', room.linesOn(['DESK', 3, 'B1']));
    expect(await isLow()).toBe(true);
    expect((await room.stockIn('DESK')).on_hand).toBe(9);
  });
});
