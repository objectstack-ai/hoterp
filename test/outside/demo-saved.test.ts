import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import config from '../../objectstack.config';
import { outsideMasterData, outsideWorkOfTheCompany } from '../../src/data/outside/company';
import { sentWork } from '../../src/data/outside/issues';
import { orderedWork } from '../../src/data/outside/orders';
import { receivedWork } from '../../src/data/outside/receipts';
import { planningOfTheCompany, planningSettings } from '../../src/data/planning/company';
import { inspectionsOfTheCompany } from '../../src/data/quality/inspections';
import { heldGoods } from '../../src/data/quality/holds';
import { qualityOfTheCompany } from '../../src/data/quality/company';
import { day } from '../fixtures/stock-company';
import { playLastWeeks } from '../mixed/maple-lane-outside';
import { ordersOutOfBalance } from '../orders/balance-of-orders';
import { allRows, changedRows, savedRows } from '../mixed/saved-rows';
import { openShop, type Shop } from './shop';

// The outside work, the big desks and the plan of the demo company are what the real actions and the real run write when the story of test/mixed/maple-lane-outside.ts is played on the company
// without them and without what is inspected, whose numbers come after theirs (test/quality/demo-saved.test.ts). This test does it. After a change of the story, of the demo company or of planning, `pnpm vitest run test/outside/demo-saved.test.ts -u` saves them anew.
const SAVED = '../../src/data/outside/saved.json';
const SAVED_PLAN = '../../src/data/planning/saved.json';

describe('The last weeks of Maple Lane Furniture', () => {
  let shop: Shop;
  beforeAll(async () => {
    vi.stubEnv('OS_AUTOMATION_SCHEDULED_WORK_ENABLED', 'true'); // the plan is worked by a job
    vi.stubEnv('OS_LOCALIZATION_CURRENCY', 'USD');
    const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
    const start = new Set([...outsideMasterData, ...planningSettings]);
    const saved = new Set([...outsideWorkOfTheCompany, ...orderedWork, ...sentWork, ...receivedWork, ...planningOfTheCompany].filter((seed) => !start.has(seed)).map((seed) => JSON.stringify(seed)));
    const later = new Set([...inspectionsOfTheCompany, ...heldGoods, ...qualityOfTheCompany].map((seed) => JSON.stringify(seed)));
    const without = config.data!.filter((seed) => !saved.has(JSON.stringify(seed)) && !later.has(JSON.stringify(seed))); // the config holds copies
    expect(config.data!.length - without.length).toBe(saved.size + later.size);
    shop = await openShop({ ...config, data: [staff, ...without] } as typeof config);
    for (const object of ['erp_item', 'erp_warehouse', 'erp_supplier', 'erp_customer', 'erp_work_center', 'erp_batch']) for (const { id, code, batch_number } of await shop.rows(object)) shop.know(code ?? batch_number, id);
    // The warehouses of the worked examples, which every test has, are none of Maple Lane: the plan would name them.
    for (const code of ['MAIN', 'SHOP']) await shop.good(shop.call('masterData', 'PATCH', `/data/erp_warehouse/${shop.idOf(code)}`, { active: false }));
  });
  afterAll(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    await shop?.close();
  });

  it('are saved as the actions and the run of the night write them, and change nothing that was there', async () => {
    const midnight = Date.parse(day());
    const before = await allRows(shop);
    const { tonight } = await playLastWeeks(shop);
    const played = await allRows(shop);
    await tonight();
    const after = await allRows(shop);
    const THE_PLAN = 'erp_plan';
    expect(changedRows(before, after)).toEqual([`${THE_PLAN} plan: calculated_at, calculated_by, places, left_out`]);
    await shop.addsUp();
    await shop.workAddsUp();
    expect(await ordersOutOfBalance(shop.rows)).toEqual([]);

    const rows = await savedRows(shop, before, after, midnight, { also: [THE_PLAN] });
    // The big desks and their legs belong to the plan, and every other order to the work outside.
    const isOutside = ({ id }: Record<string, any>) => rows.erp_purchase_order!.find((order) => id.startsWith(order.id))!.has_outside_work === true;
    const PLANS = ['erp_sales_order', 'erp_sales_order_line', 'erp_planning_run', THE_PLAN, 'erp_suggestion', 'erp_plan_message', 'erp_plan_late_line', 'erp_plan_item'];
    const both = ['erp_purchase_order', 'erp_purchase_order_line'];
    const file = (names: string[], isHere: (row: Record<string, any>) => boolean) => `${JSON.stringify(Object.fromEntries(names.map((name) => [name, both.includes(name) ? rows[name]!.filter(isHere) : rows[name]])), null, 1)}\n`;
    // What things cost is not saved: no document of the demo company has such rows, as none has that was posted before there were any.
    const COSTS = ['erp_value_ledger', 'erp_purchase_order_cost'];
    const others = Object.keys(rows).filter((name) => ![...PLANS, ...COSTS].includes(name));
    expect(played.get(THE_PLAN)).toEqual(before.get(THE_PLAN));
    await expect(file(others, isOutside)).toMatchFileSnapshot(SAVED);
    await expect(file([...both, ...PLANS], (row) => !isOutside(row))).toMatchFileSnapshot(SAVED_PLAN);
  }, 300_000);
});
