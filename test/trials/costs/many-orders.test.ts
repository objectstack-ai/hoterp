import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { runCosts } from '../../costs/costs-office';

const [ORDERS, PRODUCTS, MATERIALS, PER_ORDER] = [10_000, 500, 2_000, 5];
/**
 * 10,000 finished work orders of which none used what it had made: docs/stages/04/design.md, *Speed*. The run after 5,000 new rows of 500 items is held to 60 seconds, of which at most 6 go into finding out that no order used its
 * own product (rule 131). Written past the app, like the volume.
 */
describe('10,000 finished work orders', () => {
  let room: Awaited<ReturnType<typeof runCosts>>;
  const query = <Row,>(sql: string) => room.app.database.query<Row>(sql);
  beforeAll(async () => { room = await runCosts(); }, 300_000);
  afterAll(() => room?.close());

  it('are worked out, and a run after that does not take long over them', async () => {
    const [{ organization, person }] = await query<{ organization: string; person: string }>('select organization_id as organization, keeper as person from erp_warehouse limit 1');
    const stamp = `'${organization}', '${person}', '${person}'`;
    const by = 'id, organization_id, created_by, updated_by';
    const ledger = `insert into erp_stock_ledger (${by}, ledger_date, item, warehouse, quantity, unit, reason, source_object, source_record, source_line, source_line_number, source_document_number, posted_by, posted_at)`;
    const orders = `generate_series(1, ${ORDERS}) o, lateral (select 'p' || o % ${PRODUCTS} as product, current_date - 300 + o * 290 / ${ORDERS} as made) d, (select id as warehouse from erp_warehouse limit 1) w`;
    const material = `'m' || (o * 7 + n) % ${MATERIALS}`;
    await query(`
      insert into erp_item (${by}, code, name, base_unit, decimals, batch_tracked, active)
        select kind || i, ${stamp}, upper(kind) || i, 'Item ' || kind || i, 'H87', 0, false, true from (values ('p', ${PRODUCTS}), ('m', ${MATERIALS})) kinds (kind, size), lateral generate_series(0, size - 1) i;
      ${ledger} select 'in-m' || i, ${stamp}, current_date - 400, 'm' || i, (select id from erp_warehouse limit 1), 100000, 'H87', 'purchase', 'erp_stock_movement', 'bought', 'in-m' || i, i + 1, 'BOUGHT', '${person}', now() - interval '400 days'
        from generate_series(0, ${MATERIALS} - 1) i;
      insert into erp_value_ledger (${by}, value_date, ledger_date, item, stock_ledger, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at)
        select 'v-' || id, organization_id, created_by, updated_by, ledger_date, ledger_date, item, id, quantity, unit, quantity * (1 + source_line_number % 9), 'price', false, source_object, source_record, source_line, source_line_number, source_document_number, posted_at
        from erp_stock_ledger where id like 'in-m%';
      insert into erp_work_center (${by}, code, name, hourly_rate, active) values ('wc', ${stamp}, 'WC', 'Bench', 36, true);
      insert into erp_work_order (${by}, order_number, revision, first_released_at, status, product, base_unit, bill_makes, quantity, to_make_quantity, made_quantity, open_quantity, may_exceed_percent, material_warehouse, product_warehouse, last_posted_on, finished_on, last_line_number)
        select 'wo' || o, ${stamp}, 'M' || lpad(o::text, 5, '0'), 1, made, 'finished', product, 'H87', 1, 10, 10, 10, 0, 0, warehouse, warehouse, made, made, ${PER_ORDER} from ${orders};
      insert into erp_work_order_operation (${by}, work_order, operation_number, name, work_center, reported, released, product, base_unit, minutes, good_quantity, scrapped_quantity, minutes_reported, ready_quantity, left_to_do_quantity)
        select 'op' || o, ${stamp}, 'wo' || o, 10, 'Make', 'wc', true, true, product, 'H87', 10, 10, 0, 100, 0, 0 from ${orders};
      insert into erp_work_order_material (${by}, work_order, line_number, item, base_quantity, base_unit, waste_percent, how_taken, warehouse, planned_quantity, required_quantity, issued_quantity, returned_quantity, taken_quantity, used_quantity, owed_quantity, still_needed_quantity, more_than_planned_quantity, released)
        select 'wm' || o || '-' || n, ${stamp}, 'wo' || o, n, ${material}, 1, 'H87', 0, 'when_reported', warehouse, 10, 10, 0, 0, 10, 10, 0, 0, 0, true from ${orders}, generate_series(1, ${PER_ORDER}) n;
      insert into erp_production_report (${by}, report_number, status, posted_at, work_order, operation, product, base_unit, report_date, good_quantity, scrapped_quantity, minutes, person)
        select 'r' || o, ${stamp}, 'R' || o, 'posted', made, 'wo' || o, 'op' || o, product, 'H87', made, 10, 0, 100, '${person}' from ${orders};
      insert into erp_production_report_cost (${by}, report, hourly_rate) select 'rc' || o, ${stamp}, 'r' || o, 36 from ${orders};
      ${ledger} select 'l' || o || '-' || n, ${stamp}, made, ${material}, warehouse, -10, 'H87', 'used_in_making', 'erp_production_report', 'r' || o, 'wm' || o || '-' || n, n, 'R' || o, '${person}', made from ${orders}, generate_series(1, ${PER_ORDER}) n;
      ${ledger} select 'l' || o, ${stamp}, made, product, warehouse, 10, 'H87', 'made', 'erp_production_report', 'r' || o, 'r' || o, 0, 'R' || o, '${person}', made from ${orders};
      analyze`);
    const job = async (what: string, ready: () => Promise<boolean>) => {
      const since = (await query<{ now: string }>('select now()::text as now'))[0]!.now;
      const url = await room.app.startAnother('test/costs/objectstack.config.ts');
      const runs = await vi.waitFor(async () => {
        const runs = await query<{ status: string; error: string | null; took: string }>(
          `select status, error, extract(epoch from completed_at - started_at)::int as took from sys_job_run where job_name = 'erp_work_out_costs' and completed_at is not null and started_at > '${since}' order by started_at`);
        expect(runs.length > 0 && (await ready())).toBe(true);
        return runs;
      }, { timeout: 3_000_000, interval: 1000 });
      await room.app.kill(url);
      console.log(what, JSON.stringify(runs));
      expect(runs.filter(({ error }) => error)).toEqual([]); // the clock starts a run beside a long one
      return runs;
    };
    const count = async (sql: string) => Number((await query<{ count: string }>(`select count(*) from ${sql}`))[0]!.count);
    await job('first', async () => (await count('erp_item_cost where valued_through is not null and value is not null')) >= PRODUCTS + MATERIALS && (await count('erp_value_ledger where kind in (\'material\', \'work\')')) >= 2 * ORDERS);
    // Every order is worked out: 50 of material at its price, 100 minutes at 36.00 an hour.
    expect(await count('erp_work_order_cost where work = 60 and made_value = total and not used_later')).toBe(ORDERS);
    expect(await count('erp_production_loss')).toBe(0);
    await query(`
      ${ledger} select 's' || i || '-' || n, ${stamp}, current_date - 1, 'p' || i, (select id from erp_warehouse limit 1), -1, 'H87', 'sale', 'erp_stock_movement', 'sold', 's' || i || '-' || n, n, 'SOLD' || i, '${person}', now() from generate_series(0, ${PRODUCTS} - 1) i, generate_series(1, 10) n;
      analyze erp_stock_ledger`);
    const [run] = await job('5,000 new rows of 500 items', async () => (await count("erp_value_ledger where source_record = 'sold'")) === 10 * PRODUCTS);
    expect(Number(run!.took)).toBeLessThan(60);
  }, 3_600_000);
});
