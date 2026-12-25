import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { loadMoney, loadOrders, loadVolume } from '../fixtures/volume';
import { onThisMachine } from '../kit/in-time';
import { runAccountsOffice } from '../money/accounts-office';

/** docs/stages/03/design.md, *Speed*: with 1,000,000 ledger rows, 100,000 bills and 200,000 entries the running month in figures is there within 10 seconds, and a closing stays within the 30 that a button has. */
describe('The month in figures, beside 100,000 bills', () => {
  let office: Awaited<ReturnType<typeof runAccountsOffice>>;
  beforeAll(async () => {
    office = await runAccountsOffice();
    await loadVolume(office.app);
    await loadOrders(office.app);
    await loadMoney(office.app);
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
    took['everything so far'] = (await press('erp_running_month')).took;
    took['closing of all but the last 35 days'] = (await press('erp_close_accounts', { closed_through: day(-35) })).took;
    took['closing of the next 30'] = (await press('erp_close_accounts', { closed_through: day(-5) })).took;
    const running = await press('erp_running_month');
    took['the last five days'] = running.took;
    console.log(`in milliseconds: ${JSON.stringify(took)}`);
    const [{ worth, owed }] = await office.app.database.query<{ worth: string; owed: string }>('select (select sum(amount) from erp_value_ledger) as worth, (select sum(amount) from erp_receivable_entry) as owed');
    expect([Number(running.data.figures.stock.end), Number(running.data.figures.customers.open[0].owed)]).toEqual([Number(worth), Number(owed)]);
    expect(Math.max(took['everything so far'], took['the last five days'])).toBeLessThan(onThisMachine(10_000));
    expect(Math.max(took['closing of all but the last 35 days'], took['closing of the next 30'])).toBeLessThan(onThisMachine(30_000));
  }, 200_000);
});
