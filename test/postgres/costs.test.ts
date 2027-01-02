import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { day } from '../fixtures/stock-company';
import { runCosts } from '../costs/costs-office';
import { billingCustomers } from '../costs/customers-bills';
import type { Answer, User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';

const T = day();
/** What the run says whose connection the last test ends. */
const ENDED = 'terminating connection due to administrator command';
/** What costs come to when several people post, and two servers work them out, at the same moment. */
describe('Costs at the same moment', () => {
  let room: Awaited<ReturnType<typeof runCosts>>;
  let keepers: User[];
  let another: string;
  beforeAll(async () => {
    room = await runCosts('test/costs/objectstack.config.ts');
    keepers = await room.app.users(12, 'erp_stock_manager');
    another = await room.app.startAnother();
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
      expect(await room.app.database.query(`select error from sys_job_run where job_name = 'erp_work_out_costs' and status not in ('success', 'running') and error not like '%${ENDED}%'`)).toEqual([]);
      const rows = await room.rows('erp_item_cost');
      for (const code of codes) expect(Number(new Date(rows.find(({ item }) => item === room.idOf(code))?.valued_through ?? 0)), code).toBeGreaterThan(Number(now));
    }, { timeout: 40_000, interval: 300 });
  };
  /** What the job has written, by row of the stock ledger and day. */
  const averages = () => room.app.database.query(`select stock_ledger, value_date::text as day, sum(amount) as amount, sum(quantity) as quantity from erp_value_ledger where kind = 'average'
    group by 1, 2 having sum(amount) <> 0 or sum(quantity) <> 0 order by 1, 2`);
  /** Whatever happened at the same moment: it is as if nobody had posted while the job was at work. */
  const asWorkedOutAfresh = async (...codes: string[]) => {
    await valued(...codes);
    const [before, items, without] = [await averages(), await itemCosts(), await withoutCost()];
    await room.app.database.query(`begin; delete from erp_value_ledger where kind = 'average'; delete from erp_goods_without_cost; delete from erp_item_cost; commit`);
    await valued(...codes);
    expect(await averages()).toEqual(before);
    expect(await itemCosts()).toEqual(items);
    expect(await withoutCost()).toEqual(without);
    for (const { code, quantity, value } of items) {
      const [there] = await room.app.database.query<{ quantity: string; value: string }>(`select sum(l.quantity) as quantity, (select sum(amount) from erp_value_ledger where item = '${room.idOf(code)}') as value from erp_stock_ledger l where l.item = '${room.idOf(code)}'`);
      expect([Number(quantity), Number(value)], code).toEqual([Number(there.quantity), Number(there.value)]);
    }
  };
  const withoutCost = async () => (await room.rows('erp_goods_without_cost')).map((row) => `${row.source_document_number} ${row.source_line_number}: ${row.quantity}`).sort();
  const itemCosts = async () => (await room.rows('erp_item_cost')).map((row) => ({ code: room.codeOf(row.item)!, quantity: row.quantity, value: row.value })).sort((a, b) => (a.code < b.code ? -1 : 1));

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

  it('an entry whose kind is changed while it is posted is posted only by who may post that kind', async () => {
    const { lines: [movement_line] } = await room.receive('MAIN', [{ item: 'DESK', quantity: 1, unit_cost: 7 }]);
    const entry = await room.entered({ kind: 'set_cost' }, [{ movement_line, unit_cost: 9 }]);
    // A stock manager may set costs and add none. The button is pressed while the other kind is not saved yet.
    const changed = room.app.database.query(`begin; update erp_cost_entry set kind = 'added_cost', amount = 5 where id = '${entry.id}'; select pg_sleep(3); commit`);
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(await room.postEntry(entry, keepers[0])).toMatchObject({ ok: false, code: 'NOT_ALLOWED' });
    await changed;
    expect((await room.rows('erp_cost_entry', { id: entry.id }))[0]).toMatchObject({ kind: 'added_cost', status: 'draft' });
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

  it('two servers work out the margins of what is billed while the costs change: one row for each line, and none with a cost of before', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 500, unit_cost: 7 }, { item: 'SCREW', quantity: 5000, unit_cost: 0.13 }], { date: day(-4) });
    const north = await billingCustomers(room);
    /** Bills all lines of a posted movement at 20 each. */
    const bill = async (movement: string, on: number) =>
      north.billed(on, (await room.rows('erp_stock_movement_line', { stock_movement: movement })).map(({ id, base_quantity }) => ({ movement_line: id, quantity: Number(base_quantity), price: 20 })));
    const margins = () => room.app.database.query<{ line: string; cost: string | null; margin: string | null; worth: string; amount: string }>(`select l.id as line, l.company_amount as amount, m.cost, m.margin,
        -(select sum(v.amount) from erp_value_ledger v join erp_stock_ledger s on s.id = v.stock_ledger where s.source_line = l.movement_line) as worth
      from erp_sales_bill_line l left join erp_sales_margin m on m.sales_bill_line = l.id order by l.id`);
    // ⛔ Not sooner than two minutes after the last posting: until then each run of the costs finds it new, and says so to the margins, which have a job of their own.
    const settled = async (lines: number) => {
      await vi.waitFor(async () => {
        expect((await room.rows('erp_item_cost')).filter(({ margins_from }) => margins_from)).toEqual([]);
        const rows = await margins();
        expect(rows).toHaveLength(lines); // a line with two rows would be here twice
        for (const { line, cost, margin, worth, amount } of rows) expect([cost === null ? null : Number(cost), margin === null ? null : Number(margin)], line).toEqual([Number(worth), Math.round((Number(amount) - Number(worth)) * 100) / 100]);
      }, { timeout: 200_000, interval: 300 });
    };
    let lines = 0;
    for (let round = 0; round < 4; round++) {
      const drafts: { id: string }[] = [];
      for (let i = 0; i < 12; i++) {
        const date = day(-((round + i) % 4));
        const goods = (values: object) => [{ item: 'DESK', quantity: 2, ...values }, { item: 'SCREW', quantity: 30, ...values }];
        drafts.push(i % 2 ? await room.draft({ type: 'issue', from: 'MAIN', reason: 'sale', customer: room.idOf('NORTH'), date, lines: goods({}) }, 'manager') : await room.draft({ type: 'receipt', to: 'MAIN', date, lines: goods({ unit_cost: 9 + i + round }) }, 'manager'));
      }
      const answers = await allAtOnce(keepers, async (by, i) => {
        const answer = await room.post(drafts[i].id, by);
        if (i % 2) await bill(drafts[i].id, -((round + i) % 4));
        return answer;
      });
      expect(outcomes(answers), JSON.stringify(answers.filter(({ ok }) => !ok))).toEqual({ ok: 12 });
      lines += 12;
    }
    await valued('DESK', 'SCREW');
    await settled(lines);
    // Everything once more, by both at the same moment.
    const before = await margins();
    await room.app.database.query('delete from erp_sales_margin');
    await settled(lines);
    expect(await margins()).toEqual(before);
  }, 420_000);

  it('two servers value what twelve people post meanwhile, and one of them is killed: nothing is counted twice, and nothing left out', async () => {
    const accounts = await room.app.users(2, 'erp_accounts');
    await room.receive('MAIN', [{ item: 'DESK', quantity: 500, unit_cost: 7 }, { item: 'SCREW', quantity: 5000, unit_cost: 0.13 }], { date: day(-4) });
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 200, price: 10 }] });
    /** Each does another thing, on another day, about the same two items. */
    const prepared = async (round: number, i: number): Promise<(by: User) => Promise<Answer>> => {
      const date = day(-((round + i) % 4));
      const both = (values: object) => [{ item: 'DESK', quantity: 2, ...values }, { item: 'SCREW', quantity: 30, ...values }];
      const post = (movement: { id: string }) => (by: User) => room.post(movement.id, by);
      switch (i % 6) {
        case 0: return post(await room.draft({ type: 'receipt', to: 'MAIN', date, lines: both({ unit_cost: 9 + i }) }, 'manager'));
        case 1: return post(await room.draft({ type: 'issue', from: 'MAIN', date, lines: both({}) }, 'manager'));
        case 2: {
          const draft = await room.draftGoods('purchase', { with: 'MILL', date, lines: [{ for: order.lines[0], quantity: 3 }] });
          return (by) => room.postGoods('purchase', draft, by);
        }
        case 3: {
          const gone = await room.issue('MAIN', both({}), { date: day(-3) });
          return (by) => room.press('erp_stock_movement', 'erp_reverse_movement', gone.id, by, { movement_date: date });
        }
        case 4: {
          const draft = await room.draftReturn('purchase', await room.received({ with: 'MILL', date: day(-3), lines: [{ for: order.lines[0], quantity: 3 }] }), { date });
          return (by) => room.postGoods('purchase', draft, by);
        }
        default: {
          const { lines: [movement_line] } = await room.receive('MAIN', both(i % 4 === 1 ? {} : { unit_cost: 5 }), { date: day(-3) });
          if (i % 4 === 1) {
            const entry = await room.entered({ kind: 'set_cost', entry_date: date }, [{ movement_line, unit_cost: 11 }]);
            return (by) => room.postEntry(entry, by);
          }
          const entry = await room.entered({ kind: 'added_cost', amount: 40, entry_date: date }, [{ movement_line }]);
          return () => room.postEntry(entry, accounts[round % 2]);
        }
      }
    };
    for (let round = 0; round < 4; round++) {
      const all: ((by: User) => Promise<Answer>)[] = [];
      for (let i = 0; i < 12; i++) all.push(await prepared(round, i));
      const answers = await allAtOnce(keepers, (by, i) => all[i](by));
      expect(outcomes(answers), JSON.stringify(answers.filter(({ ok }) => !ok))).toEqual({ ok: 12 });
    }
    const at = await room.app.database.query<{ together: string }>(`select count(*) as together from sys_job_run a join sys_job_run b on a.id < b.id and a.started_at < b.completed_at and b.started_at < a.completed_at
      where a.job_name = 'erp_work_out_costs' and b.job_name = a.job_name`);
    expect(Number(at[0].together), 'runs that were at work at the same moment').toBeGreaterThan(0);
    await room.valuesAddUp();
    await asWorkedOutAfresh('DESK', 'SCREW');

    // A server is about to write the rows of an item, and is kept from it. The other one leaves the work to it, until it is no more.
    const ten = ['DESK', 'SCREW', ...Array.from({ length: 8 }, (_, i) => `PART${i}`)];
    for (const code of ten.slice(2)) room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', kind: 'stock' })).id);
    await room.receive('MAIN', ten.slice(2).map((item) => ({ item, quantity: 100, unit_cost: 3 })), { date: day(-4) });
    await valued(...ten);
    await room.issue('MAIN', ten.map((item) => ({ item, quantity: 1 })), { date: day(-4) });
    const waiting = async () => Number((await room.app.database.query<{ n: string }>(`select count(*) as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock' and query ilike 'insert into "erp_value_ledger"%'`))[0].n);
    const ended = async () => Number((await room.app.database.query<{ n: string }>(`select count(*) as n from sys_job_run where job_name = 'erp_work_out_costs' and completed_at is not null`))[0].n);
    const kept = room.app.database.query(`begin; lock table erp_value_ledger in exclusive mode; select pg_sleep(20); commit`);
    await vi.waitFor(async () => expect(await waiting()).toBe(1), { timeout: 10_000, interval: 100 });
    const [before, runs] = [await averages(), await ended()];
    await vi.waitFor(async () => expect(await ended()).toBeGreaterThan(runs + 1), { timeout: 9_000, interval: 100 });
    expect(await waiting()).toBe(1);
    // Whichever of the two it is, its transaction ends with its connection, and nothing of it is there.
    await room.app.database.query(`select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock' and query ilike 'insert into "erp_value_ledger"%'`);
    await room.app.kill(another);
    expect(await averages()).toEqual(before);
    await kept;
    await room.app.database.query(`update erp_job_turn set held_until = now() - interval '1 second' where holder is not null`); // as if three minutes had passed
    await asWorkedOutAfresh(...ten);
    await room.valuesAddUp();
  });

  // ⛔ Last: it leaves desks in stock that nothing gives a cost, and then no margin of a desk is worked out.
  describe('EX-03-286: a set cost beside what empties its line or fills it again', () => {
    /** What the goods of a document are worth by rows of the kind *price*, by day, without the days on which nothing changes. */
    const priceByDay = async (document: string) =>
      (await room.app.database.query<{ day: string; amount: string; quantity: string }>(`select v.value_date::text as day, sum(v.amount) as amount, sum(v.quantity) as quantity from erp_value_ledger v join erp_stock_ledger l on l.id = v.stock_ledger
        where v.kind = 'price' and l.source_record = '${document}' group by 1 having sum(v.amount) <> 0 or sum(v.quantity) <> 0 order by 1`)).map((row) => [row.day.slice(0, 10), Number(row.amount), Number(row.quantity)]);
    const after = async <A>(ms: number, act: () => Promise<A>) => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      return act();
    };
    /** By how many milliseconds the other document is ahead of the entry, and whether no value row can be written for a while: then the first of the two has read everything and waits when the other begins. */
    const TURNS = [[-500, true], [500, true], [0, false], [30, false], [70, false]] as const;
    const atOnce = async ([ahead, held]: (typeof TURNS)[number], entry: { id: string }, other: () => Promise<Answer>) => {
      const hold = held ? room.app.database.query(`begin; lock table erp_value_ledger in share mode; select pg_sleep(1.5); commit`) : null;
      if (hold) await after(200, async () => {});
      const [posted, moved] = await Promise.all([after(Math.max(0, ahead), () => room.postEntry(entry, 'accountsManager')), after(Math.max(0, -ahead), other)]);
      await hold;
      expect(moved, JSON.stringify(moved)).toMatchObject({ ok: true });
      return posted;
    };
    const ordered = async () => {
      const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: null }] });
      return room.received({ with: 'MILL', date: day(-6), lines: [{ for: order.lines[0], quantity: 10 }] });
    };
    const entered = (on: number, line: object) => room.entered({ kind: 'set_cost', entry_date: day(on) }, [{ ...line, unit_cost: 50 }]);
    const refused = { ok: false, code: 'COST_ENTRY_NOT_POSTED', message: expect.stringContaining(`were sent back or reversed on ${day(-3)}`) };
    /** Dated before the goods went it is posted, whoever was first. Dated on that day it is posted only when it was first, and then gives no cost either. */
    const emptied = async (document: string, on: number, posted: Answer) => {
      if (on === -5) expect(posted, JSON.stringify(posted)).toMatchObject({ ok: true });
      else if (!posted.ok) expect(posted).toMatchObject(refused);
      expect(await priceByDay(document)).toEqual(on === -5 ? [[day(-5), 500, 10], [day(-3), -500, -10]] : []);
    };

    it('the return of all goods of a receipt for an order', async () => {
      for (const on of [-5, -3])
        for (const turn of TURNS) {
          const receipt = await ordered();
          const back = await room.draftReturn('purchase', receipt, { ...room.some(receipt, 10), date: day(-3) });
          await emptied(receipt.id, on, await atOnce(turn, await entered(on, { receipt_line: receipt.lines[0] }), () => room.postGoods('purchase', back)));
        }
      await room.valuesAddUp();
    });

    it('the reversal of a receipt without an order', async () => {
      for (const on of [-5, -3])
        for (const turn of TURNS) {
          const { id, lines: [movement_line] } = await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }], { date: day(-6) });
          await emptied(id, on, await atOnce(turn, await entered(on, { movement_line }), () => room.press('erp_stock_movement', 'erp_reverse_movement', id, 'manager', { movement_date: day(-3) })));
        }
      await room.valuesAddUp();
    });

    it('the reversal of the return that had emptied the line', async () => {
      for (const on of [-5, -1])
        for (const turn of TURNS) {
          const receipt = await ordered();
          const back = await room.cameBack('purchase', receipt, { ...room.some(receipt, 10), date: day(-3) });
          const posted = await atOnce(turn, await entered(on, { receipt_line: receipt.lines[0] }), () => room.reverseGoods('purchase', back, { receipt_date: day(-2) }));
          // Dated after the goods went it is posted only when they were here again by then.
          if (on === -5) expect(posted, JSON.stringify(posted)).toMatchObject({ ok: true });
          else if (!posted.ok) expect(posted).toMatchObject(refused);
          expect(await priceByDay(receipt.id)).toEqual(on === -5 ? [[day(-5), 500, 10], [day(-3), -500, -10], [day(-2), 500, 10]] : posted.ok ? [[day(-1), 500, 10]] : []);
        }
      await room.valuesAddUp();
    });
  });
});
