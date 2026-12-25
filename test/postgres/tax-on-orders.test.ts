import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { runAccountsOffice } from '../money/accounts-office';

// Rule 53 of docs/stages/03/design.md with several people at once, and how long the longest order takes.
describe('Tax on orders, on PostgreSQL', () => {
  let office: Awaited<ReturnType<typeof runAccountsOffice>>;
  let sales: User[];
  beforeAll(async () => {
    office = await runAccountsOffice();
    sales = await office.app.users(20, 'erp_sales');
  }, 300_000);
  afterAll(() => office?.close());

  const sumsOf = async (id: string) => {
    const [{ total, tax, total_with_tax }] = await office.rows('erp_sales_order', { id });
    return [total, tax, total_with_tax].map(Number);
  };

  it('20 people add a line to one order: the tax is that of the sums of all lines', async () => {
    const [twenty, five] = [office.idOf(await office.rate(20)), office.idOf(await office.rate(5))];
    const { id } = await office.draftOrder('sales', { with: 'NORTH', lines: [] });
    expect(outcomes(await allAtOnce(sales, (by, i) => office.addOrderLine('sales', id, { item: 'DESK', quantity: 1, price: 0.33, tax_rate: i % 2 ? twenty : five }, by)))).toEqual({ ok: 20 });
    expect(await sumsOf(id)).toEqual([6.6, 0.83, 7.43]); // 3.30 at 20 percent is 0.66, and at 5 percent 0.17 (0.165)
  });

  it('a rate is made inactive while somebody gives it to a customer: never both', async () => {
    for (let round = 0; round < 20; round++) {
      const rate = office.idOf(await office.rate(20, `Round ${round}`));
      const NORTH = office.idOf('NORTH');
      const [retired, given] = await Promise.all([
        office.call('accountsManager', 'PATCH', `/data/erp_tax_rate/${rate}`, { active: false }),
        office.call('masterData', 'PATCH', `/data/erp_customer/${NORTH}`, { tax_rate: rate }),
      ]);
      expect([retired.ok, given.ok].filter(Boolean), `round ${round}: ${retired.message} / ${given.message}`).toHaveLength(1);
      if (retired.ok) expect(given.message).toBe(`Round ${round} is inactive. Choose another tax rate.`);
      else expect(retired.message).toContain('Customers with it: 1.');
      expect(await office.call('masterData', 'PATCH', `/data/erp_customer/${NORTH}`, { tax_rate: null })).toMatchObject({ ok: true });
    }
  });

  it('an order of 500 lines gets another customer, and every line another rate, within the time a person waits', { timeout: 300_000 }, async () => {
    const [twenty, five] = [office.idOf(await office.rate(20, 'Of North')), office.idOf(await office.rate(5, 'Of South'))];
    for (const [code, tax_rate] of [['NORTH', twenty], ['SOUTH', five]]) await office.call('masterData', 'PATCH', `/data/erp_customer/${office.idOf(code)}`, { tax_rate });
    const { id, number } = await office.draftOrder('sales', { with: 'NORTH', lines: [] });
    const csv = `Order,Item,Quantity,Price\n${`${number},DESK,1,10\n`.repeat(500)}`;
    expect((await office.call('sales', 'POST', '/data/erp_sales_order_line/import', { format: 'csv', csv, mappingName: 'erp_sales_order_line_spreadsheet' })).data).toMatchObject({ created: 500 });
    expect(await sumsOf(id)).toEqual([5000, 1000, 6000]);
    const start = performance.now();
    expect(await office.call('sales', 'PATCH', `/data/erp_sales_order/${id}`, { customer: office.idOf('SOUTH') })).toMatchObject({ ok: true });
    const seconds = (performance.now() - start) / 1000;
    console.log(`500 lines got another rate in ${seconds.toFixed(1)} s`);
    expect(await sumsOf(id)).toEqual([5000, 250, 5250]);
    // The hook has 30 seconds.
    expect(seconds).toBeLessThan(15);
  });
});
