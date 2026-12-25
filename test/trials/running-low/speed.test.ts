import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCompany } from '../../fixtures/stock-company';
import { loadOrders, loadVolume, loadWorkOrders } from '../../fixtures/volume';
import { startApp, type RunningApp } from '../../kit/app';

/** Rules 47 and 48 of docs/stages/02/design.md: 10,000 levels on the loaded stock, 100,000 sales order lines, 20,000 purchase order lines and 10,000 request lines, of which 5,000 are open each, and 10,000 work orders with 50,000 materials, of which 500 are live. */
describe('running low at 10,000 levels', () => {
  let app: RunningApp;
  let users: Awaited<ReturnType<typeof runCompany>>['users'];
  beforeAll(async () => {
    app = await startApp('test/trials/running-low/objectstack.config.ts');
    ({ users } = await runCompany(app));
    await loadVolume(app);
    await loadOrders(app);
    await loadWorkOrders(app);
    // One level for each item in W5, as the check leaves it when nothing is low. 100 are there; 150 are to go of the first half; 60 are to come of the items 2501 to 7500, and 10 are requested of the second half.
    await app.database.query(`
      create table kept as select organization_id, keeper from erp_warehouse where id = 'volume-w5';
      insert into erp_supplier (id, organization_id, created_by, updated_by, code, name, currency, active) select 'volume-s', organization_id, keeper, keeper, 'VOLUME', 'Volume', 'USD', true from kept;
      update erp_item set preferred_supplier = 'volume-s' where id like 'volume-i%';
      insert into erp_purchase_order (id, organization_id, created_by, updated_by, order_number, supplier, order_date, currency, warehouse, status, delivered, revision, first_confirmed_at, last_line_number, created_at)
        select 'volume-p' || o, organization_id, keeper, keeper, 'VP' || lpad(o::text, 5, '0'), 'volume-s', now(), 'USD', 'volume-w5', 'confirmed', 'nothing', 1, now(), 20, now() from kept, generate_series(1, 1000) o;
      insert into erp_purchase_order_line (id, organization_id, created_by, updated_by, purchase_order, supplier, line_number, item, warehouse, quantity, unit, base_unit, base_units_per_unit,
          base_quantity, price, discount, amount, confirmed, ordered_quantity, delivered_quantity, returned_quantity, to_replace_quantity, open_quantity, billed_quantity)
        select 'volume-pl' || n, organization_id, keeper, keeper, 'volume-p' || (n - 1) / 20 + 1, 'volume-s', (n - 1) % 20 + 1, 'volume-i' || (n - 1) % 10000 + 1, 'volume-w5', 60, 'H87', 'H87', 1,
          60, 10, 0, 600, true, 60, case when open then 0 else 60 end, 0, 0, case when open then 60 else 0 end, 0
        from kept, generate_series(1, 20000) n, lateral (select n between 2501 and 7500 as open) w;
      insert into erp_purchase_request (id, organization_id, owner_id, created_by, updated_by, request_number, status, last_line_number, created_at)
        select 'volume-q' || q, organization_id, keeper, keeper, keeper, 'VQ' || lpad(q::text, 5, '0'), case when q <= 500 then 'closed' else 'submitted' end, 10, now() from kept, generate_series(1, 1000) q;
      insert into erp_purchase_request_line (id, organization_id, created_by, updated_by, purchase_request, line_number, item, warehouse, quantity, unit, base_unit, base_units_per_unit, base_quantity,
          ordered_quantity, open_quantity)
        select 'volume-ql' || n, organization_id, keeper, keeper, 'volume-q' || (n - 1) / 10 + 1, (n - 1) % 10 + 1, 'volume-i' || n, 'volume-w5', 10, 'H87', 'H87', 1, 10,
          case when n <= 5000 then 10 else 0 end, case when n <= 5000 then 0 else 10 end
        from kept, generate_series(1, 10000) n;
      insert into erp_reorder_level (id, organization_id, created_by, updated_by, item, item_code, warehouse, minimum, target, unit, is_low, usable_quantity, projected_quantity)
        select 'volume-r' || i, organization_id, keeper, keeper, 'volume-i' || i, 'V' || lpad(i::text, 5, '0'), 'volume-w5', 0, 400, 'H87', false, 100, 100 - case when i <= 5000 then 150 else 0 end + case when i between 2501 and 7500 then 60 else 0 end + case when i > 5000 then 10 else 0 end
        from kept, generate_series(1, 10000) i;
      update erp_work_order set material_warehouse = 'volume-w5', product_warehouse = 'volume-w5';
      update erp_work_order_material set warehouse = 'volume-w5';
      update erp_reorder_level r set projected_quantity = projected_quantity
        + coalesce((select sum(open_quantity) from erp_work_order where product = r.item and product_warehouse = r.warehouse), 0)
        - coalesce((select sum(still_needed_quantity) from erp_work_order_material m where m.item = r.item and m.warehouse = r.warehouse), 0);
      update erp_reorder_level set is_low = true, low_since = now(), suggested_quantity = 400 - projected_quantity where projected_quantity < 0;
      insert into erp_low_stock_notice (id, organization_id, created_by, updated_by, level, key, title, message, told, low_since)
        select 'volume-n' || r.id, r.organization_id, keeper, keeper, r.id, r.id || ' ' || to_char(r.low_since at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'x', 'x', true, r.low_since from erp_reorder_level r, kept where is_low;
      analyze`);
  }, 400_000);
  afterAll(() => app?.stop());

  // The check of stage 1 takes 2.4 seconds on the same data: docs/stages/02/trials.md, *Speed*.
  it('the hourly check finds nothing new within 4 seconds', async () => {
    const times: number[] = [];
    for (let round = 0; round < 5; round++) {
      const answer = await users.manager.action('erp_reorder_level', 'probe_check', {}, 'volume-r1');
      expect(answer.ok, answer.message).toBe(true);
      times.push(answer.data.took);
    }
    const [{ changed }] = await app.database.query<{ changed: string }>('select count(*) as changed from erp_reorder_level where checked_at is not null');
    expect(changed).toBe('0'); // or this has measured writing
    console.log(`check of 10,000 levels: ${times.join(', ')} ms`);
    expect(times.sort((a, b) => a - b)[2]).toBeLessThan(4_000);
  });

  it('Order on 500 ticked levels answers within 10 seconds', async () => {
    const start = performance.now();
    const answer = await users.purchasing.action('erp_reorder_level', 'erp_order_low_stock', { _selectedIds: Array.from({ length: 500 }, (_, i) => `volume-r${i + 1}`) });
    const took = performance.now() - start;
    console.log(`Order on 500 levels: ${Math.round(took)} ms`);
    expect(answer, answer.message).toMatchObject({ ok: true, data: { made: [{ supplier: 'Volume', lines: '500' }] } });
    expect(took).toBeLessThan(10_000);
  });
});
