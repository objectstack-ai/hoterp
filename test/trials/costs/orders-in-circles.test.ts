import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { runCosts } from '../../costs/costs-office';

const ORDERS = 400;
/**
 * Finished work orders in one circle: the first made TOP of DESK and all others DESK of TOP, each used some on the day after its report, and the first once more at the end, so that hardly one is settled (rule 131 of
 * docs/stages/04/design.md) and every one takes its turn (rule 130). When each went through all others for every day, the 400 took more than the 480 seconds of a run. Written past the app.
 */
describe('400 work orders in one circle', () => {
  let room: Awaited<ReturnType<typeof runCosts>>;
  const query = <Row,>(sql: string) => room.app.database.query<Row>(sql);
  beforeAll(async () => { room = await runCosts(); }, 300_000);
  afterAll(() => room?.close());

  it('are worked out well within the time of one run, and quickly after one more document', async () => {
    const [{ organization, person }] = await query<{ organization: string; person: string }>('select organization_id as organization, keeper as person from erp_warehouse limit 1');
    const stamp = `'${organization}', '${person}', '${person}'`;
    const by = 'id, organization_id, created_by, updated_by';
    const ledger = `insert into erp_stock_ledger (${by}, ledger_date, item, warehouse, quantity, unit, reason, source_object, source_record, source_line, source_line_number, source_document_number, posted_by, posted_at)`;
    const orders = `generate_series(1, ${ORDERS}) o, lateral (select case when o = 1 then 'c1' else 'c0' end as product, case when o = 1 then 'c0' else 'c1' end as material, current_date - 300 + o * 290 / ${ORDERS} as made) d, (select id as warehouse from erp_warehouse limit 1) w`;
    await query(`
      insert into erp_item (${by}, code, name, base_unit, decimals, batch_tracked, active)
        select 'c' || i, ${stamp}, 'C' || i, 'Item C' || i, 'H87', 0, false, true from generate_series(0, 1) i;
      ${ledger} select 'in-c' || i, ${stamp}, current_date - 400, 'c' || i, (select id from erp_warehouse limit 1), 1000, 'H87', 'purchase', 'erp_stock_movement', 'bought', 'in-c' || i, i + 1, 'BOUGHT', '${person}', now() - interval '400 days'
        from generate_series(0, 1) i;
      insert into erp_value_ledger (${by}, value_date, ledger_date, item, stock_ledger, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at)
        select 'v-' || id, organization_id, created_by, updated_by, ledger_date, ledger_date, item, id, quantity, unit, quantity * 10 * source_line_number, 'price', false, source_object, source_record, source_line, source_line_number, source_document_number, posted_at
        from erp_stock_ledger where id like 'in-c%';
      insert into erp_work_center (${by}, code, name, hourly_rate, active) values ('wc', ${stamp}, 'WC', 'Bench', 36, true);
      insert into erp_work_order (${by}, order_number, revision, first_released_at, status, product, base_unit, bill_makes, quantity, to_make_quantity, made_quantity, open_quantity, may_exceed_percent, material_warehouse, product_warehouse, last_posted_on, finished_on, last_line_number)
        select 'wo' || o, ${stamp}, 'M' || lpad(o::text, 5, '0'), 1, made, 'finished', product, 'H87', 1, 10, 10, 10, 0, 0, warehouse, warehouse, made + 1, made + 1, 1 from ${orders};
      insert into erp_work_order_operation (${by}, work_order, operation_number, name, work_center, reported, released, product, base_unit, minutes, good_quantity, scrapped_quantity, minutes_reported, ready_quantity, left_to_do_quantity)
        select 'op' || o, ${stamp}, 'wo' || o, 10, 'Make', 'wc', true, true, product, 'H87', 10, 10, 0, 100, 0, 0 from ${orders};
      insert into erp_work_order_material (${by}, work_order, line_number, item, base_quantity, base_unit, waste_percent, how_taken, warehouse, planned_quantity, required_quantity, issued_quantity, returned_quantity, taken_quantity, used_quantity, owed_quantity, still_needed_quantity, more_than_planned_quantity, released)
        select 'wm' || o || '-' || n, ${stamp}, 'wo' || o, n, material, 1, 'H87', 0, 'when_reported', warehouse, 10, 10, 0, 0, 10, 10, 0, 0, 0, true from ${orders}, generate_series(1, 1) n;
      insert into erp_production_report (${by}, report_number, status, posted_at, work_order, operation, product, base_unit, report_date, good_quantity, scrapped_quantity, minutes, person)
        select 'r' || o, ${stamp}, 'R' || o, 'posted', made, 'wo' || o, 'op' || o, product, 'H87', made, 10, 0, 100, '${person}' from ${orders};
      insert into erp_production_report_cost (${by}, report, hourly_rate) select 'rc' || o, ${stamp}, 'r' || o, 36 from ${orders};
      ${ledger} select 'l' || o || '-' || n, ${stamp}, made + 1, material, warehouse, -10, 'H87', 'used_in_making', 'erp_production_report', 'r' || o, 'wm' || o || '-' || n, n, 'R' || o, '${person}', made from ${orders}, generate_series(1, 1) n;
      ${ledger} select 'again', ${stamp}, current_date - 5, 'c0', (select id from erp_warehouse limit 1), -1, 'H87', 'used_in_making', 'erp_production_report', 'r1', 'wm1-1', 1, 'R1', '${person}', now();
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
    const all = async () => (await count("erp_value_ledger where kind = 'material'")) >= ORDERS && (await count('erp_item_cost where valued_through is null or orders_from is not null')) === 0;
    const [first] = await job('first', all);
    expect(await count('erp_work_order_cost where used_later')).toBe(ORDERS);
    expect(await count("erp_production_loss where kind = 'used_again'")).toBeGreaterThan(0);
    expect(Number(first!.took)).toBeLessThan(360); // a run has 480 seconds
    await query(`
      ${ledger} select 'late', ${stamp}, current_date - 200, 'c0', (select id from erp_warehouse limit 1), -1, 'H87', 'sale', 'erp_stock_movement', 'sold', 'late', 1, 'SOLD', '${person}', now();
      analyze erp_stock_ledger`);
    const [again] = await job('one more document', async () => (await count("erp_value_ledger where source_record = 'sold'")) > 0 && (await all()));
    expect(Number(again!.took)).toBeLessThan(60);
  }, 3_600_000);
});
