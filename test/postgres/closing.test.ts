import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { MonthInFigures } from '../../src/logic/accounts/month-in-figures';
import { day } from '../fixtures/stock-company';
import { runCosts } from '../costs/costs-office';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { accountsOffice } from '../money/accounts-office';
import { billing } from '../money/bills/acts';

/** Closing the accounts beside what others do at the same moment, twenty rounds each: rules 86 to 89 of docs/stages/03/design.md. The costing job runs every three seconds here. */
describe('Closing the accounts at the same moment', () => {
  const start = async () => {
    const costs = await runCosts('test/costs/objectstack.config.ts');
    const office = { ...costs, ...accountsOffice(costs) };
    office.know('Freight', (await office.create('accountsManager', 'erp_bill_category', { name: 'Freight' })).id);
    return { ...office, ...billing(office), delivered: costs.delivered };
  };
  let room: Awaited<ReturnType<typeof start>>;
  let managers: User[];
  beforeAll(async () => {
    room = await start();
    managers = await room.app.users(2, 'erp_accounts_manager');
  });
  afterAll(() => room?.close());

  const close = (closed_through: string, by: User = managers[0]) => by.call('POST', '/actions/erp_accounts_closing/erp_close_accounts', { params: { closed_through } });
  const months = async (): Promise<(MonthInFigures & { closed_at: number })[]> =>
    (await room.app.database.query<{ figures: MonthInFigures; created_at: string }>(`select figures, created_at from erp_accounts_closing where reopens = false order by created_at`))
      .map(({ figures, created_at }) => ({ ...(typeof figures === 'string' ? JSON.parse(figures) : figures), closed_at: Number(new Date(created_at)) }));
  /** As if everything had been posted ten minutes ago, so that nobody waits for its cost once the job has seen it. */
  const postedEarlier = () => room.app.database.query(`update erp_stock_ledger set posted_at = posted_at - interval '10 minutes' where posted_at > now() - interval '5 minutes';
    update erp_value_ledger set posted_at = posted_at - interval '10 minutes' where posted_at > now() - interval '5 minutes' and kind <> 'average'`);
  const closed = async (through: string) => {
    await vi.waitFor(async () => expect(await close(through)).toMatchObject({ ok: true }), { timeout: 40_000, interval: 500 });
  };
  const soon = (within = 120) => new Promise((resolve) => setTimeout(resolve, Math.random() * within));
  /** Every month begins where the one before has ended, and what changed is the difference. */
  const goOn = (all: MonthInFigures[]) => {
    for (const [i, { from, stock, through }] of all.entries()) {
      const cents = (amount: string) => Math.round(Number(amount) * 100);
      expect(Object.values(stock.changes).reduce((sum, amount) => sum + cents(amount!), cents(stock.start)), through).toBe(cents(stock.end));
      if (i) expect([from! > all[i - 1].through, stock.start]).toEqual([true, all[i - 1].stock.end]);
    }
  };

  it('two people close at once: one closing, with one set of figures', async () => {
    await room.closeThrough(day(-1));
    for (let round = 0; round < 20; round++) {
      const through = day(round - 90);
      const answers = await allAtOnce(managers, (by) => close(through, by));
      expect(outcomes(answers), JSON.stringify(answers)).toEqual({ ok: 2 });
      expect(await room.rows('erp_accounts_closing', { closed_through: through }), through).toHaveLength(1);
    }
    goOn(await months());
  });

  it('beside a bill that is posted: it is in the figures, or refused, or was let through in the same instant and stands in the ledger once', async () => {
    const seen = { refused: 0, counted: 0, 'let through': 0 };
    for (let round = 0; round < 20; round++) {
      const through = day(round - 60);
      const bill = await room.draftSalesBill({ bill_date: through, lines: [{ quantity: 1, price: 100 + round }] });
      const [answer, posted] = await Promise.all([soon().then(() => close(through)), soon(1_000).then(() => room.postBill(bill))]);
      expect(answer, JSON.stringify(answer)).toMatchObject({ ok: true });
      const month = (await months()).at(-1)!;
      expect(month.through).toBe(through);
      // What is billed and what is owed for it are of the same moment.
      const [{ owed, billed }] = await room.app.database.query<{ owed: string; billed: string }>(`select
        (select coalesce(sum(amount), 0) from erp_receivable_entry where entry_date <= '${through}') as owed, (select coalesce(sum(company_amount), 0) from erp_sales_bill where status = 'posted' and bill_date <= '${through}') as billed`);
      expect(Number(owed)).toBe(Number(billed));
      if (!posted.ok) {
        expect(posted, JSON.stringify(posted)).toMatchObject({ code: 'ACCOUNTS_CLOSED' });
        expect(Number(month.customers.billed)).toBe(0);
        seen.refused++;
      } else seen[Number(month.customers.billed) === 100 + round ? 'counted' : 'let through']++;
      const before = Number((await months()).at(-2)!.customers.open[0]?.owed ?? 0);
      const inFigures = Number(month.customers.open[0]?.owed ?? 0);
      if (Number(month.customers.billed)) expect(inFigures - before, 'both figures have the bill').toBeGreaterThanOrEqual(100 + round);
    }
    console.log('A bill beside a closing:', JSON.stringify(seen));
  });

  it('beside the costing job: refused while an item waits, and with the end that the job leaves', async () => {
    await room.app.startAnother();
    // The accounts are closed through that day, and stock may be opened as far.
    await room.closeThrough(day(-41));
    await room.receive('MAIN', [{ item: 'DESK', quantity: 1000, unit_cost: 10 }], { date: day(-39) });
    await postedEarlier();
    let refused = 0;
    for (let round = 0; round < 20; round++) {
      const through = day(round - 30);
      await room.receive('MAIN', [{ item: 'DESK', quantity: 3, unit_cost: 7 + round }], { date: through });
      await room.issue('MAIN', [{ item: 'DESK', quantity: 2 }], { date: through });
      await room.closeThrough(through);
      await postedEarlier();
      await room.app.database.query(`update erp_item_cost set valued_through = now() - interval '15 minutes'`);
      await vi.waitFor(async () => {
        const answer = await close(through);
        if (!answer.ok) refused++;
        expect(answer, JSON.stringify(answer)).toMatchObject({ ok: true });
      }, { timeout: 40_000, interval: 100 });
      const month = (await months()).at(-1)!;
      const [{ worth }] = await room.app.database.query<{ worth: string }>(`select sum(amount) as worth from erp_value_ledger where value_date <= '${through}'`);
      expect(Number(month.stock.end), through).toBe(Number(worth));
    }
    expect(refused).toBeGreaterThan(0);
    goOn((await months()).slice(1));
  });

  it('and stock is not reopened beside a closing to a day before it', async () => {
    const stockManagers = await room.app.users(1, 'erp_stock_manager');
    for (let round = 0; round < 20; round++) {
      const through = day(round % 2 ? -3 : -4);
      await room.closeThrough(day(-1));
      if (round % 2 === 0) await closed(day(-5));
      const [answer, reopened] = await Promise.all([soon().then(() => close(through)), soon().then(() => stockManagers[0].call('POST', '/data/erp_stock_closing', { closed_through: day(-5) }))]);
      expect(outcomes([answer, reopened]), JSON.stringify([answer, reopened])).toMatchObject({ ok: 1 });
    }
  });
});
