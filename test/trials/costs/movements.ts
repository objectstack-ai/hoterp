import type { RunningApp } from '../../kit/app';

/** On top of `loadVolume`, the documents that its ledger rows name: a movement for each, with a unit cost on the lines that came in. Written past the app, like the volume. */
export const loadMovements = async ({ database }: RunningApp) => {
  const stamp = 'organization_id, created_by, updated_by';
  await database.query(`
    insert into erp_stock_movement (id, ${stamp}, movement_number, movement_type, reason, status, movement_date, to_warehouse, posted_at)
      select distinct on (source_record) source_record, ${stamp}, source_document_number, 'receipt', 'purchase', 'posted', ledger_date, warehouse, posted_at from erp_stock_ledger where id like 'volume-l%' and quantity > 0
      order by source_record;
    insert into erp_stock_movement_line (id, ${stamp}, stock_movement, line_number, item, unit, quantity, base_units_per_unit, base_quantity, unit_cost)
      select source_line, ${stamp}, source_record, source_line_number, item, unit, quantity, 1, quantity, 1 + (source_line_number % 7) * 0.37 from erp_stock_ledger where id like 'volume-l%' and quantity > 0;
    analyze`);
};
