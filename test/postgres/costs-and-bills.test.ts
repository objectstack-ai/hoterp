import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { runCosts } from '../costs/costs-office';
import { billing } from '../costs/suppliers-bills';
import { day } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { beside } from '../money/credits/at-once';

/** Rules 74 and 76 of docs/stages/03/design.md when bills of suppliers are posted and reversed at the moment at which their lines are added to goods, or their goods are valued for the first time. */
describe('Costs and bills of suppliers at the same moment', () => {
  let room: Awaited<ReturnType<typeof runCosts>>;
  let bills: Awaited<ReturnType<typeof billing>>;
  let accounts: User[];
  beforeAll(async () => {
    room = await runCosts('test/costs/objectstack.config.ts');
    bills = await billing(room);
    accounts = await room.app.users(10, 'erp_accounts');
  }, 300_000);
  afterAll(() => room?.close());

  const worth = async (movement: string) => Number((await room.app.database.query<{ amount: string }>(
    `select sum(v.amount) as amount from erp_value_ledger v join erp_stock_ledger l on l.id = v.stock_ledger where v.kind <> 'average' and l.source_record = '${movement}'`))[0].amount);
  const price = (receipt: string) => room.app.database.query<{ expected: boolean; amount: string; quantity: string }>(
    `select v.expected, sum(v.amount) as amount, sum(v.quantity) as quantity from erp_value_ledger v join erp_stock_ledger l on l.id = v.stock_ledger where v.kind = 'price' and l.source_record = '${receipt}'
      group by 1 having sum(v.amount) <> 0 or sum(v.quantity) <> 0`);

  it('a line of a bill is not added to goods beside the reversal of the bill, and is by what a credit beside it left', async () => {
    const movement = await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 10 }], { date: day(-5) });
    const [movement_line] = movement.lines;
    const seen: Record<string, number> = {};
    let added = 0;
    for (let round = 0; round < 24; round++) {
      const bill = await bills.billed(-4, [{ price: 100 }]);
      const entry = await room.entered({ kind: 'added_cost', entry_date: day(-3), purchase_bill_line: bill.lines[0] }, [{ movement_line }]);
      const credited = round % 2 === 0;
      const credit = credited ? await bills.drafted(-4, [{ credited_line: bill.lines[0], price: 20, price_only: true }], { kind: 'credit' }) : undefined;
      const [other, posted] = await beside(round >> 1, () => (credit ? bills.post(credit) : bills.reverse(bill, 0)), () => room.postEntry(entry, accounts[0]));
      const outcome = `${credited ? 'credit' : 'reversal'} ${other.ok} entry ${posted.ok}`;
      seen[outcome] = (seen[outcome] ?? 0) + 1;
      const [{ amount, status }] = await room.rows('erp_cost_entry', { id: entry.id });
      const said = JSON.stringify([other, posted]);
      if (credited) {
        expect(posted.ok, said).toBe(true);
        expect(Number(amount), said).toBe(other.ok ? 80 : 100);
        if (!other.ok) expect(other).toMatchObject({ code: 'BILL_NOT_POSTED' });
      } else {
        expect(other.ok, said).toBe(!posted.ok);
        expect(posted.ok ? other : posted, said).toMatchObject({ code: posted.ok ? 'BILL_NOT_REVERSED' : 'COST_ENTRY_NOT_POSTED' });
      }
      if (status === 'posted') added += Number(amount);
      expect(await worth(movement.id)).toBe(100 + added);
    }
    // Otherwise this says nothing about who comes first.
    expect(Object.keys(seen).length, JSON.stringify(seen)).toBe(4);
    await room.valuesAddUp();
  }, 300_000);

  it('EX-03-98: the first valuation beside a bill', async () => {
    const received = await Promise.all(Array.from({ length: 20 }, async () => {
      const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
      const receipt = await room.received({ with: 'MILL', date: day(-6), lines: [{ for: order.lines[0], quantity: 10 }] });
      return { receipt: receipt.id, bill: await bills.drafted(-2, [{ order_line: order.lines[0], quantity: 10, price: 100 }]) };
    }));
    const runs = async () => Number((await room.app.database.query<{ begun: string }>(`select count(*) as begun from sys_job_run where job_name = 'erp_work_out_costs'`))[0].begun);
    for (let round = 0; round < 3; round++) {
      // As if this was all before costs were kept, and the version with them has just been installed.
      await room.app.database.query(`begin; delete from erp_value_ledger; delete from erp_purchase_order_cost; delete from erp_item_cost; commit`);
      const before = await runs();
      await vi.waitFor(async () => expect(await runs()).toBeGreaterThan(before), { timeout: 20_000, interval: 20 });
      const some = received.slice(round * 7, (round + 1) * 7);
      const posted = await Promise.all(some.map(({ bill }, i) => bills.post(bill, accounts[i])));
      expect(posted.filter(({ ok }) => !ok)).toEqual([]);
      await vi.waitFor(async () => expect((await room.rows('erp_item_cost')).find(({ item }) => item === room.idOf('DESK'))?.valued_through ?? null).not.toBeNull(), { timeout: 40_000, interval: 300 });
      for (const { receipt } of some) expect((await price(receipt)).map((row) => [row.expected, Number(row.amount), Number(row.quantity)])).toEqual([[false, 1000, 10]]);
    }
    await room.valuesAddUp();
  }, 300_000);
});
