import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../../objectstack.config';
import { confirming } from '../confirming/acts';
import { goods } from '../goods/acts';
import { openOrderroom } from '../orderroom';
import { shareOut } from './share-out';

/** The demo company has an order that waits for goods, and an item of which more is reserved than can be used. */
describe('What Maple Lane Furniture has reserved', () => {
  const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
  let room: Awaited<ReturnType<typeof open>>;
  const open = async () => {
    const opened = await openOrderroom({ ...config, data: [staff, ...config.data!] } as typeof config);
    const acts = goods(opened);
    for (const [object, code] of [['erp_supplier', 'code'], ['erp_warehouse', 'code'], ['erp_batch', 'batch_number']] as const)
      for (const row of await opened.rows(object)) opened.know(row[code], row.id);
    return { ...opened, ...confirming(opened), moved: acts.moved };
  };
  beforeAll(async () => { room = await open(); });
  afterAll(() => room?.close());
  const list = async () => (await room.call('sales', 'POST', '/actions/erp_sales_order_line/erp_reserved_beyond_stock', { params: {} })).data.beyond;
  const LINE = 'maple_lane_so_glue_1';

  it('is on the list Reserved Beyond Stock, and the job changes nothing as long as nothing comes in', async () => {
    const { order_number } = await room.head('sales', { id: 'maple_lane_so_glue' });
    expect(await list()).toEqual([{ item: 'GLU-WOOD', warehouse: 'WORKSHOP', usable: '24.000', reserved: '24.500', orders: [order_number] }]);
    const before = await room.rows('erp_sales_order_line');
    await shareOut(room.stack.kernel);
    expect(await room.rows('erp_sales_order_line')).toEqual(before);
  });

  it('goes to the order it was bought for when it is received, and the list is empty then', async () => {
    expect(await room.line('sales', LINE)).toMatchObject({ open: 30, reserved: 24.5 });
    await room.moved('purchase', { with: 'S-1006', warehouse: 'WORKSHOP', lines: [{ for: 'maple_lane_po_school_glue_1', quantity: 1, unit: 'XDR', batch: 'WG-215' }] });
    expect(await room.line('sales', LINE)).toMatchObject({ open: 30, reserved: 30 });
    expect(await list()).toEqual([]);
    await room.ordersAddUp();
  });
});
