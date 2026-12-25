import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { day } from '../fixtures/stock-company';
import { runCosts } from '../costs/costs-office';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';

const T = day();
/** What costs come to when several people post, and two servers work them out, at the same moment. The calculation is that of the test: test/costs/probe-costing.ts. */
describe('Costs at the same moment', () => {
  let room: Awaited<ReturnType<typeof runCosts>>;
  let keepers: User[];
  beforeAll(async () => {
    room = await runCosts('test/costs/objectstack.config.ts');
    keepers = await room.app.users(12, 'erp_stock_manager');
    await room.app.startAnother();
  });
  afterAll(() => room?.close());

  const priceOf = async (receipts: string[]) => {
    const [{ amount, quantity }] = await room.app.database.query<{ amount: string; quantity: string }>(
      `select coalesce(sum(v.amount), 0) as amount, coalesce(sum(v.quantity), 0) as quantity from erp_value_ledger v join erp_stock_ledger l on l.id = v.stock_ledger where v.kind = 'price' and l.source_record in (${receipts.map((id) => `'${id}'`).join()})`);
    return { amount: Number(amount), quantity: Number(quantity) };
  };
  /** Waits for the costs of everything that was posted until now. */
  const valued = async (...codes: string[]) => {
    const now = new Date();
    await vi.waitFor(async () => {
      expect(await room.app.database.query(`select error from sys_job_run where job_name = 'erp_work_out_costs' and status not in ('success', 'running')`)).toEqual([]);
      const rows = await room.rows('erp_item_cost');
      for (const code of codes) expect(Number(new Date(rows.find(({ item }) => item === room.idOf(code))?.valued_through ?? 0)), code).toBeGreaterThan(Number(now));
    }, { timeout: 40_000, interval: 300 });
  };
  /** Whatever happened at the same moment: what is left of the price rows is what went out, once, and the value of the item is the rest. */
  const adds = async (code: string) => {
    const rows = await room.rows('erp_value_ledger', { item: room.idOf(code) });
    const total = (kind: string) => rows.filter((row) => row.kind === kind).reduce((sum, { amount }) => sum + Math.round(Number(amount) * 100), 0);
    const ledger = (await room.rows('erp_stock_ledger', { item: room.idOf(code) })).map(({ id, quantity }) => ({ id, quantity: Number(quantity) }));
    const came = ledger.reduce((sum, { quantity }) => sum + Math.max(0, quantity), 0);
    for (const { id, quantity } of ledger.filter((row) => row.quantity < 0)) {
      const own = rows.filter((row) => row.stock_ledger === id && row.kind === 'average').reduce((sum, { amount }) => sum + Math.round(Number(amount) * 100), 0);
      expect(Math.abs(own - (total('price') * quantity) / came), `${code} ${quantity}`).toBeLessThanOrEqual(0.5);
    }
    const [cost] = (await room.rows('erp_item_cost')).filter(({ item }) => item === room.idOf(code));
    expect(Math.round(Number(cost.value) * 100)).toBe(total('price') + total('average'));
    expect(Number(cost.quantity)).toBe(ledger.reduce((sum, { quantity }) => sum + quantity, 0));
  };

  it('EX-03-54 Twelve receipts and four returns of one order line: each has its price once, whoever was first', async () => {
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 100, price: 10 }] });
    const sent = await Promise.all(Array.from({ length: 4 }, () => room.received({ with: 'MILL', date: T, lines: [{ for: order.lines[0], quantity: 5 }] })));
    const drafts: { id: string }[] = [];
    for (let i = 0; i < 12; i++) {
      drafts.push(i < 8 ? await room.draftGoods('purchase', { with: 'MILL', date: T, lines: [{ for: order.lines[0], quantity: 5 }] }) : await room.draftReturn('purchase', sent[i - 8], { ...room.some(sent[i - 8], 2), date: T }));
    }
    const answers = await allAtOnce(keepers, (by, i) => room.postGoods('purchase', drafts[i], by));
    expect(outcomes(answers), JSON.stringify(answers)).toEqual({ ok: 12 });
    expect(await priceOf([...sent, ...drafts.slice(0, 8)].map(({ id }) => id))).toEqual({ amount: 520, quantity: 52 });
    await room.valuesAddUp();
  });

  it('EX-03-120 A Confirm at another price beside receipts: all that came in costs the new price from then on', async () => {
    for (let round = 0; round < 5; round++) {
      const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 100, price: 10 }] });
      const first = await room.received({ with: 'MILL', date: T, lines: [{ for: order.lines[0], quantity: 10 }] });
      const draft = await room.draftGoods('purchase', { with: 'MILL', date: T, lines: [{ for: order.lines[0], quantity: 10 }] });
      await room.press('erp_purchase_order', 'erp_reopen_purchase_order', order.id, 'purchasing');
      expect(await room.call('purchasing', 'PATCH', `/data/erp_purchase_order_line/${order.lines[0]}`, { price: 12 })).toMatchObject({ ok: true });
      const [confirmed, posted] = await Promise.all([room.confirmOrder(order), room.postGoods('purchase', draft, keepers[0])]);
      expect(confirmed, JSON.stringify(confirmed)).toMatchObject({ ok: true });
      // A receipt for an order that is being changed waits until it is confirmed: refused then, it is posted now.
      if (!posted.ok) expect(await room.postGoods('purchase', draft, keepers[0])).toMatchObject({ ok: true });
      expect(await priceOf([first.id, draft.id])).toEqual({ amount: 240, quantity: 20 });
    }
  });

  it('an item that somebody else values at the moment is left to them', async () => {
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 10, unit_cost: 1 }]);
    await valued('SCREW');
    await room.issue('MAIN', [{ item: 'SCREW', quantity: 1 }]);
    // Another server has the row for six seconds, in which both start. When it is done, nothing is left to do for ten minutes.
    const id = room.idOf('SCREW');
    await room.app.database.query(`begin; update erp_item_cost set value = 123.45, valued_through = now() + interval '10 minutes' where item = '${id}'; select pg_sleep(6); commit`);
    const runs = async () => Number((await room.app.database.query<{ ended: string }>(`select count(*) as ended from sys_job_run where job_name = 'erp_work_out_costs' and completed_at is not null`))[0].ended);
    const before = await runs();
    await vi.waitFor(async () => expect(await runs()).toBeGreaterThan(before + 3), { timeout: 40_000, interval: 300 });
    expect(Number((await room.rows('erp_item_cost')).find(({ item }) => item === id)!.value)).toBe(123.45);
    await room.app.database.query(`update erp_item_cost set valued_through = null`);
  });

  it('two servers value what twelve people post meanwhile: nothing is counted twice, and nothing left out', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 500, unit_cost: 7 }, { item: 'SCREW', quantity: 5000, unit_cost: 0.13 }]);
    for (let round = 0; round < 4; round++) {
      await allAtOnce(keepers, async (by, i) => {
        await room.moved(i % 3
          ? { type: 'issue', from: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }, { item: 'SCREW', quantity: 7 }] }
          : { type: 'receipt', to: 'MAIN', lines: [{ item: 'DESK', quantity: 2, unit_cost: 9 + i }, { item: 'SCREW', quantity: 30, unit_cost: 0.2 }] }, by);
        return { ok: true, status: 200 };
      });
    }
    await valued('DESK', 'SCREW');
    await adds('DESK');
    await adds('SCREW');
    await room.valuesAddUp();
    const at = await room.app.database.query<{ together: string }>(`select count(*) as together from sys_job_run a join sys_job_run b on a.id < b.id and a.started_at < b.completed_at and b.started_at < a.completed_at
      where a.job_name = 'erp_work_out_costs' and b.job_name = a.job_name`);
    expect(Number(at[0].together), 'runs that were at work at the same moment').toBeGreaterThan(0);
  });
});
