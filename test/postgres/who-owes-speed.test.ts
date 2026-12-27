import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { runAccountsOffice } from '../money/accounts-office';
import { loadOrders, loadVolume } from '../fixtures/volume';
import { credit } from '../money/credit/credit';
import { till } from '../money/till';

const [CUSTOMERS, OPEN, SETTLED] = [100, 10_000, 90_000];

/** *Speed the stage is held to* in docs/stages/03/design.md: 100,000 bills and 190,000 entries, of which 10,000 are open. */
describe('Who owes what, with many open items, on PostgreSQL', () => {
  const start = async () => {
    const office = await runAccountsOffice();
    return { ...office, ...credit(office), desk: till(office) };
  };
  let office: Awaited<ReturnType<typeof start>>;
  beforeAll(async () => {
    office = await start();
    const { query } = office.app.database;
    // One of each is made by the app, and the others are copies of it.
    const bill = await office.desk.owes({ amount: 100 });
    const { id: customer } = await office.create('masterData', 'erp_customer', { code: 'MANY', name: 'Many' });
    const copies = (object: string, from: string, count: number, values: string) =>
      query(`insert into "${object}" select (jsonb_populate_record(one, to_jsonb(one) || jsonb_build_object(${values}))).* from "${object}" one, generate_series(1, ${count}) n where one.id = '${from}'`);
    await copies('erp_customer', customer, CUSTOMERS, `'id', 'C' || n, 'code', 'MANY-' || n, 'name', 'Many ' || n`);
    const [item] = await office.desk.itemsOf(bill);
    const [entry] = await office.rows('erp_receivable_entry', { receivable: item.id });
    // Dated over two years, and due 30 days later. Customer 1 has 1,500 of the open ones more than the others.
    const dated = `current_date - (n * 7919 % 730)`;
    const document = (n: string) => `'source_record', 'B' || ${n}, 'source_document_number', 'B' || lpad((${n})::text, 6, '0')`;
    await copies('erp_receivable', item.id, OPEN + SETTLED, `'id', 'R' || lpad(n::text, 6, '0'), 'customer', 'C' || (case when n <= 1500 then 1 else n % ${CUSTOMERS} + 1 end), ${document('n')},
      'item_date', ${dated}, 'due_date', ${dated} + 30, 'amount', 10 + n % 7, 'open_amount', case when n <= ${OPEN} then 10 + n % 7 else 0 end`);
    await copies('erp_receivable_entry', entry.id, OPEN + SETTLED, `'id', 'P' || n, 'receivable', 'R' || lpad(n::text, 6, '0'), ${document('n')}, 'entry_date', ${dated}, 'amount', 10 + n % 7`);
    // One more customer, of whom 1,500 bills are all open.
    await copies('erp_customer', customer, 1, `'id', 'C-OPEN', 'code', 'OPEN', 'name', 'Open'`);
    await copies('erp_receivable', item.id, 1500, `'id', 'Q' || n, 'customer', 'C-OPEN', 'source_record', 'QB' || n, 'source_document_number', 'QB' || n,
      'item_date', current_date - n % 700, 'due_date', current_date - n % 700 + 30, 'amount', 10, 'open_amount', 10`);
    await copies('erp_receivable_entry', entry.id, 1500, `'id', 'QE' || n, 'receivable', 'Q' || n, 'source_record', 'QB' || n, 'source_document_number', 'QB' || n, 'entry_date', current_date - n % 700, 'amount', 10`);
    // Settled ten days after their date, or today. Written off, because a match would need a payment on the other side.
    await copies('erp_receivable_entry', entry.id, SETTLED, `'id', 'M' || n, 'receivable', 'R' || lpad((n + ${OPEN})::text, 6, '0'), 'kind', 'written_off', ${document(`n + ${OPEN}`)},
      'entry_date', least(current_date, current_date - ((n + ${OPEN}) * 7919 % 730) + 10), 'amount', -(10 + (n + ${OPEN}) % 7)`);
    await query('analyze');
    for (let n = 1; n <= CUSTOMERS; n++) office.know(`MANY-${n}`, `C${n}`);
  }, 600_000);
  afterAll(() => office?.close());

  const timed = async <T>(what: string, work: () => Promise<T>) => {
    const begun = performance.now();
    const answer = await work();
    const took = Math.round(performance.now() - begun);
    console.log(`${what}: ${took} ms`);
    return { answer, took };
  };
  const sumIn = async (where: string) => Number((await office.app.database.query<{ sum: string }>(`select coalesce(sum(e.amount), 0) as sum from erp_receivable_entry e join erp_receivable r on r.id = e.receivable where ${where}`))[0].sum);

  it('ageing of today and of a day in the past takes less than two seconds, and adds up', async () => {
    await office.ageing();
    for (const on of [day(), day(-100)]) {
      const { answer, took } = await timed(`ageing on ${on}`, () => office.ageing('sales', on));
      expect(Object.keys(answer).length).toBeGreaterThan(CUSTOMERS);
      expect(answer['sum USD'].total).toBe(await sumIn(`e.entry_date <= '${on}'`));
      expect(answer['MANY-1 USD'].total).toBe(await sumIn(`e.entry_date <= '${on}' and r.customer = 'C1'`));
      expect(took).toBeLessThan(2_000);
    }
  });

  it('a statement of a customer among them takes less than two seconds', async () => {
    await office.pressStatement('MANY-7');
    for (const period of [{}, { from_date: day(-150), to_date: day(-100) }]) {
      const { took } = await timed('statement', () => office.pressStatement('MANY-8', period));
      expect(took).toBeLessThan(2_000);
    }
    const { before, after, lines } = await office.statement('MANY-8', { from_date: day(-150), to_date: day(-100) });
    expect([before, after]).toEqual([await sumIn(`e.entry_date < '${day(-150)}' and r.customer = 'C8'`), await sumIn(`e.entry_date <= '${day(-100)}' and r.customer = 'C8'`)]);
    expect(lines.length).toBeGreaterThan(50);
  });

  it('a customer with more than a thousand open items has a statement and counts for the limit with all of them', async () => {
    const { answer } = await timed('statement of 1,600 open items', () => office.statement('MANY-1'));
    const owed = await sumIn(`r.customer = 'C1'`);
    expect(answer.after).toBe(owed);
    expect(answer.open.length).toBeGreaterThan(1_500);
    expect(answer.open.reduce((sum, [, amount]) => sum + (amount as number), 0)).toBe(owed);
    await office.setCredit('MANY-1', { credit_limit: 5 });
    const { answer: counts } = await timed('Credit Limits', () => office.counts('MANY-1'));
    expect(counts).toBe(owed);
  });

  // The case of #575. Machines differ too much to hold it to its two seconds here, so what is held is the number of lines, which decides the time.
  it('1,500 bills that are all open are 1,500 lines of a statement over two years, and not 3,000', async () => {
    office.know('OPEN', 'C-OPEN');
    await timed('statement of 1,500 bills that are all open, over two years', () => office.pressStatement('OPEN', { from_date: day(-730) }));
    const { moved, open, lines, after } = await office.statement('OPEN', { from_date: day(-730) });
    expect([moved.length, open.length, lines.length, after]).toEqual([1500, 1500, 1500, 15_000]);
  });

  // The volume of stage 2: 5,000 orders of 20 lines, all of one customer. A function has 32 MB, which 10,000 whole lines fill.
  it('a customer with 100,000 order lines to deliver and to bill counts with all of them, and gets another order confirmed', async () => {
    await loadVolume(office.app);
    await loadOrders(office.app);
    const rate = office.idOf(await office.rate(7.25));
    await office.app.database.query(`update erp_sales_order_line set price = 0.33, amount = 49.5, tax_rate = '${rate}' where id like 'volume-ol%'`);
    office.know('VOLUME', 'volume-c');
    // Each line is 150 × 0.33 = 49.50, and each order 990.00 and 71.78 tax: of 71.775, once for the order. 5,000 of them are 5,308,900.00.
    await office.setCredit('VOLUME', { credit_limit: 5_309_900 });
    const { answer: counts } = await timed('Credit Limits, 100,000 lines', () => office.counts('VOLUME'));
    expect(counts).toBe(5_308_900);
    const order = (price: number) => office.draftOrder('sales', { with: 'VOLUME', lines: [{ item: 'DESK', quantity: 1, price }] });
    const confirm = ({ id }: { id: string }) => office.press('erp_sales_order', 'erp_confirm_sales_order', id, 'sales');
    const [above, within] = [await order(1000.01), await order(1000)];
    expect((await timed('Confirm, above the limit', () => confirm(above))).answer).toMatchObject({ code: 'CREDIT_NOT_ENOUGH' });
    expect((await timed('Confirm, within the limit', () => confirm(within))).answer).toMatchObject({ ok: true });
  });
});
