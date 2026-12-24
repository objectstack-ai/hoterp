import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../../objectstack.config';
import { batches } from '../../../src/data/batches';
import { billsOfMaterials } from '../../../src/data/making/bills';
import { productionReports } from '../../../src/data/making/reports';
import { workOrders } from '../../../src/data/making/work-orders';
import { masterData } from '../../../src/data/master-data';
import { postedStock } from '../../../src/data/posted-stock';
import { openFloor, refused, type Floor } from './floor';

/** The two drafts as a development server loads them, on the stock and the orders of the demo company. */
describe('The reports of the demo company', () => {
  const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
  let shop: Floor;
  beforeAll(async () => {
    shop = await openFloor({ ...config, data: [staff, ...masterData, ...batches, ...postedStock, ...billsOfMaterials, ...workOrders, ...productionReports] } as typeof config);
    for (const [object, code] of Object.entries({ erp_item: 'code', erp_warehouse: 'code', erp_batch: 'batch_number' })) for (const row of await shop.rows(object)) shop.know(row[code], row.id);
  });
  afterAll(() => shop?.close());

  it('the draft can be posted as it is', async () => {
    const { product, base_unit, status } = await shop.reportOf('demo-report-desks');
    expect([shop.codeOf(product), base_unit, status]).toEqual(['DSK-120', 'H87', 'draft']);
    const before = await shop.onHand();
    await shop.good(shop.postReport('demo-report-desks', 'production'));
    expect(await shop.progress('demo-work-order-coworking', 10)).toEqual([4, 0, 85, 8, 8]);
    expect(before['BRD-OAK-18 WORKSHOP'] - (await shop.onHand())['BRD-OAK-18 WORKSHOP']).toBe(3);
    await shop.addsUp();
    await shop.workAddsUp();
  });

  it('somebody is at work, and only they or Production can stop', async () => {
    const { started_key, person, operation, started_at } = await shop.reportOf('demo-report-chairs');
    expect(started_key).toBe(`${operation}|${person}`);
    expect(Date.now() - Date.parse(started_at)).toBeGreaterThan(20 * 60_000);
    expect(await shop.stop('demo-report-chairs')).toMatchObject(refused('STARTED_BY_ANOTHER', expect.stringContaining('Marcus Reyes')));
    await shop.good(shop.stop('demo-report-chairs', 'production'));
  });
});
