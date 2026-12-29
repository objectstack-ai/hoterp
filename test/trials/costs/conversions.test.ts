import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { runCosts } from '../../costs/costs-office';

/** Rule 365 of docs/stages/07/design.md: how long the costing job needs for items that conversions join. Written past the app, like the volume. */
describe('conversions', () => {
  let room: Awaited<ReturnType<typeof runCosts>>;
  let stamp: string, person: string, warehouse: string;
  const query = <Row,>(sql: string) => room.app.database.query<Row>(sql);
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  beforeAll(async () => {
    room = await runCosts('test/costs/objectstack.config.ts');
    const [first] = await query<{ organization: string; person: string; id: string }>('select organization_id as organization, keeper as person, id from erp_warehouse limit 1');
    ({ person } = first); warehouse = first.id; stamp = `'${first.organization}', '${person}', '${person}'`;
  }, 200_000);
  afterAll(() => room?.close());

  interface Line { item: string; quantity: number; share?: number }
  const story = (name: string) => {
    let seed = 4242; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    let next = 0; const posted = Date.now() - 600_000;
    const items = new Set<string>(); const have = new Map<string, number>(); const [docs, lines, ledger, values]: string[][] = [[], [], [], []];
    const move = (item: string, at: number, quantity: number, reason: string, object: string, doc: string, line: number) => {
      const id = `${name}-l${++next}`; items.add(item); have.set(item, (have.get(item) ?? 0) + quantity);
      const when = `'${new Date(posted + next).toISOString()}'`;
      ledger.push(`('${id}', ${stamp}, '${day(at)}', '${item}', '${warehouse}', ${quantity}, 'H87', '${reason}', '${object}', '${doc}', '${doc}-${line}', ${line}, '${doc}', '${person}', ${when}, ${when})`);
      return { id, when };
    };
    const value = (row: string, item: string, at: number, on: number, quantity: number, amount: number, when: string) => values.push(`('${name}-v${++next}', ${stamp}, '${day(on)}', '${day(at)}', '${item}', '${row}', ${quantity}, 'H87', ${amount.toFixed(2)}, 'price', false, 'erp_stock_movement', '${row}', '${row}', 1, '${row}', ${when})`);
    return {
      rnd, have, items, count: () => docs.length,
      buy(item: string, at: number, quantity: number, each: number) { const { id, when } = move(item, at, quantity, 'purchase', 'erp_stock_movement', `${name}-r${next}`, 1); value(id, item, at, at, quantity, quantity * each, when); return { id, item, at }; },
      bill(row: { id: string; item: string; at: number }, on: number, amount: number) { value(row.id, row.item, row.at, on, 0, amount, `'${new Date(posted + next).toISOString()}'`); },
      sell(item: string, at: number, quantity: number) { move(item, at, -quantity, 'sale', 'erp_stock_movement', `${name}-s${next}`, 1); },
      convert(at: number, out: Line[], into: Line[]) {
        const doc = `${name}-c${++next}`; const typed = into.some(({ share }) => share !== undefined);
        docs.push(`('${doc}', ${stamp}, '${doc}', 'posted', '${day(at)}', '${warehouse}', ${typed ? "'shares'" : "'quantity'"}, now())`);
        [...out.map((line) => ({ ...line, side: 'out' })), ...into.map((line) => ({ ...line, side: 'in' }))].forEach(({ item, quantity, share, side }, i) => {
          move(item, at, side === 'out' ? -quantity : quantity, 'converted', 'erp_conversion', doc, i + 1);
          lines.push(`('${doc}-${i + 1}', ${stamp}, '${doc}', ${i + 1}, '${side}', '${item}', ${quantity}, ${quantity}, 'H87', ${share ?? 'null'})`);
        });
      },
      async load() {
        const known = new Set((await query<{ id: string }>('select id from erp_item')).map(({ id }) => id));
        const fresh = [...items].filter((item) => !known.has(item));
        const parts = (rows: string[]) => Array.from({ length: Math.ceil(rows.length / 1000) }, (_, i) => rows.slice(i * 1000, i * 1000 + 1000).join(','));
        const s = 'organization_id, created_by, updated_by';
        await room.app.database.atOnce(async (database) => {
          for (const some of parts(fresh.map((item) => `('${item}', ${stamp}, '${item}', '${item}', 'H87', 0, false, true)`))) await database.query(`insert into erp_item (id, ${s}, code, name, base_unit, decimals, batch_tracked, active) values ${some}`);
          for (const some of parts(docs)) await database.query(`insert into erp_conversion (id, ${s}, conversion_number, status, conversion_date, warehouse, share_by, posted_at) values ${some}`);
          for (const some of parts(lines)) await database.query(`insert into erp_conversion_line (id, ${s}, conversion, line_number, side, item, quantity, base_quantity, unit, share) values ${some}`);
          for (const some of parts(ledger)) await database.query(`insert into erp_stock_ledger (id, ${s}, ledger_date, item, warehouse, quantity, unit, reason, source_object, source_record, source_line, source_line_number, source_document_number, posted_by, posted_at, created_at) values ${some}`);
          for (const some of parts(values)) await database.query(`insert into erp_value_ledger (id, ${s}, value_date, ledger_date, item, stock_ledger, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at) values ${some}`);
        });
        const rows = [docs.length, ledger.length, values.length]; docs.length = lines.length = ledger.length = values.length = 0;
        return rows;
      },
      later(minutes: number) { next += minutes * 60_000; },
    };
  };
  /** Waits until everything is valued, and says how long the longest of the runs since then took. */
  const valued = async (name: string, what: string, items: Iterable<string>, rows: number[], since: number) => {
    const list = [...items].map((item) => `'${item}'`).join(',');
    await vi.waitFor(async () => {
      const [{ left }] = await query<{ left: string }>(`select count(*) as left from unnest(array[${list}]) i left join erp_item_cost c on c.item = i where c.valued_through is null or c.valued_through < '${new Date(since).toISOString()}'`);
      expect(Number(left)).toBe(0);
    }, { timeout: 500_000, interval: 200 });
    await vi.waitFor(async () => expect((await query(`select 1 from sys_job_run where job_name = 'erp_work_out_costs' and completed_at is null`)).length).toBe(0), { timeout: 200_000, interval: 50 });
    const runs = await query<{ took: string; error: string | null }>(`select extract(epoch from completed_at - started_at) as took, error from sys_job_run where job_name = 'erp_work_out_costs' and completed_at > '${new Date(since).toISOString()}' order by started_at`);
    const [{ written }] = await query<{ written: string }>(`select count(*) as written from erp_value_ledger where item in (${list}) and kind in ('average', 'converted') and posted_at > '${new Date(since).toISOString()}'`);
    const longest = Math.max(...runs.map(({ took }) => Number(took)));
    console.log(`${name}, ${what}: conversions, ledger and value rows ${rows}; the longest run ${longest.toFixed(1)} s; ${written} rows written`, runs.filter(({ error }) => error).map(({ error }) => error));
    // After two minutes a run no longer looks back for what was posted.
    expect(longest).toBeLessThan(120);
    // Rule 364 and 81: both sides are equal but for cents, and the value of an item is that of its rows and at zero without stock.
    const [wrong] = await query<{ items: string; apart: string | null }>(`select
      (select count(*) from erp_item_cost c where item in (${list}) and (c.value <> (select sum(amount) from erp_value_ledger v where v.item = c.item) or c.quantity <> (select sum(quantity) from erp_stock_ledger l where l.item = c.item) or c.value < 0 or (c.quantity = 0 and c.value <> 0))) as items,
      (select max(abs(total)) from (select sum(v.amount) as total from erp_value_ledger v where source_object = 'erp_conversion' and item in (${list}) group by source_record) t) as apart`);
    expect(Number(wrong.items)).toBe(0);
    expect(Number(wrong.apart ?? 0)).toBeLessThan(0.1);
  };
  const several = (s: ReturnType<typeof story>, names: string[], at: number, count: number, shares: (i: number) => 'one' | 'typed' | 'quantity') => {
    for (let i = 0; i < count; i++) {
      const from = names[i % names.length]; const others = names.filter((item) => item !== from);
      const [a, b] = [others[s.rnd(others.length)], others[s.rnd(others.length)]];
      const quantity = 1 + s.rnd(40); const kind = a === b ? 'one' : shares(i);
      s.convert(at, [{ item: from, quantity }], kind === 'one' ? [{ item: a, quantity: 1 + s.rnd(40) }] : [{ item: a, quantity: 1 + s.rnd(40), ...(kind === 'typed' && { share: 1 + s.rnd(9) }) }, { item: b, quantity: 1 + s.rnd(40), ...(kind === 'typed' && { share: 1 + s.rnd(9) }) }]);
    }
  };

  it('5 joined items, 1,000 conversions over 100 days', async () => {
    const s = story('hundred'); const names = ['A', 'B', 'C', 'D', 'E'].map((x) => `hundred-${x}`);
    const bought: ReturnType<typeof s.buy>[] = [];
    for (let at = -99; at <= 0; at++) {
      for (const item of names) if ((s.have.get(item) ?? 0) < 600) bought.push(s.buy(item, at, 500, 5 + s.rnd(2000) / 100));
      several(s, names, at, 10, (i) => (['one', 'typed', 'quantity'] as const)[i % 3]);
      s.sell(names[s.rnd(5)], at, 1 + s.rnd(9));
      if (at % 5 === 0) s.bill(bought[s.rnd(bought.length)], at, 1 + s.rnd(500) / 100);
    }
    let since = Date.now(); await valued('A', 'first valuation', s.items, await s.load(), since);
    s.later(9); s.bill(bought[0], 0, 12.34); // posted now: a bill of today for the oldest goods
    since = Date.now(); await valued('A', 'a bill of today for goods of the first day', s.items, await s.load(), since);
    s.buy(names[0], -99, 7, 11); since = Date.now(); await valued('A', 'a receipt dated back to the first day', s.items, await s.load(), since);
    several(s, names, 0, 1, () => 'typed'); since = Date.now(); await valued('A', 'one more conversion of today', s.items, await s.load(), since);
  }, 600_000);

  it('1,000 conversions of one day, among them 10 rings of 5 items', async () => {
    const s = story('oneday');
    for (let ring = 0; ring < 10; ring++) {
      const names = ['A', 'B', 'C', 'D', 'E'].map((x) => `oneday-${ring}${x}`);
      for (const item of names) s.buy(item, -1, 5000, 5 + s.rnd(2000) / 100);
      several(s, names, 0, 20, (i) => (['one', 'typed', 'quantity'] as const)[i % 3]);
    }
    for (let i = 0; i < 800; i++) { const from = `oneday-x${i % 400}`; if (i < 400) s.buy(from, -1, 100, 7 + (i % 9)); s.convert(0, [{ item: from, quantity: 10 }], [{ item: `oneday-y${i % 400}`, quantity: 10 }]); }
    const since = Date.now(); await valued('B', 'one day', s.items, await s.load(), since);
  }, 600_000);

  it('the same 850 items without a conversion', async () => {
    const s = story('plain');
    for (let i = 0; i < 850; i++) { s.buy(`plain-${i}`, -1, 100, 7 + (i % 9)); s.sell(`plain-${i}`, 0, 5); s.sell(`plain-${i}`, 0, 5); s.buy(`plain-${i}`, 0, 3, 8); }
    const since = Date.now(); await valued('P', 'no conversion', s.items, await s.load(), since);
  }, 600_000);

  it('1,000 conversions of one day in one ring', async () => {
    const s = story('onering'); const names = ['A', 'B', 'C', 'D', 'E'].map((x) => `onering-${x}`);
    for (const item of names) s.buy(item, -1, 50_000, 5 + s.rnd(2000) / 100);
    several(s, names, 0, 1000, (i) => (i % 2 ? 'typed' : 'quantity'));
    const since = Date.now(); await valued('C', 'one ring', s.items, await s.load(), since);
  }, 600_000);
});
