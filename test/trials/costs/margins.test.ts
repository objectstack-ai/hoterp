import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as reports from '../../../src/reports/margins.report';
import { StockValueOnADay } from '../../../src/reports/stock-value-on-a-day.report';
import { runCosts } from '../../costs/costs-office';
import { day } from '../../fixtures/stock-company';
import { loadVolume } from '../../fixtures/volume';
import { NEW_LINES, loadBills } from './bills';

/** *Speed the stage is held to* of docs/stages/03/design.md, for what Accounts and the accounts manager look at: 1,000,000 ledger rows, 100,000 bills to customers and as many of suppliers. */
describe('margins and the figures of a day, with 100,000 bills', () => {
  let room: Awaited<ReturnType<typeof runCosts>>;
  const query = <Row,>(sql: string) => room.app.database.query<Row>(sql);
  beforeAll(async () => {
    room = await runCosts('test/trials/costs/no-costing.config.ts');
    await loadVolume(room.app);
    await loadBills(room.app);
  }, 1_800_000);
  afterAll(() => room?.close());

  /** The second and third time: the first of anything reads the disk. */
  const timed = async (what: string, limit: number, work: () => Promise<{ ok: boolean; message?: string; data?: any }>) => {
    const times: number[] = [];
    let answer: any;
    for (let i = 0; i < 3; i++) {
      const start = performance.now();
      answer = await work();
      times.push(Math.round(performance.now() - start));
      expect.soft(answer.ok, `${what}: ${answer.message}`).toBe(true);
    }
    console.log(`${what}: ${times.join(', ')} ms`);
    expect.soft(Math.max(...times.slice(1)), what).toBeLessThan(limit);
    return answer.data;
  };
  const report = (what: (typeof reports)[keyof typeof reports] | typeof StockValueOnADay, from: string, to: string) =>
    room.call('accountsManager', 'POST', '/analytics/dataset/query', {
      datasetName: what.dataset, selection: { dimensions: what.rows, measures: what.values, timeDimensions: [{ dimension: what.dateRange!.dimension, dateRange: [from, to] }], limit: 1000 },
    });

  it('the reports of margins, of a month and of all', async () => {
    for (const [name, what] of Object.entries(reports)) {
      const month = await timed(`${name}, 30 days`, 2_000, () => report(what, day(-30), day(0)));
      expect(month.rows.length, name).toBeGreaterThan(0);
      await timed(`${name}, everything`, 5_000, () => report(what, day(-400), day(0)));
    }
  });

  it('the lists', async () => {
    const list = (object: string, sort: string, filter?: object) => room.call('accountsManager', 'GET', `/data/${object}?top=50&sort=${sort}${filter ? `&filter=${encodeURIComponent(JSON.stringify(filter))}` : ''}`);
    await timed('All Margins', 2_000, () => list('erp_sales_margin', '-margin_date'));
    await timed('Margins of a month', 2_000, () => list('erp_sales_margin', '-margin_date', { margin_date: { $gte: day(-30), $lte: day(0) } }));
    await timed('Item costs', 2_000, () => list('erp_item_cost', 'item'));
  });

  it('the figures of a day', async () => {
    for (const ago of [0, 30, 100]) {
      await timed(`stock value ${ago} days ago`, 2_000, () => report(StockValueOnADay, '2000-01-01', day(-ago)));
      for (const action of ['erp_received_not_billed_on', 'erp_billed_not_here_on']) {
        const answer = await timed(`${action}, ${ago} days ago`, 10_000, () => room.call('accountsManager', 'POST', `/actions/erp_value_ledger/${action}`, { params: { day: day(-ago) } }));
        console.log(JSON.stringify(answer).slice(0, 300));
      }
    }
  });

  it('a run of the job after a day: new bills, and 500 items whose costs changed', async () => {
    await query(`
      insert into erp_stock_ledger (id, organization_id, created_by, updated_by, ledger_date, item, warehouse, quantity, unit, reason, source_object, source_record, source_line, source_line_number, source_document_number, posted_by, posted_at, created_at)
        select 'late-' || i, organization_id, created_by, updated_by, ledger_date, item, warehouse, 20, unit, 'purchase', source_object, 'late', 'late-' || i, i, 'LATE', posted_by, now(), now()
        from generate_series(1001, 1500) i join erp_stock_ledger l on l.id = 'volume-l' || i || '-1-17';
      insert into erp_value_ledger (id, organization_id, created_by, updated_by, value_date, ledger_date, item, stock_ledger, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at)
        select 'late-v' || id, organization_id, created_by, updated_by, ledger_date, ledger_date, item, id, quantity, unit, 200, 'price', false, source_object, source_record, source_line, source_line_number, source_document_number, now()
        from erp_stock_ledger where source_record = 'late'`);
    await room.app.startAnother('test/costs/objectstack.config.ts');
    const left = async () => (await query<{ lines: string; items: string; changed: string }>(`select
      (select count(*) from erp_sales_bill_line l where not exists (select 1 from erp_sales_margin m where m.sales_bill_line = l.id and m.cost is not null)) as lines,
      (select count(*) from erp_item_cost where margins_from is not null) as items,
      (select count(*) from erp_sales_margin where cost > 20) as changed`))[0];
    const before = await left();
    expect(Number(before.lines)).toBeLessThanOrEqual(NEW_LINES);
    await vi.waitFor(async () => expect(await left()).toMatchObject({ lines: '0', items: '0', changed: '5000' }), { timeout: 500_000, interval: 3_000 });
    const [span] = await query<object>(`select (select min(started_at) from sys_job_run where job_name in ('erp_work_out_costs', 'erp_work_out_margins')) as started,
      (select min(valued_through) from erp_item_cost where valued_through > now() - interval '5 minutes' and item in (select item from erp_stock_ledger where source_record = 'late')) as first_item,
      (select max(valued_through) from erp_item_cost) as last_item, (select min(created_at) from erp_sales_margin where id not like 'volume%') as first_line, (select max(created_at) from erp_sales_margin where id not like 'volume%') as last_line,
      (select min(updated_at) from erp_sales_margin where cost > 20) as first_cost, (select max(updated_at) from erp_sales_margin where cost > 20) as last_cost`);
    console.log(JSON.stringify(span));
    const runs = await vi.waitFor(async () => {
      const all = await query<{ status: string; error: string | null; took: string }>(`select status, error, extract(epoch from completed_at - started_at) as took from sys_job_run where job_name in ('erp_work_out_costs', 'erp_work_out_margins') order by started_at`);
      expect(all.every(({ status }) => status === 'success')).toBe(true);
      return all;
    }, { timeout: 100_000, interval: 500 });
    console.log('the runs:', JSON.stringify(runs.map(({ took }) => Number(took))));
    // The 60 seconds of the design are for the valuing, which a-day.test.ts measures. Margins have no target of their own; a run ends after 8 minutes and starts every ten.
    expect.soft(Math.max(...runs.map(({ took }) => Number(took))), 'seconds').toBeLessThan(120);
  }, 700_000);
});
