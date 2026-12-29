import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runConversions } from '../conversions/conversion-room';
import { day } from '../fixtures/stock-company';
import { onThisMachine } from '../kit/in-time';

/** How long people wait for what part 7D of docs/stages/07/design.md adds. */
describe('How fast conversions are', () => {
  let room: Awaited<ReturnType<typeof runConversions>>;
  beforeAll(async () => { room = await runConversions(); });
  afterAll(() => room?.close());
  const timed = async <T,>(what: string, limit: number, act: () => Promise<T>) => {
    const start = performance.now();
    const answer = await act();
    const took = performance.now() - start;
    console.log(`${what}: ${(took / 1000).toFixed(1)} s`);
    expect(took, what).toBeLessThan(onThisMachine(limit));
    return answer;
  };
  const many = async (as: 'masterData' | 'clerk', object: string, records: object[]) => {
    const ids: string[] = [];
    for (let i = 0; i < records.length; i += 100) {
      const operations = records.slice(i, i + 100).map((data) => ({ object, action: 'create', data }));
      const answer = await room.call(as, 'POST', '/batch', { operations, atomic: true });
      expect(answer.ok, answer.message).toBe(true);
      ids.push(...answer.data.results.map((one: { id?: string; data?: { id: string } }) => one.id ?? one.data!.id));
    }
    return ids;
  };

  it('a conversion of 100 lines is posted and reversed', async () => {
    const items = await many('masterData', 'erp_item', Array.from({ length: 100 }, (_, i) => ({ code: `FAST-${i}`, name: `Fast ${i}`, base_unit: 'H87', decimals: 0 })));
    items.forEach((id, i) => room.know(`FAST-${i}`, id));
    await room.receive('MAIN', Array.from({ length: 50 }, (_, i) => ({ item: `FAST-${i}`, quantity: 10 })));
    const draft = await room.drafted([], [], { share_by: 'quantity' });
    await many('clerk', 'erp_conversion_line', items.map((item, i) => ({ conversion: draft.id, side: i < 50 ? 'out' : 'in', item, quantity: 5, unit: 'H87' })));
    expect(await timed('Post of 100 lines', 5_000, () => room.postConversion(draft))).toMatchObject({ ok: true });
    expect(await timed('Reverse of 100 lines', 5_000, () => room.reverse(draft))).toMatchObject({ ok: true });
  });

  it('Conversion Costs over 10,000 lines', async () => {
    // As the actions would have written them: 10,000 conversions of a month, each of one item into one of 200.
    const { query } = room.app.database;
    const run = (sql: string) => query.call(room.app.database, sql);
    const [{ organization, person, id: warehouse }] = (await run('select organization_id as organization, keeper as person, id from erp_warehouse limit 1')) as { organization: string; person: string; id: string }[];
    const by = `'${organization}', '${person}', '${person}'`;
    const [from, to] = [day(-20), day(0)];
    const on = `date '${from}' + (n % 20)`;
    await run(`insert into erp_item (id, organization_id, created_by, updated_by, code, name, base_unit, decimals, batch_tracked, active) select 'many-' || n, ${by}, 'MANY-' || n, 'Many ' || n, 'H87', 0, false, true from generate_series(0, 199) n`);
    const ledger = 'insert into erp_stock_ledger (id, organization_id, created_by, updated_by, ledger_date, item, warehouse, quantity, unit, reason, source_object, source_record, source_line, source_line_number, source_document_number, posted_by, posted_at, created_at)';
    const values = 'insert into erp_value_ledger (id, organization_id, created_by, updated_by, value_date, ledger_date, item, stock_ledger, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at)';
    await run(`${ledger} select 'many-r' || n, ${by}, date '${day(-40)}', 'many-' || n, '${warehouse}', 1000, 'H87', 'purchase', 'erp_stock_movement', 'many-m' || n, 'many-ml' || n, 1, 'M' || n, '${person}', now(), now() from generate_series(0, 199) n`);
    await run(`${values} select 'many-rv' || n, ${by}, date '${day(-40)}', date '${day(-40)}', 'many-' || n, 'many-r' || n, 1000, 'H87', 5000, 'price', false, 'erp_stock_movement', 'many-m' || n, 'many-ml' || n, 1, 'M' || n, now() from generate_series(0, 199) n`);
    await run(`insert into erp_conversion (id, organization_id, created_by, updated_by, conversion_number, status, conversion_date, warehouse, posted_at) select 'many-c' || n, ${by}, 'CV-9' || lpad(n::text, 5, '0'), 'posted', ${on}, '${warehouse}', now() from generate_series(0, 9999) n`);
    await run(`${ledger} select 'many-i' || n, ${by}, ${on}, 'many-' || (n % 200), '${warehouse}', 10, 'H87', 'converted', 'erp_conversion', 'many-c' || n, 'many-cl' || n, 2, 'CV-9' || lpad(n::text, 5, '0'), '${person}', now(), now() from generate_series(0, 9999) n`);
    await run(`${values} select 'many-iv' || n, ${by}, ${on}, ${on}, 'many-' || (n % 200), 'many-i' || n, 10, 'H87', 50 + (n % 97), 'converted', false, 'erp_conversion', 'many-c' || n, 'many-cl' || n, 2, 'CV-9' || lpad(n::text, 5, '0'), now() from generate_series(0, 9999) n`);
    const report = await timed('Conversion Costs over 10,000 lines', 5_000, () => room.costsReport({ from_date: from, to_date: to }));
    expect(report.ok, report.message).toBe(true);
    expect([report.data.compared.length + report.data.more_compared, report.data.compared.length]).toEqual([10_000, 200]);
  });
});
