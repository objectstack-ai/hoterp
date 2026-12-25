import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Role } from '../../fixtures/stock-company';
import { runAccountsOffice } from '../../money/accounts-office';

const LINES = 500;

// "A bill of 500 plain lines, which writes *billed* on lines of posted stock movements", with the writes of the order in the design. Measured with a probe; what came out is in
// docs/stages/03/trials.md.
describe(`a bill of ${LINES} lines of goods that were sold without an order`, () => {
  let office: Awaited<ReturnType<typeof runAccountsOffice>>;
  let sold: string;
  let goods: { id: string; item: string }[];
  beforeAll(async () => {
    office = await runAccountsOffice('test/money/objectstack.config.ts');
    await load('masterData', 'erp_item', Array.from({ length: LINES }, (_, i) => ({ code: `FAST-${i}`, name: `Fast ${i}`, base_unit: 'H87', decimals: 0 })));
    const items = (await office.rows('erp_item')).filter(({ code }) => String(code).startsWith('FAST-')).map(({ id }) => id as string);
    const move = async (head: Record<string, unknown>) => {
      const { id } = await office.create('manager', 'erp_stock_movement', head);
      await load('manager', 'erp_stock_movement_line', items.map((item) => ({ stock_movement: id, item, quantity: 5, unit: 'H87' })));
      expect((await office.press('erp_stock_movement', 'erp_post_movement', id, 'manager')).ok).toBe(true);
      return id;
    };
    await move({ movement_type: 'receipt', reason: 'found', to_warehouse: office.idOf('MAIN') });
    sold = await move({ movement_type: 'issue', reason: 'sale', from_warehouse: office.idOf('MAIN'), customer: office.idOf('NORTH') });
    goods = (await office.rows('erp_stock_movement_line', { stock_movement: sold })).map(({ id, item }) => ({ id: id as string, item: item as string }));
  }, 400_000);
  afterAll(() => office?.close());

  const load = async (by: Role, object: string, rows: object[]) => {
    for (let i = 0; i < rows.length; i += 250) {
      const answer = await office.call(by, 'POST', `/data/${object}/import`, { format: 'json', writeMode: 'insert', rows: rows.slice(i, i + 250) });
      expect(answer.data?.created, JSON.stringify(answer).slice(0, 600)).toBe(Math.min(250, rows.length - i));
    }
  };

  it('is saved and posted', async () => {
    const times: Record<'import' | 'make' | 'date' | 'post', number[]> = { import: [], make: [], date: [], post: [] };
    const timed = async <T>(what: keyof typeof times, work: () => Promise<T>) => {
      const start = performance.now();
      const answer = await work();
      times[what].push(Math.round(performance.now() - start));
      return answer;
    };
    const twenty = office.idOf(await office.rate(20));
    for (let round = 1; round <= 4; round++) {
      const { id } = await office.draftSalesBill({});
      if (round === 1) await timed('import', () => load('accounts', 'erp_sales_bill_line', goods.map((line) => ({ sales_bill: id, movement_line: line.id, quantity: 1, price: 10, tax_rate: twenty }))));
      else expect(await timed('make', () => office.press('erp_sales_bill', 'probe_fill_bill', id, 'accounts', { movement: sold, tax_rate: twenty }))).toMatchObject({ ok: true });
      expect(await office.amounts('erp_sales_bill', id)).toMatchObject({ net: 5000, tax: 1000, total: 6000 });
      const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
      expect(await timed('date', () => office.call('accounts', 'PATCH', `/data/erp_sales_bill/${id}`, { bill_date: yesterday }))).toMatchObject({ ok: true });
      const answer = await timed('post', () => office.press('erp_sales_bill', 'probe_post_bill', id, 'accounts'));
      expect(answer.ok, `${answer.code} ${answer.message}`).toBe(true);
      expect(answer.data.lines).toBe(LINES);
      const billed = await office.rows('erp_stock_movement_line', { stock_movement: sold });
      expect(new Set(billed.map(({ billed_quantity }) => Number(billed_quantity)))).toEqual(new Set([round]));
    }
    console.log(`${LINES} lines imported by a person: ${times.import.join(', ')} ms; made by an action: ${times.make.join(', ')} ms; another bill date: ${times.date.join(', ')} ms; posting: ${times.post.join(', ')} ms`);
  }, 400_000);
});
