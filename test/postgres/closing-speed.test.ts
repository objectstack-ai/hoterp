import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { GOODS_TO_BILL, loadGoodsToBill, loadMoney, loadOrders, loadVolume } from '../fixtures/volume';
import { onThisMachine } from '../kit/in-time';
import { runAccountsOffice } from '../money/accounts-office';

/** docs/stages/03/design.md, *Speed*: with 1,000,000 ledger rows, 100,000 bills and 200,000 entries the running month in figures is there within 10 seconds, and a closing stays within the 30 that a button has. */
describe('The month in figures, beside 100,000 bills and 10,000 lines of issues to bill', () => {
  let office: Awaited<ReturnType<typeof runAccountsOffice>>;
  beforeAll(async () => {
    office = await runAccountsOffice();
    await loadVolume(office.app);
    await loadOrders(office.app);
    await loadMoney(office.app);
    await loadGoodsToBill(office.app);
  }, 600_000);
  afterAll(() => office?.close());

  const press = async (action: string, params: object = {}) => {
    const begun = performance.now();
    const answer = await office.call('accountsManager', 'POST', `/actions/erp_accounts_closing/${action}`, { params });
    const took = Math.round(performance.now() - begun);
    expect(answer, `${action} after ${took} ms: ${answer.message}`).toMatchObject({ ok: true });
    return { took, data: answer.data };
  };

  it('is there in time, and a month is closed in time', async () => {
    await office.closeThrough(day(-1));
    const took: Record<string, number> = {};
    took['the first closing, of all but the last 35 days'] = (await press('erp_close_accounts', { closed_through: day(-35) })).took;
    const running = await press('erp_running_month');
    took['the running month'] = running.took;
    took['the closing of that month'] = (await press('erp_close_accounts', { closed_through: day(-5) })).took;
    console.log(`in milliseconds: ${JSON.stringify(took)}`);
    const [{ worth, owed, to_bill }] = await office.app.database.query<Record<'worth' | 'owed' | 'to_bill', string>>(`select (select sum(amount) from erp_value_ledger) as worth, (select sum(amount) from erp_receivable_entry where currency = 'USD') as owed,
      (select sum(to_bill_quantity * 10) from erp_sales_order_line) as to_bill`);
    const { stock, customers, delivered_not_billed, received_not_billed, billed_not_here } = running.data.figures;
    expect([stock.end, customers.open.find(({ currency }: { currency: string }) => currency === 'USD').owed, delivered_not_billed.at_cost, delivered_not_billed.at_price].map(Number)).toEqual([Number(worth), Number(owed), Number(to_bill) + GOODS_TO_BILL.delivered, Number(to_bill) + GOODS_TO_BILL.delivered]);
    expect([received_not_billed, billed_not_here].map(Number)).toEqual([GOODS_TO_BILL.received, GOODS_TO_BILL.not_here]);
    expect(took['the running month']).toBeLessThan(onThisMachine(10_000));
    expect(Math.max(...Object.values(took))).toBeLessThan(onThisMachine(30_000));
  }, 200_000);
});
