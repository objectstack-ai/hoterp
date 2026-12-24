import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCompany } from '../fixtures/stock-company';
import { loadVolume } from '../fixtures/volume';
import { startApp, type RunningApp, type User } from '../kit/app';

// How long Fill in Batches takes on the loaded ledger, for a draft of 500 lines and one that becomes 500. The platform ends an action after 30 seconds.
describe('filling in batches at 1,000,000 ledger rows', () => {
  let app: RunningApp;
  let clerk: User;
  let item: (code: string) => string;
  let warehouse: string;
  let next = 1;

  beforeAll(async () => {
    app = await startApp('objectstack.config.ts');
    clerk = (await runCompany(app)).users.clerk;
    const volume = await loadVolume(app);
    item = volume.item;
    warehouse = volume.warehouse('W1');
    // The volume has no batches. Here all of it is of a first batch, and there is as much again of a second one with the same expiry.
    await app.database.query(`
      insert into erp_batch (id, organization_id, created_by, updated_by, item, batch_number, expires_on)
        select i.id || '-' || n, i.organization_id, i.created_by, i.updated_by, i.id, 'B' || n, current_date + 30
        from erp_item i, generate_series(1, 2) n where i.id like 'volume-%';
      update erp_item set batch_tracked = true where id like 'volume-%';
      update erp_stock_ledger set batch = item || '-1' where id like 'volume-%';
      update erp_stock_balance set batch = item || '-1', batch_key = item || '-1' where id like 'volume-%';
      insert into erp_stock_balance (id, organization_id, created_by, updated_by, item, item_code, warehouse, batch, batch_key, on_hand, unit)
        select id || '-2', organization_id, created_by, updated_by, item, item_code, warehouse, item || '-2', item || '-2', on_hand, unit
        from erp_stock_balance where id like 'volume-%';
      analyze`);
  }, 300_000);
  afterAll(() => app?.stop());

  it.each([
    { what: 'one batch for each line', quantity: 5, lines: 500 },
    { what: 'two batches for each line', quantity: 150, lines: 250 },
  ])('$what', async ({ what, quantity, lines }) => {
    const { id } = await clerk.create('erp_stock_movement', { movement_type: 'issue', reason: 'sale', from_warehouse: warehouse });
    for (let part = 0; part < lines / 250; part++) {
      const rows = Array.from({ length: 250 }, () => ({ stock_movement: id, item: item(`V${next++}`), quantity, unit: 'H87' }));
      const answer = await clerk.call('POST', '/data/erp_stock_movement_line/import', { format: 'json', writeMode: 'insert', rows });
      expect(answer.data.errors).toBeFalsy();
    }
    const start = performance.now();
    const answer = await clerk.action('erp_stock_movement', 'erp_fill_in_batches', {}, id);
    console.log(`${what}: ${Math.round(performance.now() - start)} ms`);
    expect(answer).toMatchObject({ ok: true, data: { outcome: 'filled' } });
    const [{ filled }] = await app.database.query<{ filled: string }>(
      `select count(batch) as filled from erp_stock_movement_line where stock_movement = '${id}'`,
    );
    expect(Number(filled)).toBe(500);
  }, 400_000);
});
