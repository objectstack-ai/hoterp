import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCosts } from '../../costs/costs-office';
import { timedRun } from './timed-run';

type Moved = { id: string; day: string; document: string; line: number; quantity: number; came: number | null; written: number };
/**
 * Rule 77 by hand, for goods that only come in at a price and leave, in cents: on each day everything that is there or comes in is one amount, and what leaves takes its share in the order of posting (*Sharing an amount*), the
 * rest stays. ⛔ Without anything from src/logic, which it checks. Answers by the row what it is worth.
 */
const byHand = (rows: Moved[]) => {
  const order = (a: Moved, b: Moved) => (a.day !== b.day ? (a.day < b.day ? -1 : 1) : a.document !== b.document ? (a.document < b.document ? -1 : 1) : a.line - b.line);
  const days = new Map<string, Moved[]>();
  for (const row of [...rows].sort(order)) days.set(row.day, [...(days.get(row.day) ?? []), row]);
  const worth: Record<string, number> = {};
  let [quantity, amount] = [0n, 0n];
  for (const day of days.values()) {
    for (const row of day.filter(({ came }) => came !== null)) {
      worth[row.id] = row.came!;
      quantity += BigInt(row.quantity);
      amount += BigInt(row.came!);
    }
    for (const row of day.filter(({ came }) => came === null)) {
      const out = BigInt(-row.quantity);
      const part = (2n * amount * out + quantity) / (2n * quantity);
      worth[row.id] = -Number(part);
      quantity -= out;
      amount -= part;
    }
  }
  return worth;
};

/** One item that moves very often: the job reads all its rows at once when it values it for the first time. Written past the app, like the volume. */
describe('an item with very many rows', () => {
  let room: Awaited<ReturnType<typeof runCosts>>;
  const query = <Row,>(sql: string) => room.app.database.query<Row>(sql);
  beforeAll(async () => { room = await runCosts(); }, 300_000);
  afterAll(() => room?.close());

  /** Every row is worth in the app what it is by hand. */
  const agrees = async (item: string) => {
    const rows = (await query<Record<keyof Moved, string | null>>(`
      select l.id, l.ledger_date::text as day, l.source_document_number as document, l.source_line_number as line, l.quantity,
        (select round(sum(v.amount) * 100) from erp_value_ledger v where v.stock_ledger = l.id and v.kind in ('price', 'added')) as came,
        (select round(sum(v.amount) * 100) from erp_value_ledger v where v.stock_ledger = l.id) as written
      from erp_stock_ledger l where l.item = '${item}'`)).map((row) => ({ ...row, line: Number(row.line), quantity: Number(row.quantity), came: row.came === null ? null : Number(row.came), written: Number(row.written) }) as Moved);
    const worth = byHand(rows);
    const others = rows.filter(({ id, written }) => written !== worth[id]);
    console.log(item, `${rows.length} rows compared, ${others.length} differ`);
    expect(others.slice(0, 5).map((row) => ({ ...row, by_hand: worth[row.id] }))).toEqual([]);
  };

  it.each([5_000, 20_000, 50_000, 100_000])('%i of them', async (rows) => {
    const [{ organization, person }] = await query<{ organization: string; person: string }>('select organization_id as organization, keeper as person from erp_warehouse limit 1');
    const [item, stamp] = [`many-${rows}`, `'${organization}', '${person}', '${person}'`];
    // In every ten 100 come in, at 3 to 7 each, and 10 go out nine times.
    await query(`
      insert into erp_item (id, organization_id, created_by, updated_by, code, name, base_unit, decimals, batch_tracked, active) values ('${item}', ${stamp}, 'MANY-${rows}', 'Many', 'H87', 0, false, true);
      insert into erp_stock_ledger (id, organization_id, created_by, updated_by, ledger_date, item, warehouse, quantity, unit, reason, source_object, source_record, source_line, source_line_number, source_document_number, posted_by, posted_at, created_at)
        select '${item}-' || i, ${stamp}, day, '${item}', (select id from erp_warehouse limit 1), case when i % 10 = 1 then 100 else -10 end, 'H87', case when i % 10 = 1 then 'purchase' else 'sale' end,
          'erp_stock_movement', '${item}-m' || i / 500, '${item}-ml' || i, i % 500 + 1, 'MANY' || i / 500, '${person}', day, day
        from generate_series(1, ${rows}) i, lateral (select current_date - 1000 + (i * 990 / ${rows})::int as day) d;
      insert into erp_value_ledger (id, organization_id, created_by, updated_by, value_date, ledger_date, item, stock_ledger, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at)
        select 'v-' || id, organization_id, created_by, updated_by, ledger_date, ledger_date, item, id, quantity, unit, quantity * (3 + source_line_number / 10 % 5), 'price', false, source_object, source_record, source_line, source_line_number, source_document_number, posted_at
        from erp_stock_ledger where item = '${item}' and quantity > 0;
      analyze`);
    await timedRun(room, `${rows} rows:`, async () => (await query(`select id from erp_item_cost where item = '${item}' and valued_through is not null`)).length === 1, 200_000);
    const [{ value, quantity, sum }] = await query<{ value: string; quantity: string; sum: string }>(`select c.value, c.quantity, (select sum(amount) from erp_value_ledger v where v.item = c.item) as sum from erp_item_cost c where item = '${item}'`);
    expect([Number(value), Number(quantity)]).toEqual([Number(sum), rows]);
    await agrees(item);

    // Then a cost of today that is added to the first receipt of all changes every day since.
    await query(`
      update erp_stock_ledger set posted_at = posted_at - interval '1 hour' where item = '${item}';
      update erp_value_ledger set posted_at = now() - interval '1 hour' where item = '${item}';
      update erp_item_cost set valued_through = now() - interval '30 minutes' where item = '${item}';
      insert into erp_value_ledger (id, organization_id, created_by, updated_by, value_date, ledger_date, item, stock_ledger, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at)
        select 'late-' || id, organization_id, created_by, updated_by, current_date, ledger_date, item, id, 0, unit, 1000, 'added', false, source_object, source_record, source_line, source_line_number, source_document_number, now() - interval '10 minutes'
        from erp_stock_ledger where id = '${item}-1'`);
    await timedRun(room, `${rows} rows, a late cost:`, async () => (await query(`select id from erp_item_cost where item = '${item}' and valued_through > now() - interval '15 minutes'`)).length === 1, 200_000);
    const [then] = await query<{ value: string; sum: string }>(`select c.value, (select sum(amount) from erp_value_ledger v where v.item = c.item) as sum from erp_item_cost c where item = '${item}'`);
    expect(Number(then!.value)).toBe(Number(then!.sum));
    await agrees(item);
  }, 300_000);

  // One receipt of long ago and a sale in every other row, each with a document of its own: a cost that is added to it changes every single row, and so does its reversal.
  // A bill at another price than the order does the same: what was expected goes and the price of the bill comes.
  type Value = [kind: string, expected: boolean, quantity: number, amount: number];
  const added = (amount: number): Value[] => [['added', false, 0, amount]];
  it.each<[number, string, Record<string, Value[]>, number]>([
    [20_000, 'a late cost and its reversal', { 'a late cost': added(1000), 'its reversal': added(-1000) }, 0],
    [50_000, 'a late cost and its reversal', { 'a late cost': added(1000), 'its reversal': added(-1000) }, 0],
    [22_000, 'a bill at another price', { 'its bill': [['price', true, -66_000, -90_420], ['price', false, 66_000, 91_080]] }, 660],
  ])('%i of them from one receipt, with %s', async (rows, _what, steps, more) => {
    const [{ organization, person }] = await query<{ organization: string; person: string }>('select organization_id as organization, keeper as person from erp_warehouse limit 1');
    const [item, stamp] = [`once-${rows}`, `'${organization}', '${person}', '${person}'`];
    await query(`
      insert into erp_item (id, organization_id, created_by, updated_by, code, name, base_unit, decimals, batch_tracked, active) values ('${item}', ${stamp}, 'ONCE-${rows}', 'Once', 'H87', 0, false, true);
      insert into erp_stock_ledger (id, organization_id, created_by, updated_by, ledger_date, item, warehouse, quantity, unit, reason, source_object, source_record, source_line, source_line_number, source_document_number, posted_by, posted_at, created_at)
        select '${item}-' || i, ${stamp}, day, '${item}', (select id from erp_warehouse limit 1), case when i = 0 then ${rows * 3} else -(1 + i % 3) end, 'H87', case when i = 0 then 'purchase' else 'sale' end,
          'erp_stock_movement', '${item}-m' || i, '${item}-ml' || i, 1, 'ONCE' || i, '${person}', now() - interval '5 hours', now()
        from generate_series(0, ${rows - 1}) i, lateral (select current_date - 300 + (i::bigint * 290 / ${rows})::int as day) d;
      insert into erp_value_ledger (id, organization_id, created_by, updated_by, value_date, ledger_date, item, stock_ledger, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at)
        select 'v-' || id, organization_id, created_by, updated_by, ledger_date, ledger_date, item, id, quantity, unit, quantity * 1.37, 'price', true, source_object, source_record, source_line, source_line_number, source_document_number, posted_at
        from erp_stock_ledger where item = '${item}' and quantity > 0;
      analyze`);
    const isValued = (since: string) => async () => (await query(`select id from erp_item_cost where item = '${item}' and valued_through > ${since}`)).length === 1;
    await timedRun(room, `${rows} rows from one receipt:`, isValued(`now() - interval '1 hour'`), 200_000);
    await agrees(item);
    const worth = async () => Number((await query<{ value: string }>(`select value from erp_item_cost where item = '${item}'`))[0]!.value);
    const before = await worth();
    for (const [what, values] of Object.entries(steps)) {
      await query(`
        update erp_value_ledger set posted_at = now() - interval '1 hour' where item = '${item}';
        update erp_item_cost set valued_through = now() - interval '30 minutes' where item = '${item}';
        insert into erp_value_ledger (id, organization_id, created_by, updated_by, value_date, ledger_date, item, stock_ledger, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at)
          select '${what} ' || v.expected || l.id, organization_id, created_by, updated_by, current_date, ledger_date, item, id, v.quantity, unit, v.amount, v.kind, v.expected, source_object, source_record, source_line, source_line_number, source_document_number, now() - interval '10 minutes'
          from erp_stock_ledger l, (values ${values.map(([kind, expected, quantity, amount]) => `('${kind}', ${expected}, ${quantity}, ${amount})`).join(', ')}) v (kind, expected, quantity, amount) where l.id = '${item}-0'`);
      await timedRun(room, `${rows} rows from one receipt, ${what}:`, isValued(`now() - interval '15 minutes'`), 200_000);
      await agrees(item);
    }
    const [{ sum }] = await query<{ sum: string }>(`select sum(amount) as sum from erp_value_ledger where item = '${item}' and stock_ledger = '${item}-0' and kind in ('price', 'added')`);
    expect(Number(sum)).toBeCloseTo(rows * 3 * 1.37 + more, 2);
    if (!more) expect(await worth()).toBe(before);
  }, 600_000);

  // The margins follow, a part at a time (rule 82). The bills have ten lines each, and every line costs something else after each step.
  it.each([5_000, 100_000])('%i of them from one receipt, all billed: every margin follows a late cost, its reversal and a bill at another price', async (rows) => {
    const [{ organization, person }] = await query<{ organization: string; person: string }>('select organization_id as organization, keeper as person from erp_warehouse limit 1');
    const [item, stamp, by] = [`sold-${rows}`, `'${organization}', '${person}', '${person}'`, 'id, organization_id, created_by, updated_by'];
    await query(`
      insert into erp_item (${by}, code, name, base_unit, decimals, batch_tracked, active) values ('${item}', ${stamp}, 'SOLD-${rows}', 'Sold', 'H87', 0, false, true);
      insert into erp_stock_ledger (${by}, ledger_date, item, warehouse, quantity, unit, reason, source_object, source_record, source_line, source_line_number, source_document_number, posted_by, posted_at, created_at)
        select '${item}-' || i, ${stamp}, current_date - 300 + (i::bigint * 290 / ${rows})::int, '${item}', (select id from erp_warehouse limit 1), case when i = 0 then ${rows * 3} else -(1 + i % 3) end, 'H87', case when i = 0 then 'purchase' else 'sale' end,
          'erp_stock_movement', '${item}-m' || i, '${item}-ml' || i, 1, 'SOLD' || i, '${person}', now() - interval '5 hours', now()
        from generate_series(0, ${rows - 1}) i;
      insert into erp_value_ledger (${by}, value_date, ledger_date, item, stock_ledger, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at)
        select 'v-' || id, organization_id, created_by, updated_by, ledger_date, ledger_date, item, id, quantity, unit, quantity * 1.37, 'price', true, source_object, source_record, source_line, source_line_number, source_document_number, posted_at
        from erp_stock_ledger where item = '${item}' and quantity > 0;
      insert into erp_sales_bill (${by}, bill_number, status, kind, customer, bill_date, rate_date, due_date, currency, net, tax, total, company_amount, exchange_rate, last_line_number, posted_at)
        select '${item}-b' || b, ${stamp}, 'SB-${rows}-' || b, 'posted', 'bill', (select id from erp_customer limit 1), current_date - 5, current_date - 5, current_date, 'USD', 10, 0, 10, 10, 1, 10, now() - interval '5 hours' + b * interval '1 second'
        from generate_series(0, ${rows / 10 - 1}) b;
      insert into erp_sales_bill_line (${by}, sales_bill, line_number, movement_line, item, quantity, unit, base_units_per_unit, base_quantity, base_unit, price, amount, rate_date, company_amount, exchange_rate)
        select '${item}-bl' || i, ${stamp}, '${item}-b' || i / 10, i % 10 + 1, '${item}-ml' || i, '${item}', 1 + i % 3, 'H87', 1, 1 + i % 3, 'H87', 3, 3 * (1 + i % 3), current_date - 5, 3 * (1 + i % 3), 1 from generate_series(1, ${rows - 1}) i;
      analyze`);
    const isDone = (since: string) => async () => (await query(`select id from erp_item_cost where item = '${item}' and margins_from is null and valued_through > ${since}`)).length === 1
      && Number((await query<{ n: string }>(`select count(*) as n from erp_sales_margin where item = '${item}' and cost is not null`))[0]!.n) === rows - 1;
    /** The cost of a line is what its delivery is worth, and the margin is what is left of 3.00 for each piece. */
    const follows = async () => {
      await agrees(item);
      const others = await query(`
        select m.id, m.cost, m.margin, w.worth from erp_sales_margin m join erp_sales_bill_line b on b.id = m.sales_bill_line
          join (select l.source_line, -sum(v.amount) as worth from erp_stock_ledger l join erp_value_ledger v on v.stock_ledger = l.id where l.item = '${item}' group by l.source_line) w on w.source_line = b.movement_line
        where m.item = '${item}' and (m.cost is distinct from w.worth or m.margin is distinct from 3 * b.base_quantity - w.worth)`);
      console.log(item, `${rows - 1} margins compared, ${others.length} differ`);
      expect(others.slice(0, 5)).toEqual([]);
    };
    await timedRun(room, `${rows} rows, all billed:`, isDone(`now() - interval '1 hour'`));
    await follows();
    // Each step changes the cost of every piece: by 1.00, back, and by 0.50.
    const [once, half] = [rows * 3, rows * 1.5];
    for (const [what, values] of Object.entries<Value[]>({ 'a late cost': added(once), 'its reversal': added(-once), 'its bill': [['price', true, -once, -once * 1.37], ['price', false, once, once * 1.37 + half]] })) {
      const [{ since }] = await query<{ since: string }>('select now()::text as since');
      await query(`
        update erp_value_ledger set posted_at = now() - interval '2 hours' where item = '${item}';
        update erp_item_cost set valued_through = now() - interval '30 minutes' where item = '${item}';
        insert into erp_value_ledger (${by}, value_date, ledger_date, item, stock_ledger, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at)
          select '${what} ' || v.expected || l.id, organization_id, created_by, updated_by, current_date, ledger_date, item, id, v.quantity, unit, v.amount, v.kind, v.expected, source_object, source_record, source_line, source_line_number, source_document_number, now() - interval '10 minutes'
          from erp_stock_ledger l, (values ${values.map(([kind, expected, quantity, amount]) => `('${kind}', ${expected}, ${quantity}, ${amount})`).join(', ')}) v (kind, expected, quantity, amount) where l.id = '${item}-0'`);
      await timedRun(room, `${rows} rows, all billed, ${what}:`, isDone(`'${since}'`));
      await follows();
    }
  }, 6_000_000);
});
