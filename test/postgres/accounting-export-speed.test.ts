import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DownloadCsv, DownloadExcel } from '../../src/actions/accounting-export.action';
import { onThisMachine } from '../kit/in-time';
import { exporting } from '../money/export/acts';
import { runCrediting } from '../money/credits/acts';
import { till, type Till } from '../money/till';

/** Bills with five lines each, a payment for every one, and their matches. A month of the largest company that docs/stages/03/design.md thinks of has 8,000: `BILLS=10000`. */
const COUNT = Number(process.env.BILLS ?? 1_000);

describe('An export of a large month, on PostgreSQL', () => {
  let office: Awaited<ReturnType<typeof runCrediting>> & ReturnType<typeof exporting>;
  let desk: Till;
  beforeAll(async () => {
    const room = await runCrediting();
    office = { ...room, ...exporting(room) };
    desk = till(room);
  }, 300_000);
  afterAll(() => office?.close());

  /** Copies these rows so many times, with ids of their own. `values` says what else a copy has, as SQL that knows its number `n`. */
  const copy = (table: string, where: string, values: Record<string, string>) => office.app.database.query(
    `insert into ${table} select (jsonb_populate_record(null::${table}, to_jsonb(t) || jsonb_build_object(${Object.entries({ id: `t.id || '-' || n`, ...values }).map(([field, sql]) => `'${field}', ${sql}`).join(', ')}))).* from ${table} t, generate_series(1, ${COUNT - 1}) n where ${where}`,
  );
  const copied = (field: string) => `t.${field} || '-' || n`;

  it('goes on in the background, and every file can be downloaded', async () => {
    await office.rate(20);
    const { id: bill } = await office.posted(await office.draftSalesBill({ lines: [1, 2, 3, 4, 5].map((price) => ({ price, tax: '20 percent' })) }));
    const { id: payment } = await desk.paid({ amount: 18, lines: [{ for: bill, amount: 18 }] });
    await copy('erp_sales_bill', `id = '${bill}'`, { bill_number: copied('bill_number') });
    await copy('erp_sales_bill_line', `sales_bill = '${bill}'`, { sales_bill: copied('sales_bill') });
    await copy('erp_sales_bill_tax', `sales_bill = '${bill}'`, { sales_bill: copied('sales_bill') });
    await copy('erp_customer_payment', `id = '${payment}'`, { payment_number: copied('payment_number') });
    await copy('erp_receivable', 'true', { source_record: copied('source_record'), source_document_number: copied('source_document_number') });
    await copy('erp_receivable_entry', 'true', { receivable: copied('receivable'), match_number: `case when t.match_number is null then null else ${copied('match_number')} end` });
    await office.app.database.query('analyze');

    const begun = performance.now();
    const answer = await office.make();
    const pressed = performance.now() - begun;
    expect(answer, answer.message).toMatchObject({ ok: true, data: { status: 'making' } });
    // A button that ran into its limit would have been stopped at 30 seconds.
    expect(pressed).toBeLessThan(onThisMachine(12_000));

    // Nobody who posts waits for it.
    let longest = 0;
    const exportOf = async () => (await office.rows('erp_accounting_export', { id: answer.data.id }))[0];
    for (;;) {
      const { status } = await exportOf();
      if (status === 'made') break;
      const posting = performance.now();
      await desk.paid({ amount: 1, reference: randomBytes(4).toString('hex') });
      longest = Math.max(longest, performance.now() - posting);
      await new Promise((done) => setTimeout(done, 1_000));
      expect(performance.now() - begun).toBeLessThan(onThisMachine(600_000));
    }
    const took = performance.now() - begun;
    const files = await office.filesOf(answer.data.id);
    const rows = (sheet: string) => files.filter((file) => file.sheet === sheet).reduce((sum, file) => sum + Number(file.rows), 0);
    expect(rows('sales_bills')).toBe(COUNT);
    expect(rows('sales_bill_lines')).toBe(5 * COUNT);
    expect(rows('matches')).toBe(COUNT);
    expect(rows('quickbooks_invoices')).toBe(5 * COUNT);
    expect(Math.max(...files.map((file) => Number(file.rows)))).toBeLessThan(50_000);

    const [long] = files.filter((file) => file.sheet === 'sales_bill_lines');
    const measured: Record<string, number> = { 'the button': pressed, 'the export': took, 'the longest posting beside it': longest };
    for (const action of [DownloadCsv, DownloadExcel]) {
      const from = performance.now();
      const response = await office.users.accounts.download((action.target as string).replace('${record.columns}', long.columns).replace('${ctx.recordId}', long.id));
      const body = Buffer.from(await response.arrayBuffer());
      expect(response.status).toBe(200);
      if (action === DownloadCsv) expect(body.toString('utf8').trimEnd().split('\n')).toHaveLength(Number(long.rows) + 1);
      measured[`${action.label} with ${long.rows} rows`] = performance.now() - from;
    }
    const from = performance.now();
    expect(await office.takeBack(answer.data.id)).toMatchObject({ ok: true });
    while ((await exportOf()).status !== 'taken_back') {
      await new Promise((done) => setTimeout(done, 1_000));
      expect(performance.now() - from).toBeLessThan(onThisMachine(600_000));
    }
    measured['Take Back'] = performance.now() - from;
    // Its files are deleted after that, and nobody waits for it.
    while ((await exportOf()).clearing) {
      await new Promise((done) => setTimeout(done, 1_000));
      expect(performance.now() - from).toBeLessThan(onThisMachine(900_000));
    }
    measured['until its files are gone'] = performance.now() - from;
    for (const table of ['erp_export_file', 'erp_export_row', 'erp_export_invoice_row', 'erp_export_match']) expect(await office.app.database.query(`select 1 from ${table} limit 1`), table).toEqual([]);
    console.log(`${COUNT} bills, ${files.length} files, ${files.reduce((sum, file) => sum + Number(file.rows), 0)} rows\n${Object.entries(measured).map(([what, ms]) => `${what}: ${Math.round(ms)} ms`).join('\n')}`);
  }, 1_500_000);
});
