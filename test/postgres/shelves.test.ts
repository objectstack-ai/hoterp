import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer, User } from '../kit/app';
import { day, UNITS } from '../fixtures/stock-company';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { workshop } from '../making/workshop';
import { askOverMcp } from '../reverse/reversing';
import { runShelfroom } from '../shelves/shelfroom';

const jitter = (most: number) => new Promise((done) => setTimeout(done, Math.random() * most));
const said = (answers: Answer[]) => answers.map(({ code, message }) => `${code} ${message}`).join();

/** How often each race is run. Twenty times each for the review of a change of the lock: `ROUNDS=20`. */
const ROUNDS = Number(process.env.ROUNDS ?? 4);

/** *Order of writes* of part 7E of docs/stages/07/design.md. Whatever happens at the same moment, the balances agree with the ledger, and goods lie on lowest shelves that are there. */
describe('shelves, with several people at once', () => {
  let room: Awaited<ReturnType<typeof runShelfroom>>;
  let people: User[];
  let ten: User[];
  let next = 0;
  beforeAll(async () => {
    room = await runShelfroom();
    people = await room.app.users(40, 'erp_stock_clerk');
    ten = people.slice(0, 10);
  });
  afterAll(() => room?.close());

  /** A new item for every round, so that a round starts with nothing. It is inspected when it is received, if `inspected`. */
  const newItem = async (inspected = false) => {
    const code = `I${++next}`;
    const { id } = await room.create('masterData', 'erp_item', { code, name: code, base_unit: UNITS.piece, decimals: 0 });
    room.know(code, id);
    if (inspected) room.well(await room.call('qualityManager', 'PATCH', `/data/erp_item/${id}`, { inspect_when_received: room.idOf('LOOK') }));
    return code;
  };
  const shelf = async (values: object = {}) => (await room.create('manager', 'erp_shelf', { warehouse: room.idOf('MAIN'), code: `S${++next}`, ...values })).id as string;
  /** 100 of a new item on one shelf, with another shelf beside it. */
  const goods = async () => {
    const item = await newItem();
    const [a, b] = [await shelf(), await shelf()];
    await room.receive('MAIN', [{ item, quantity: 100, shelf: a }]);
    const [balance] = await room.rows('erp_stock_balance', { item: room.idOf(item), shelf: a });
    return { item, a, b, balance: balance.id as string };
  };
  const agrees = async () => {
    const wrong = await room.app.database.query(`
      select 'ledger' as what, coalesce(b.item, l.item) as item from (select * from erp_stock_balance) b
        full join (select item, warehouse, batch, shelf, sum(quantity) as moved from erp_stock_ledger group by 1, 2, 3, 4) l
          on b.item = l.item and b.warehouse = l.warehouse and b.batch is not distinct from l.batch and b.shelf is not distinct from l.shelf
        where coalesce(on_hand, 0) <> coalesce(moved, 0)
      union all select 'waits or held', b.item from erp_stock_balance b
        where waiting <> coalesce((select sum(quantity) from erp_inspection i where i.item = b.item and i.warehouse = b.warehouse and i.batch is not distinct from b.batch and i.shelf is not distinct from b.shelf and i.status in ('open', 'in_progress') and i.operation is null), 0)
        or held <> coalesce((select sum(left_quantity) from erp_hold h where h.item = b.item and h.warehouse = b.warehouse and h.batch is not distinct from b.batch and h.shelf is not distinct from b.shelf and h.operation is null), 0)
      union all select 'not a lowest shelf', b.item from erp_stock_balance b where b.on_hand > 0 and exists (select 1 from erp_shelf s where s.stands_in = b.shelf)
      union all select 'not used', b.item from erp_stock_balance b join erp_shelf s on s.id = b.shelf where b.on_hand > 0 and not coalesce(s.used, false)
      union all select 'two rows', min(item) from erp_stock_balance group by item, warehouse, batch, shelf having count(*) > 1
      union all select 'a gone shelf', b.item from erp_stock_balance b where b.on_hand > 0 and b.shelf is not null and not exists (select 1 from erp_shelf s where s.id = b.shelf)`);
    expect(wrong).toEqual([]);
  };
  const rounds = async (count: number, play: (round: number) => Promise<string>) => {
    const seen: Record<string, number> = {};
    for (let round = 0; round < count; round++) {
      const what = await play(round);
      seen[what] = (seen[what] ?? 0) + 1;
    }
    await agrees();
  };
  const put = async (item: string, onto: string, by: User, from?: string) => {
    const draft = await room.draft({ type: 'transfer', from: 'MAIN', to: 'MAIN', lines: [{ item, quantity: 1, to_shelf: onto, ...(from ? { shelf: from } : {}) }] }, by);
    return () => room.post(draft.id, by);
  };
  const move = (object: 'erp_hold' | 'erp_inspection', id: string, to: string, by: User | 'manager' = 'manager') =>
    room.press(object, object === 'erp_hold' ? 'erp_move_held_goods' : 'erp_move_inspected_goods', id, by, { shelf: to });
  const hold = async (balance: string, quantity = 20) => {
    const answer = await room.press('erp_stock_balance', 'erp_hold_goods', balance, 'qualityManager', { quantity, reason: 'other', what_is_wrong: 'Wet' });
    expect(answer.ok, said([answer])).toBe(true);
    return answer.data.id as string;
  };
  const both = (one: () => Promise<Answer>, two: () => Promise<Answer>, later = 40) => Promise.all([jitter(40).then(one), jitter(later).then(two)]);
  const words = (names: string[], answers: Answer[]) => answers.map((answer, i) => `${names[i]} ${answer.ok ? 'ok' : answer.code}`).join(', ');

  it('Move of an inspection beside its Finish', () => rounds(ROUNDS, async () => {
    const { item, b, balance } = await goods();
    const asked = await room.press('erp_stock_balance', 'erp_inspect_goods', balance, 'inspector', { quantity: 30, plan: room.idOf('LOOK') });
    expect(asked.ok, said([asked])).toBe(true);
    const [moved, finished] = await both(() => move('erp_inspection', asked.data.id, b), () => room.finish(asked.data.id, { rejected: 2, reason: 'material' }), 200);
    expect(finished.ok, said([finished])).toBe(true);
    expect(moved.ok ? null : moved.code, said([moved])).toBeOneOf([null, 'INSPECTION_CLOSED']);
    const [held] = await room.rows('erp_hold', { item: room.idOf(item) });
    expect(held.shelf === b).toBe(moved.ok);
    return words(['Move', 'Finish'], [moved, finished]);
  }), 300_000);

  it('Move of an inspection beside the reversal of its receipt', () => rounds(ROUNDS, async () => {
    const item = await newItem(true);
    const { id } = await room.receipt(item, 100);
    const [inspection] = await room.rows('erp_inspection', { item: room.idOf(item) });
    const b = await shelf();
    const [moved, reversed] = await both(() => room.press('erp_stock_movement', 'erp_reverse_movement', id, 'manager'), () => move('erp_inspection', inspection.id, b), 200).then(([one, two]) => [two, one]);
    const [state] = await room.rows('erp_inspection', { id: inspection.id });
    expect(state.status).toBe(reversed.ok ? 'cancelled' : 'open');
    if (!reversed.ok) {
      expect(reversed.code, said([reversed])).toBe('GOODS_WERE_MOVED');
      expect((await move('erp_inspection', inspection.id, '')).ok).toBe(true);
      expect((await room.press('erp_stock_movement', 'erp_reverse_movement', id, 'manager')).ok).toBe(true);
    }
    return words(['Move', 'Reverse'], [moved, reversed]) + (reversed.ok || reversed.status < 500 ? '' : ' 500');
  }), 300_000);

  it.each([['erp_held_goods_use_as_is'], ['erp_held_goods_scrap'], ['erp_held_goods_inspect_again']])('Move of a hold beside the decision %s', (decision) => rounds(ROUNDS, async (round) => {
    const { b, balance } = await goods();
    const id = await hold(balance);
    // Every second time about a part, so that both can win.
    const [moved, decided] = await both(() => move('erp_hold', id, b), () => room.press('erp_hold', decision, id, 'qualityManager', { note: 'Seen', ...(round % 2 ? { quantity: 5 } : {}), ...(decision.endsWith('again') ? { plan: room.idOf('LOOK') } : {}) }));
    expect(decided.ok, said([decided])).toBe(true);
    expect(moved.ok ? null : moved.code, said([moved])).toBeOneOf([null, 'HOLD_CLOSED']);
    return words(['Move', 'decision'], [moved, decided]);
  }), 300_000);

  it('Move of a hold beside Post of the return that takes its goods', () => rounds(ROUNDS, async (round) => {
    const { b, balance } = await goods();
    const id = await hold(balance);
    const made = await room.press('erp_hold', 'erp_held_goods_return_to_supplier', id, 'qualityManager', { supplier: room.idOf('MILL'), ...(round % 2 ? { quantity: 5 } : {}) });
    expect(made.ok, said([made])).toBe(true);
    const [moved, posted] = await both(() => move('erp_hold', id, b), () => room.post(made.data.id, 'manager'));
    expect(posted.ok, said([posted])).toBe(true);
    expect(moved.ok ? null : moved.code, said([moved])).toBeOneOf([null, 'HOLD_CLOSED']);
    return words(['Move', 'Post'], [moved, posted]);
  }), 300_000);

  it('two Moves of one hold to two shelves', () => rounds(ROUNDS, async () => {
    const { b, balance } = await goods();
    const id = await hold(balance);
    const c = await shelf();
    const answers = await both(() => move('erp_hold', id, b), () => move('erp_hold', id, c));
    return words(['Move', 'Move'], answers);
  }), 300_000);

  it('10 people put the first goods of one item on one shelf', () => rounds(ROUNDS, async () => {
    const { item, a, b } = await goods();
    const presses = await Promise.all(ten.map((by) => put(item, b, by, a)));
    const answers = await allAtOnce(ten, (_, i) => presses[i]());
    expect(outcomes(answers), said(answers)).toEqual({ ok: 10 });
    return JSON.stringify(outcomes(answers));
  }), 300_000);

  it('5 move goods from A to B while 5 move them from B to A', () => rounds(ROUNDS, async () => {
    const { item, a, b } = await goods();
    await room.receive('MAIN', [{ item, quantity: 50, shelf: b }]);
    const presses = await Promise.all(ten.map((by, i) => (i % 2 ? put(item, b, by, a) : put(item, a, by, b))));
    const answers = await allAtOnce(ten, (_, i) => presses[i]());
    expect(outcomes(answers), said(answers)).toEqual({ ok: 10 });
    return JSON.stringify(outcomes(answers));
  }), 300_000);

  it('the first goods come on a shelf while somebody puts a shelf under it', () => rounds(ROUNDS, async () => {
    const { item, a, b } = await goods();
    const press = await put(item, b, people[0], a);
    const code = `S${++next}`;
    const [posted, under] = await both(press, () => room.call('manager', 'POST', '/data/erp_shelf', { warehouse: room.idOf('MAIN'), code, stands_in: b }), 200);
    expect([posted.ok, under.ok].filter(Boolean), said([posted, under])).toHaveLength(1);
    return words(['Post', 'the shelf'], [posted, under]);
  }), 300_000);

  it('the first goods come on a shelf while somebody deletes it', () => rounds(ROUNDS, async () => {
    const { item, a, b } = await goods();
    const press = await put(item, b, people[0], a);
    const [posted, gone] = await both(press, () => room.app.owner.call('DELETE', `/data/erp_shelf/${b}`), 200);
    expect([posted.ok, gone.ok].filter(Boolean), said([posted, gone])).toHaveLength(1);
    return words(['Post', 'Delete'], [posted, gone]) + (gone.ok || gone.status === 409 ? '' : ` (${gone.status} ${gone.message})`);
  }), 300_000);

  it('A is put under B while B is put under A, each with two below', () => rounds(ROUNDS, async () => {
    const [a, b] = [await shelf(), await shelf()];
    for (const above of [a, a, b, b]) await shelf({ stands_in: above });
    const under = (one: string, other: string) => () => room.call('manager', 'PATCH', `/data/erp_shelf/${one}`, { stands_in: other });
    const answers = await both(under(a, b), under(b, a));
    const rows = await room.rows('erp_shelf');
    const byId = new Map(rows.map((row) => [row.id, row]));
    for (const row of rows) {
      const above: Record<string, any> | undefined = row.stands_in ? byId.get(row.stands_in) : undefined;
      const seen = new Set([row.id]);
      for (let up = above; up; up = byId.get(up.stands_in)) { expect(seen.has(up.id), 'a circle').toBe(false); seen.add(up.id); }
    }
    await room.shelvesAreRight();
    return words(['A', 'B'], answers);
  }), 300_000);

  it('EX-07-166 forty at once', async () => {
    const item = await newItem();
    const shelves = await Promise.all(Array.from({ length: 30 }, () => shelf()));
    await room.receive('MAIN', shelves.map((on) => ({ item, quantity: 1, shelf: on })));
    const drafts = await Promise.all(people.map((by, i) => room.draft({ type: 'issue', from: 'MAIN', lines: [{ item, quantity: 1, shelf: shelves[i % 30] }] }, by)));
    const answers = await allAtOnce(people, (by, i) => room.post(drafts[i].id, by));
    expect(outcomes(answers), said(answers)).toEqual({ ok: 30, NOT_ENOUGH_STOCK: 10 });
    const left = await room.rows('erp_stock_balance', { item: room.idOf(item) });
    expect(left.map(({ on_hand }) => Number(on_hand)).filter(Boolean)).toEqual([]);
    expect(left.filter(({ shelf: on }) => on)).toHaveLength(30);
    await agrees();
  }, 120_000);

  it('EX-07-171 a report beside an issue', () => rounds(ROUNDS, async () => {
    const [board, made, a, b] = [await newItem(), await newItem(), await shelf({ walk_number: 1 }), await shelf({ walk_number: 2 })];
    await room.receive('MAIN', [{ item: board, quantity: 3, shelf: a }, { item: board, quantity: 5, shelf: b }]);
    const { press, ...shop } = workshop(room);
    const bill = await shop.draftBill({ item: made, makes: 1, lines: [{ item: board, quantity: 1, how_taken: 'when_reported' }] });
    room.well(await press('erp_bill_of_materials', 'erp_activate_bill', bill.id, 'production'));
    const order = await shop.draftWorkOrder({ product: made, quantity: 6 });
    room.well(await press('erp_work_order', 'erp_release_work_order', order.id, 'production'));
    const [operation] = await room.rows('erp_work_order_operation', { work_order: order.id });
    const issue = await room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: board, quantity: 2, shelf: b }] });
    const answers = await both(() => room.press('erp_work_order_operation', 'erp_report_operation', operation.id, 'shopFloor', { good_quantity: 6 }), () => room.post(issue.id));
    expect(outcomes(answers), said(answers)).toEqual({ ok: 2 });
    expect((await room.rows('erp_stock_balance', { item: room.idOf(board) })).map(({ on_hand }) => Number(on_hand)).filter(Boolean)).toEqual([]);
    return words(['report', 'issue'], answers);
  }), 120_000);

  // The loose row of an item is its lock (*Order of writes*), so that whoever takes from one shelf waits for whoever takes from another: what is reserved and what lay there on a day is asked of all of them.
  describe('two shelves of one item', () => {
    const sale = async (item: string, quantity: number) => {
      const { id } = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item, quantity }] });
      return () => room.press('erp_sales_order', 'erp_confirm_sales_order', id, 'sales');
    };
    const issue = (item: string, quantity: number, from: string, by: User, date?: string) => room.draft({ type: 'issue', from: 'MAIN', ...(date ? { date } : {}), lines: [{ item, quantity, shelf: from }] }, by);
    /** What is on hand on all shelves, less what is reserved. */
    const beyondReserved = async (item: string) => {
      const [{ left }] = await room.app.database.query<{ left: string }>(`
        select (select coalesce(sum(on_hand), 0) from erp_stock_balance where item = '${room.idOf(item)}') - (select coalesce(sum(reserved_quantity), 0) from erp_sales_order_line where item = '${room.idOf(item)}') as left`);
      return Number(left);
    };

    it('two people issue from two shelves what is reserved on one of them', () => rounds(ROUNDS, async () => {
      const { item, a, b } = await goods();
      await room.receive('MAIN', [{ item, quantity: 100, shelf: b }]);
      room.well(await (await sale(item, 100))());
      const drafts = await Promise.all([a, b].map((from, i) => issue(item, 100, from, people[i])));
      const answers = await allAtOnce(people.slice(0, 2), (by, i) => room.post(drafts[i].id, by));
      expect(answers.filter(({ ok }) => ok), said(answers)).toHaveLength(1);
      expect(await beyondReserved(item)).toBe(0);
      return words(['A', 'B'], answers);
    }), 300_000);

    it('an order is confirmed beside the issue of all there is, from a shelf', () => rounds(ROUNDS, async () => {
      const { item, a } = await goods();
      const confirm = await sale(item, 100);
      const { id } = await issue(item, 100, a, people[0]);
      const answers = await both(confirm, () => room.post(id, people[0]), 60);
      expect(answers[0].ok, said(answers)).toBe(true); // it reserves what is there, which can be nothing
      expect(await beyondReserved(item), said(answers)).toBe(0);
      return words(['Confirm', 'issue'], answers);
    }), 300_000);

    // On that day only the 10 of A were there, on whichever shelf the paper says.
    it('two late papers take from two shelves what was there on their day once', () => rounds(ROUNDS, async () => {
      const item = await newItem();
      const [a, b] = [await shelf(), await shelf()];
      await room.receive('MAIN', [{ item, quantity: 10, shelf: a }], { date: day(-5) });
      await room.receive('MAIN', [{ item, quantity: 10, shelf: b }], { date: day(-1) });
      const drafts = await Promise.all([a, b].map((from, i) => issue(item, 6, from, people[i], day(-3))));
      const answers = await allAtOnce(people.slice(0, 2), (by, i) => room.post(drafts[i].id, by));
      expect(answers.filter(({ ok }) => ok), said(answers)).toHaveLength(1);
      return words(['A', 'B'], answers);
    }), 300_000);
  });

  // *Screens*: "An AI agent uses *Fill In*, *Move* and transfers as a person does".
  it('an AI assistant fills in a draft, and does not move held goods without the yes of the person', async () => {
    const { item, a, b, balance } = await goods();
    const { id } = await room.draft({ type: 'issue', from: 'MAIN', lines: [{ item, quantity: 5 }] });
    const ask = (name: string, args: object) => askOverMcp(room.app.origin, room.users.clerk, name, args);
    const found = await ask('list_actions', {});
    for (const name of ['erp_fill_in_movement', 'erp_fill_in_delivery', 'erp_fill_in_return_to_supplier', 'erp_fill_in_issue', 'erp_move_inspected_goods', 'erp_move_held_goods']) expect(found).toContain(`${name}\\"`);
    expect(await ask('run_action', { objectName: 'erp_stock_movement', actionName: 'erp_fill_in_movement', recordId: id })).not.toMatch(/"isError":true/);
    expect((await room.rows('erp_stock_movement_line', { stock_movement: id })).map(({ quantity, shelf: from }) => [Number(quantity), from])).toEqual([[5, a]]);
    const held = await hold(balance);
    expect(await ask('run_action', { objectName: 'erp_hold', actionName: 'erp_move_held_goods', recordId: held, params: { shelf: b } })).toContain('ACTION_CONFIRMATION_REQUIRED');
    expect((await room.rows('erp_hold', { id: held }))[0].shelf).toBe(a);
  });
});
