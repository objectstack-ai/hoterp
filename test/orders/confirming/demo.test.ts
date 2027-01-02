import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../../objectstack.config';
import { openOrderroom } from '../orderroom';
import { confirming } from './acts';

/** The orders of Maple Lane Furniture are data. Here it is seen that they are what the buttons write. */
describe('The orders of the demo company', () => {
  const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
  let room: Awaited<ReturnType<typeof openOrderroom>> & ReturnType<typeof confirming>;
  beforeAll(async () => {
    const opened = await openOrderroom({ ...config, data: [staff, ...config.data!] } as typeof config);
    room = { ...opened, ...confirming(opened) };
    // One customer is above the limit and one on hold (test/money/credit/demo.test.ts). Here it is about the orders.
    for (const { id } of await room.rows('erp_customer')) expect(await room.call('accountsManager', 'PATCH', `/data/erp_customer/${id}`, { credit_limit: null, on_hold: false })).toMatchObject({ ok: true });
  });
  afterAll(() => room?.close());
  const SIDES = ['sales', 'purchase'] as const;

  it('are there in every state, some reserved in part, and add up', async () => {
    for (const side of SIDES) expect(new Set((await room.rows(`erp_${side}_order`)).map(({ status }) => status))).toEqual(new Set(['draft', 'confirmed', 'closed', 'cancelled']));
    await room.ordersAddUp();
    const reserved = (await room.rows('erp_sales_order_line')).filter((line) => Number(line.reserved_quantity) > 0);
    expect(reserved.some((line) => Number(line.reserved_quantity) < Number(line.open_quantity))).toBe(true);
    const onHand = await room.rows('erp_stock_balance');
    for (const { item, warehouse } of reserved) {
      const sum = (rows: Record<string, any>[], field: string) => rows.filter((row) => row.item === item && row.warehouse === warehouse).reduce((total, row) => total + Number(row[field]), 0);
      expect(sum(reserved, 'reserved_quantity')).toBeLessThanOrEqual(sum(onHand, 'on_hand'));
    }
  });

  it.each(SIDES)('are left as they are when they are reopened and confirmed once more: %s', async (side) => {
    // What an order went on with is not in what is saved: test/mixed/saved-rows.ts.
    const changing = ['updated_at', 'updated_by', 'revision', 'went_on_version'];
    const stored = async (id: string) => {
      const rows = [await room.head(side, { id }), ...(await room.rows(`erp_${side}_order_line`, { [`${side}_order`]: id })).sort((a, b) => a.line_number - b.line_number)];
      return rows.map((row) => Object.fromEntries(Object.entries(row).filter(([field]) => !changing.includes(field))));
    };
    const confirmed = await room.rows(`erp_${side}_order`, { status: 'confirmed' });
    expect(confirmed.length).toBeGreaterThan(1);
    for (const { id, order_number } of confirmed) {
      const before = await stored(id);
      await room.did(side, 'reopen', { id });
      await room.did(side, 'confirm', { id });
      expect(await stored(id), order_number).toEqual(before);
    }
  }, 120_000); // every confirmed order one by one: 20 seconds with nothing beside it, over 30 with other files

  it('have drafts that can be confirmed', async () => {
    for (const side of SIDES) for (const order of await room.rows(`erp_${side}_order`, { status: 'draft' })) await room.did(side, 'confirm', order as { id: string });
    await room.ordersAddUp();
  });
});
