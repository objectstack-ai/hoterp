import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import config from '../../objectstack.config';
import { ON_SHELVES, shelvesOfTheCompany, withoutShelves } from '../../src/data/shelves/shelves';
import { openCosting, type Costingroom } from '../costs/costing-room';
import { day } from '../fixtures/stock-company';
import { allRows, changedRows, savedRows } from '../mixed/saved-rows';

// The shelves of the demo company are the very last step of its story: yesterday evening one transfer put goods on them. The real button posts it on the company as it is without, which this test does. After a change of the story, of the demo
// company or of posting, `pnpm vitest run test/shelves/demo-saved.test.ts -u` saves it anew, after test/money/demo-saved.test.ts.
const SAVED = '../../src/data/shelves/saved.json';
const MINUTE = 60_000;
const five = (quantity: number) => Number(quantity.toFixed(5));

describe('The shelves of Maple Lane Furniture', () => {
  let company: Costingroom;
  beforeAll(async () => {
    vi.stubEnv('OS_LOCALIZATION_CURRENCY', 'USD');
    const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
    const empty = shelvesOfTheCompany.map((seed) => ({ ...seed, records: seed.records.map(({ used: _, ...shelf }) => shelf) }));
    company = await openCosting({ data: [staff, ...withoutShelves(config.data!), ...empty] });
    for (const [object, code] of Object.entries({ erp_item: 'code', erp_warehouse: 'code', erp_shelf: 'code', erp_batch: 'batch_number' })) for (const row of await company.rows(object)) company.know(row[code], row.id);
  });
  afterAll(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    await company?.close();
  });

  it('are saved as Post writes them, and change only what is not on a shelf', async () => {
    const midnight = Date.parse(day());
    const before = await allRows(company);
    vi.useFakeTimers({ toFake: ['Date'], now: midnight - 1440 * MINUTE + 16.5 * 60 * MINUTE });
    const well = async (answer: ReturnType<Costingroom['call']>) => {
      const { ok, message, data } = await answer;
      expect(ok, message).toBe(true);
      return data;
    };
    const movement = await well(company.call('clerk', 'POST', '/data/erp_stock_movement', {
      movement_type: 'transfer', from_warehouse: company.idOf('WORKSHOP'), to_warehouse: company.idOf('WORKSHOP'), movement_date: new Date().toISOString().slice(0, 10), note: 'Our new shelves.',
    }));
    for (const { item, batch, shelf, quantity } of ON_SHELVES)
      await well(company.call('clerk', 'POST', '/data/erp_stock_movement_line', {
        stock_movement: movement.id, item: company.idOf(item), quantity, to_shelf: company.idOf(shelf), ...(batch ? { batch: company.idOf(batch) } : {}),
      }));
    vi.setSystemTime(Date.now() + 25 * MINUTE);
    await well(company.press('erp_stock_movement', 'erp_post_movement', movement.id, 'clerk'));
    vi.useRealTimers(); // some documents have a field that says which day it is
    const after = await allRows(company);

    const changed = changedRows(before, after);
    expect(changed.filter((one) => !/^erp_stock_balance \S+: on_hand, usable_here$|^erp_shelf \S+: used$/.test(one))).toEqual([]);
    const idsOf = (object: string) => [...after.get(object)!.values()].filter((row) => changed.some((one) => one.startsWith(`${object} ${row.code ?? row.id}:`))).map(({ id }) => id as string).sort();
    const taken = Object.fromEntries(idsOf('erp_stock_balance').map((id) => [id, five(before.get('erp_stock_balance')!.get(id)!.on_hand - after.get('erp_stock_balance')!.get(id)!.on_hand)]));
    const written = await savedRows(company, before, after, midnight, { called: 'shelves' });
    // The app works it out when the row is loaded: the ids of the batches are others in every installation.
    for (const row of written.erp_stock_balance!) delete row.batch_key;
    const saved = { taken, used: idsOf('erp_shelf'), ...written };
    await expect(`${JSON.stringify(saved, null, 1)}\n`).toMatchFileSnapshot(SAVED);
  }, 300_000);
});
