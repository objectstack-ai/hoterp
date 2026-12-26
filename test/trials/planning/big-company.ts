import { loadOrders, loadVolume, loadWorkOrders } from '../../fixtures/volume';
import { runStockroom } from '../../movements/stockroom';

/**
 * The company of *Speed the stage is held to* of docs/stages/05/design.md in the running app: the volume of stage 1, 10,000 planned items with 4 bill lines each and 5,000 open order lines. The
 * calculation is that of the app, and looks for a run every second.
 */
export const runBigCompany = async () => {
  const room = await runStockroom('test/planning/every-second.config.ts');
  await loadVolume(room.app);
  await loadOrders(room.app);
  await loadWorkOrders(room.app);
  room.know('STEER', (await room.create('masterData', 'erp_item', { code: 'STEER', name: 'How the calculation goes', base_unit: 'H87', decimals: 0 })).id);
  const by = 'id, organization_id, created_by, updated_by';
  const one = `(select organization_id, keeper, id as main from erp_warehouse where id = 'volume-w5') w`;
  const stamp = 'organization_id, keeper, keeper';
  const { query } = room.app.database;
  await query(`update erp_settings set main_warehouse = 'volume-w5'`);
  // Everything is made out of four others, on four levels: 1 to 5,000, which the orders are for, out of 5,001 to 9,000, those out of 9,001 to 10,000, and those out of what is planned by level.
  await query(`update erp_item set planned_by = 'need', get_it_by = 'making', days_to_get_it = 2, days_together = case when code <= 'V05000' then 0 else 7 end where id like 'volume-i%'`);
  await query(`
    insert into erp_item (${by}, code, name, base_unit, decimals, batch_tracked, active, planned_by)
    select 'volume-raw' || i, ${stamp}, 'RAW' || i, 'Raw ' || i, 'H87', 0, false, true, 'level' from generate_series(0, 39) i, ${one}`);
  await query(`
    insert into erp_bill_of_materials (${by}, item, item_code, version, status, active_key, makes, base_unit, last_line_number)
    select 'volume-bill' || i, ${stamp}, 'volume-i' || i, 'V' || lpad(i::text, 5, '0'), 1, 'active', 'volume-i' || i, 1, 'H87', 4 from generate_series(1, 10000) i, ${one}`);
  await query(`
    insert into erp_bill_of_materials_line (${by}, bill, line_number, item, quantity, unit, base_units_per_unit, base_quantity, waste_percent, how_taken)
    select 'volume-line' || i || '-' || n, ${stamp}, 'volume-bill' || i, n, coalesce('volume-i' || part, 'volume-raw' || (i * 4 + n) % 40), n, 'H87', 1, n, 0, 'when_reported'
    from generate_series(1, 10000) i, generate_series(1, 4) n, ${one},
      lateral (select case when i <= 5000 then 5001 + (i * 4 + n) % 4000 when i <= 9000 then 9001 + (i * 4 + n) % 1000 end as part) p`);
  // There are 500 of each, and there should be 400: what the orders take is suggested for their days. Of one in a hundred there should be 600, so something of it is missing today.
  await query(`
    insert into erp_reorder_level (${by}, item, item_code, warehouse, unit, minimum, target)
    select 'volume-min' || i, ${stamp}, 'volume-i' || i, 'V' || lpad(i::text, 5, '0'), main, 'H87', least_wanted, least_wanted from generate_series(1, 10000) i, ${one}, lateral (select case when i % 100 = 0 then 600 else 400 end as least_wanted) m`);
  await query(`insert into erp_supplier (${by}, code, name, active) select 'volume-s', ${stamp}, 'VOLUME', 'Volume', true from ${one}`);
  await query(`
    insert into erp_purchase_order (${by}, order_number, supplier, order_date, currency, status, last_line_number)
    select 'volume-p' || o, ${stamp}, 'VP' || o, 'volume-s', current_date, 'USD', 'confirmed', 20 from generate_series(1, 100) o, ${one}`);
  await query(`
    insert into erp_purchase_order_line (${by}, purchase_order, supplier, line_number, item, warehouse, quantity, unit, base_unit, base_units_per_unit, base_quantity, price, expected_on, confirmed, open_quantity)
    select 'volume-pl' || o || '-' || n, ${stamp}, 'volume-p' || o, 'volume-s', n, 'volume-i' || (o * 20 + n) * 4, main, 10, 'H87', 'H87', 1, 10, 1, current_date + o % 30, true, 10
    from generate_series(1, 100) o, generate_series(1, 20) n, ${one}`);
  await query('analyze');
  return room;
};
