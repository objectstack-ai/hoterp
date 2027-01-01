import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { runCosts } from '../costs/costs-office';

const [PRODUCTS, MATERIALS] = [500, 5];
/**
 * Finished work orders that make several hundred products all from each other (#982), worked out by the job itself, as it runs at a customer's. One order a day, so that an item goes round on a
 * day only where an order uses its own product, and every amount can be worked out beside the app, from the first order to the last. Written past the app, like the volume.
 */
describe('Several hundred products that are all made from each other', () => {
  let room: Awaited<ReturnType<typeof runCosts>>;
  const query = <Row,>(sql: string) => room.app.database.query<Row>(sql);
  beforeAll(async () => { room = await runCosts('test/costs/objectstack.config.ts'); }, 300_000);
  afterAll(() => room?.close());

  /** The materials of an order, as numbers of products. The order with the number `o` makes the product `o`. */
  const materialsOf = (o: number) => Array.from({ length: MATERIALS }, (_, n) => (o * 7 + (n + 1) * 13) % PRODUCTS);
  const startsAt = (product: number) => 1 + (product % 9);

  it('get their costs, each product what its order cost', async () => {
    const [{ organization, person }] = await query<{ organization: string; person: string }>('select organization_id as organization, keeper as person from erp_warehouse limit 1');
    const stamp = `'${organization}', '${person}', '${person}'`;
    const by = 'id, organization_id, created_by, updated_by';
    const ledger = `insert into erp_stock_ledger (${by}, ledger_date, item, warehouse, quantity, unit, reason, source_object, source_record, source_line, source_line_number, source_document_number, posted_by, posted_at)`;
    const orders = `generate_series(0, ${PRODUCTS - 1}) o, lateral (select 'c' || o as product, current_date - ${PRODUCTS + 1} + o as made) d, (select id as warehouse from erp_warehouse limit 1) w`;
    const material = `'c' || (o * 7 + n * 13) % ${PRODUCTS}`;
    await room.app.database.atOnce(async (database) => {
      await database.query(`
      insert into erp_item (${by}, code, name, base_unit, decimals, batch_tracked, active) select 'c' || i, ${stamp}, 'C' || i, 'Item C' || i, 'H87', 0, false, true from generate_series(0, ${PRODUCTS - 1}) i;
      ${ledger} select 'in-c' || i, ${stamp}, current_date - ${PRODUCTS + 10}, 'c' || i, (select id from erp_warehouse limit 1), 1000, 'H87', 'purchase', 'erp_stock_movement', 'bought', 'in-c' || i, i + 1, 'BOUGHT', '${person}', now()
        from generate_series(0, ${PRODUCTS - 1}) i;
      insert into erp_value_ledger (${by}, value_date, ledger_date, item, stock_ledger, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at)
        select 'v-' || id, organization_id, created_by, updated_by, ledger_date, ledger_date, item, id, quantity, unit, quantity * (1 + (source_line_number - 1) % 9), 'price', false, source_object, source_record, source_line, source_line_number, source_document_number, posted_at
        from erp_stock_ledger where id like 'in-c%';
      insert into erp_work_center (${by}, code, name, hourly_rate, active) values ('wc', ${stamp}, 'WC', 'Bench', 36, true);
      insert into erp_work_order (${by}, order_number, revision, first_released_at, status, product, base_unit, bill_makes, quantity, to_make_quantity, made_quantity, open_quantity, may_exceed_percent, material_warehouse, product_warehouse, last_posted_on, finished_on, last_line_number)
        select 'wo' || o, ${stamp}, 'M' || lpad(o::text, 5, '0'), 1, made, 'finished', product, 'H87', 1, 10, 10, 10, 0, 0, warehouse, warehouse, made, made, ${MATERIALS} from ${orders};
      insert into erp_work_order_operation (${by}, work_order, operation_number, name, work_center, reported, released, product, base_unit, minutes, good_quantity, scrapped_quantity, minutes_reported, ready_quantity, left_to_do_quantity)
        select 'op' || o, ${stamp}, 'wo' || o, 10, 'Make', 'wc', true, true, product, 'H87', 10, 10, 0, 100, 0, 0 from ${orders};
      insert into erp_work_order_material (${by}, work_order, line_number, item, base_quantity, base_unit, waste_percent, how_taken, warehouse, planned_quantity, required_quantity, issued_quantity, returned_quantity, taken_quantity, used_quantity, owed_quantity, still_needed_quantity, more_than_planned_quantity, released)
        select 'wm' || o || '-' || n, ${stamp}, 'wo' || o, n, ${material}, 1, 'H87', 0, 'when_reported', warehouse, 10, 10, 0, 0, 10, 10, 0, 0, 0, true from ${orders}, generate_series(1, ${MATERIALS}) n;
      insert into erp_production_report (${by}, report_number, status, posted_at, work_order, operation, product, base_unit, report_date, good_quantity, scrapped_quantity, minutes, person)
        select 'r' || o, ${stamp}, 'R' || o, 'posted', made, 'wo' || o, 'op' || o, product, 'H87', made, 10, 0, 100, '${person}' from ${orders};
      insert into erp_production_report_cost (${by}, report, hourly_rate) select 'rc' || o, ${stamp}, 'r' || o, 36 from ${orders};
      ${ledger} select 'l' || o || '-' || n, ${stamp}, made, ${material}, warehouse, -10, 'H87', 'used_in_making', 'erp_production_report', 'r' || o, 'wm' || o || '-' || n, n, 'R' || o, '${person}', now() from ${orders}, generate_series(1, ${MATERIALS}) n;
      ${ledger} select 'l' || o, ${stamp}, made, product, warehouse, 10, 'H87', 'made', 'erp_production_report', 'r' || o, 'r' || o, 0, 'R' || o, '${person}', now() from ${orders}`);
    });
    await query('analyze');

    // ⛔ Worked out here alone, in cents: what an order takes leaves at the average of that day, rounded once, and what it makes is worth that and 100 minutes at 36.00 an hour.
    const stock = Array.from({ length: PRODUCTS }, (_, product) => ({ pieces: 1_000, cents: 100_000 * startsAt(product) }));
    const cost = stock.map((_, o) => {
      const used = materialsOf(o).map((product) => {
        const from = stock[product]!;
        const cents = Math.round((10 * from.cents) / from.pieces);
        from.pieces -= 10;
        from.cents -= cents;
        return cents;
      });
      const all = used.reduce((total, cents) => total + cents, 6_000);
      stock[o]!.pieces += 10;
      stock[o]!.cents += all;
      return all;
    });
    // Each product was used on other days than its own, before and after, so the order of the days counts.
    expect(new Set(cost).size).toBeGreaterThan(PRODUCTS / 10);

    await vi.waitFor(async () => {
      const failed = await query<{ error: string }>("select error from sys_job_run where job_name = 'erp_work_out_costs' and error is not null");
      if (failed.length) return; // told below
      expect(await query("select id from erp_work_order where revision > 0 and id not in (select work_order from erp_work_order_cost where looked_at is not null)")).toHaveLength(0);
      expect(await query('select id from erp_item_cost where valued_through is null or orders_from is not null or runs_ended is not null')).toHaveLength(0);
      expect(await query('select id from erp_job_turn where holder is null')).toHaveLength(1);
    }, { timeout: 1_500_000, interval: 2_000 });
    expect(await query("select error from sys_job_run where job_name = 'erp_work_out_costs' and error is not null")).toEqual([]);

    const orderCosts = await query<{ o: string; total: string; made_value: string }>('select substr(work_order, 3) as o, total, made_value from erp_work_order_cost');
    expect(new Map(orderCosts.map(({ o, total }) => [Number(o), Math.round(Number(total) * 100)]))).toEqual(new Map(cost.map((cents, o) => [o, cents])));
    expect(orderCosts.filter(({ total, made_value }) => Number(total) !== Number(made_value))).toEqual([]);
    const itemCosts = await query<{ product: string; quantity: string; value: string }>("select substr(item, 2) as product, quantity, value from erp_item_cost where item like 'c%'");
    expect(new Map(itemCosts.map(({ product, quantity, value }) => [Number(product), { pieces: Number(quantity), cents: Math.round(Number(value) * 100) }]))).toEqual(new Map(stock.map((some, product) => [product, some])));
  }, 1_800_000);
});
