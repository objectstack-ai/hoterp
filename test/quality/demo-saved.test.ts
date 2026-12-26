import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import config from '../../objectstack.config';
import { qualityOfTheCompany } from '../../src/data/quality/company';
import { heldGoods } from '../../src/data/quality/holds';
import { inspectedMasterData, inspectionsOfTheCompany } from '../../src/data/quality/inspections';
import { day } from '../fixtures/stock-company';
import { openCompany, playInspections, type Company } from '../mixed/maple-lane-quality';
import { allRows, changedRows, savedRows } from '../mixed/saved-rows';
import { ordersOutOfBalance } from '../orders/balance-of-orders';
import { openShop } from './workshop/shop';

// The inspections of the demo company are what the real actions write when the story of test/mixed/maple-lane-quality.ts is played on the company without them, which this test does. After a change
// of the story, of the demo company or of inspections, `pnpm vitest run test/quality/demo-saved.test.ts -u` saves them anew. The files of test/outside/demo-saved.test.ts come before.
const SAVED = '../../src/data/quality/saved.json';

describe('The inspections of Maple Lane Furniture', () => {
  let company: Company;
  beforeAll(async () => {
    vi.stubEnv('OS_LOCALIZATION_CURRENCY', 'USD');
    const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
    const start = new Set(inspectedMasterData);
    const saved = new Set([...inspectionsOfTheCompany, ...heldGoods, ...qualityOfTheCompany].filter((seed) => !start.has(seed)).map((seed) => JSON.stringify(seed)));
    const without = config.data!.filter((seed) => !saved.has(JSON.stringify(seed))); // the config holds copies
    expect(config.data!.length - without.length).toBe(saved.size);
    company = openCompany(await openShop({ ...config, data: [staff, ...without] } as typeof config));
    for (const object of ['erp_item', 'erp_warehouse', 'erp_supplier', 'erp_customer', 'erp_work_center', 'erp_equipment', 'erp_batch', 'erp_inspection_plan'])
      for (const { id, code, batch_number, name } of await company.rows(object)) company.know(code ?? batch_number ?? name, id);
  });
  afterAll(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    await company?.close();
  });

  it('are saved as the actions write them, and change nothing that was there', async () => {
    const midnight = Date.parse(day());
    const before = await allRows(company);
    await playInspections(company);
    const after = await allRows(company);
    expect(changedRows(before, after)).toEqual([]);
    await company.addsUp();
    await company.workAddsUp();
    await company.inspections.waitsAddUp();
    expect(await ordersOutOfBalance(company.rows)).toEqual([]);

    const rows = await savedRows(company, before, after, midnight, { called: 'quality' });
    // What things cost is not saved: no document of the demo company has such rows, as none has that was posted before there were any.
    const COSTS = ['erp_value_ledger', 'erp_purchase_order_cost', 'erp_item_cost'];
    await expect(`${JSON.stringify(Object.fromEntries(Object.entries(rows).filter(([name]) => !COSTS.includes(name))), null, 1)}\n`).toMatchFileSnapshot(SAVED);
  }, 300_000);
});
