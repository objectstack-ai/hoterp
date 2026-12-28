import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { day } from '../fixtures/stock-company';
import { GOODS_TO_BILL, loadGoodsToBill, loadMoney, loadOrders, loadVolume } from '../fixtures/volume';
import { onThisMachine } from '../kit/in-time';
import { runAccountsOffice } from '../money/accounts-office';
import { billing } from '../money/bills/acts';
import { exporting } from '../money/export/acts';

/** docs/stages/03/design.md, *Speed*: with 1,000,000 ledger rows, 100,000 bills and 200,000 entries the running month in figures is there within 10 seconds, and a closing, or an export that has only its cost journals to make and leaves the rest to its job after eight seconds, stays within the 30 that a button has. */
describe('The month in figures, beside 100,000 bills and 10,000 lines of issues to bill', () => {
  let office: Awaited<ReturnType<typeof runAccountsOffice>>;
  beforeAll(async () => {
    office = await runAccountsOffice();
    await office.app.database.atOnce(async (database) => {
      for (const load of [loadVolume, loadOrders, loadMoney, loadGoodsToBill]) await load({ database });
    });
  }, 600_000);
  afterAll(() => office?.close());

  const press = async (action: string, params: object = {}) => {
    const begun = performance.now();
    const answer = await office.call('accountsManager', 'POST', `/actions/erp_accounts_closing/${action}`, { params });
    const took = Math.round(performance.now() - begun);
    expect(answer, `${action} after ${took} ms: ${answer.message}`).toMatchObject({ ok: true });
    return { took, data: answer.data };
  };

  /** How long the closing of a month took. */
  let closing = 0;
  it('is there in time, and a month is closed in time', async () => {
    await office.closeThrough(day(-1));
    const took: Record<string, number> = {};
    took['the first closing, of all but the last 35 days'] = (await press('erp_close_accounts', { closed_through: day(-35) })).took;
    const running = await press('erp_running_month');
    took['the running month'] = running.took;
    took['the closing of that month'] = (await press('erp_close_accounts', { closed_through: day(-5) })).took;
    closing = took['the closing of that month'];
    console.log(`in milliseconds: ${JSON.stringify(took)}`);
    const [{ worth, owed, to_bill }] = await office.app.database.query<Record<'worth' | 'owed' | 'to_bill', string>>(`select (select sum(amount) from erp_value_ledger) as worth, (select sum(amount) from erp_receivable_entry where currency = 'USD') as owed,
      (select sum(to_bill_quantity * 10) from erp_sales_order_line) as to_bill`);
    const { stock, customers, delivered_not_billed, received_not_billed, billed_not_here } = running.data.figures;
    expect([stock.end, customers.open.find(({ currency }: { currency: string }) => currency === 'USD').owed, delivered_not_billed.at_cost, delivered_not_billed.at_price].map(Number)).toEqual([Number(worth), Number(owed), Number(to_bill) + GOODS_TO_BILL.delivered, Number(to_bill) + GOODS_TO_BILL.delivered]);
    expect([received_not_billed, billed_not_here].map(Number)).toEqual([GOODS_TO_BILL.received, GOODS_TO_BILL.not_here]);
    expect(took['the running month']).toBeLessThan(onThisMachine(10_000));
    expect(Math.max(...Object.values(took))).toBeLessThan(onThisMachine(30_000));
  }, 200_000);

  it('and goods that are billed with a later day while it works are still in it', async () => {
    const { billGoods, made, posted } = billing(office);
    const kept = async () => {
      const [{ figures }] = await office.app.database.query<{ figures: any }>(`select figures from erp_accounts_closing where reopens = false order by created_at desc limit 1`);
      return (typeof figures === 'string' ? JSON.parse(figures) : figures).delivered_not_billed;
    };
    const before = await kept();
    // Issues of eleven days ago and more, of twenty lines each.
    let meanwhile = 0;
    for (const [movement, part] of [['volume-g10', 0.3], ['volume-g11', 0.5], ['volume-g12', 0.65]] as const) {
      const [bill] = await made(billGoods({ id: movement }));
      await press('erp_close_accounts', { closed_through: day(-35) });
      let closed = false;
      await Promise.all([
        press('erp_close_accounts', { closed_through: day(-5) }).then(() => { closed = true; }),
        new Promise((resolve) => setTimeout(resolve, part * closing)).then(() => posted(bill)).then(() => { if (!closed) meanwhile++; }),
      ]);
      expect([movement, await kept()]).toEqual([movement, before]);
    }
    expect(meanwhile).toBeGreaterThan(1);
  }, 200_000);

  it('and the cost journals of both months are made in time', async () => {
    // The bills and payments have gone out before, so that the button comes to the cost journals at once.
    await office.app.database.query(`insert into erp_accounting_export (id, organization_id, export_number, through, status, created_at) select 'volume-e', organization_id, 'AE-000000', '${day(-1)}', 'made', now() from erp_warehouse where id = 'volume-w1'`);
    await Promise.all(['sales_bill', 'purchase_bill', 'customer_payment', 'supplier_payment'].map((table) => office.app.database.query(`update erp_${table} set accounting_export = 'volume-e'`)));
    const begun = performance.now();
    const made = await exporting(office).make(day(-1));
    const took = Math.round(performance.now() - begun);
    expect(made, made.message).toMatchObject({ ok: true });
    // The button works for eight seconds. On a slow machine the job does the rest.
    await vi.waitFor(async () => expect(await office.rows('erp_accounting_export', { id: made.data.id })).toMatchObject([{ status: 'made' }]), { timeout: 150_000, interval: 500 });
    console.log(`in milliseconds: ${JSON.stringify({ 'an export with the cost journals of both closings': took, 'until it is made': Math.round(performance.now() - begun) })}`);
    const [{ booked, closed }] = await office.app.database.query<Record<'booked' | 'closed', string>>(`select (select sum(coalesce(debit, 0) - coalesce(credit, 0)) from erp_export_row where booked_for = 'stock') as booked,
      (select sum(amount) from erp_value_ledger where value_date <= '${day(-5)}') as closed`);
    expect(Number(booked)).toBe(Number(closed));
    expect(took).toBeLessThan(onThisMachine(30_000));
  }, 200_000);

  it('and so does a company that begins late: its first closing is of a day 195 days back', async () => {
    // After this no closing counts any more, so the next one is a first one again. Everything of 194 days is then dated after it.
    expect((await press('erp_close_accounts', { closed_through: day(-196) })).data).toMatchObject({ reopened: day(-196) });
    const { took } = await press('erp_close_accounts', { closed_through: day(-195) });
    console.log(`in milliseconds: ${took}`);
    expect(took).toBeLessThan(onThisMachine(30_000));
  }, 100_000);
});
