import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../../objectstack.config';
import { confirming } from '../confirming/acts';
import { openOrderroom } from '../orderroom';
import { goods } from './acts';

/** The demo company has receipts and deliveries to try Post on. */
describe('The draft receipts and deliveries of the demo company', () => {
  const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
  let room: Awaited<ReturnType<typeof openOrderroom>> & ReturnType<typeof confirming> & Pick<ReturnType<typeof goods>, 'postGoods'>;
  beforeAll(async () => {
    process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it
    const opened = await openOrderroom({ ...config, data: [staff, ...config.data!] } as typeof config);
    room = { ...opened, ...confirming(opened), postGoods: goods(opened).postGoods };
  });
  afterAll(() => room?.close());

  it('have nothing that the repair after an update from 0.3.0 would change or name', async () => {
    const lines = async () => (await Promise.all(['erp_purchase_receipt_line', 'erp_delivery_line'].map((object) => room.rows(object)))).flat().map(({ id, item, unit, base_unit }) => [id, item, unit, base_unit]);
    const before = await lines();
    expect(before.length).toBeGreaterThan(50);
    await room.stack.kernel.getService<any>('job').trigger('erp_repair_lines');
    expect((await room.rows('sys_job_run', { job_name: 'erp_repair_lines' })).map(({ status, error }) => [status, error ?? null])).toEqual([['success', null]]);
    expect(await lines()).toEqual(before);
  });

  it('are numbered, know their items, and are all posted, in parts or in full', async () => {
    for (const [side, object, number] of [['purchase', 'erp_purchase_receipt', 'receipt_number'], ['sales', 'erp_delivery', 'delivery_number']] as const) {
      const drafts = (await room.rows(object, { status: 'draft' })).sort((a, b) => (a[number] < b[number] ? -1 : 1));
      expect(drafts).toHaveLength(2);
      for (const { id } of drafts) {
        const lines = await room.rows(`${object}_line`, { [object.slice(4)]: id });
        expect(lines.map(({ line_number }) => line_number).sort()).toEqual(lines.map((_, i) => i + 1));
        expect(lines.every(({ item, base_unit }) => item && base_unit)).toBe(true);
        expect(await room.postGoods(side, { id })).toMatchObject({ ok: true });
      }
    }
    await room.ordersAddUp();
    const progress = async (object: string, ids: string[]) => Promise.all(ids.map(async (id) => (await room.rows(object, { id: `maple_lane_${id}` }))[0].delivered));
    expect(await progress('erp_sales_order', ['so_library', 'so_hotel'])).toEqual(['partly', 'partly']);
    expect(await progress('erp_purchase_order', ['po_panels', 'po_fittings'])).toEqual(['all', 'partly']);
  });
});
