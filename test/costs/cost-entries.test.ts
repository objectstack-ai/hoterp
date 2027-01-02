import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { tooPrecise } from '../../src/logic/costs/entries';
import { goneOn } from '../../src/logic/costs/receipt-costs';
import { openCosting, type Costingroom } from './costing-room';

/** Rules 75 and 76 of docs/stages/03/design.md: Post and Reverse of a cost entry, and what comes of it for the average. */
describe('A cost entry', () => {
  let room: Costingroom;
  const T = day(0);
  beforeAll(async () => {
    room = await openCosting();
    await room.currency('USD');
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.start();
    await room.remove('erp_accounts_closing');
  });
  afterEach(async () => {
    await room.addsUp();
    await room.valuesAddUp();
  });
  const run = async () => expect(await room.run()).toBeUndefined();
  const desk = async () => {
    await run();
    const cost = (await room.itemCosts()).get('DESK')!;
    return [Number(cost.quantity), Number(cost.value), cost.cost_missing];
  };
  const bought = (quantity: number, price: number | null) => room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity, price }] });
  const received = (order: { lines: string[] }, date: string, quantity: number) => room.received({ with: 'MILL', date, lines: [{ for: order.lines[0], quantity }] });
  const plain = (date: string, quantity: number, unit_cost: number | null, item = 'DESK') => room.receive('MAIN', [{ item, quantity, ...(unit_cost !== null && { unit_cost }) }], { date });
  /** The lines of a movement, as a line of an entry names one. */
  const of = async (movement: { id: string }, n = 0) => ({ movement_line: (await room.rows('erp_stock_movement_line', { stock_movement: movement.id })).sort((a, b) => a.line_number - b.line_number)[n].id as string });

  /** What Post answers to a set cost for goods that were gone on its date. */
  const goneForGood = (number: string, on: number) => ({
    ok: false, code: 'COST_ENTRY_NOT_POSTED', message: `Line 1: the last DESK of ${number} were sent back or reversed on ${day(on)}, and there is no earlier date on which a cost can count. Delete the line.`,
  });
  const goneBy = (number: string, on: number, line = 1) => ({
    ok: false, code: 'COST_ENTRY_NOT_POSTED', message: `Line ${line}: the last DESK of ${number} were sent back or reversed on ${day(on)}, and a cost counts only before that day. Use an earlier date, or delete the line.`,
  });

  /** Writes another item on a posted receipt line, as the job of #768 did. Past the app, whose hook takes the item from the order line. */
  const damaged = async (id: string, item: string) => {
    await room.stack.kernel.getService<any>('objectql').getDriver('erp_purchase_receipt_line').update('erp_purchase_receipt_line', id, { item: room.idOf(item) });
    expect((await room.rows('erp_purchase_receipt_line', { id }))[0].item).toBe(room.idOf(item));
  };

  it('EX-03-63, EX-03-64, EX-03-125: adds freight by value, also for what was sold meanwhile, and its shares stay', async () => {
    const goods = [await plain(day(-9), 10, 90), await plain(day(-9), 30, 10, 'SCREW'), await plain(day(-9), 60, 5, 'SCREW')];
    const lines = await Promise.all(goods.map((movement) => of(movement)));
    const issue = await room.issue('MAIN', [{ item: 'DESK', quantity: 4 }], { date: day(-8) });
    const by_value = await room.entered({ kind: 'added_cost', amount: 100, entry_date: day(-5) }, lines);
    expect(await room.postEntry(by_value)).toMatchObject({ ok: true, data: { entry_number: by_value.number } });
    expect(await room.shares(by_value)).toEqual([60, 20, 20]);
    const by_quantity = await room.entered({ kind: 'added_cost', amount: 100, spread: 'by_quantity' }, lines);
    expect(await room.postEntry(by_quantity)).toMatchObject({ ok: true });
    expect(await room.shares(by_quantity)).toEqual([10, 30, 60]);
    await run();
    expect([await room.worth(issue.id, day(-6)), await room.worth(issue.id, day(-5)), await room.worth(issue.id, T), await desk()]).toEqual([-360, -384, -388, [6, 582, false]]);
    const [row] = await room.rows('erp_value_ledger', { kind: 'added', amount: 60 });
    expect(row).toMatchObject({ quantity: 0, expected: false, source_object: 'erp_cost_entry', source_record: by_value.id, source_line_number: 1, source_document_number: by_value.number });
    // An entry that is reversed counts until then, and a second reversal is refused.
    expect(await room.reverseEntry(by_value, day(-6))).toMatchObject({ ok: false, code: 'REVERSED_TOO_EARLY' });
    const off = await room.reverseEntry(by_value, day(-2));
    expect(off).toMatchObject({ ok: true, data: { entry_number: expect.stringMatching(/^CE-/) } });
    expect(await room.reverseEntry(by_value)).toMatchObject({ ok: false, code: 'ALREADY_REVERSED' });
    expect(await room.reverseEntry({ id: off.data.id })).toMatchObject({ ok: false, code: 'IS_A_REVERSAL', message: expect.stringContaining('Make a new cost entry.') });
    await run();
    expect([await room.worth(issue.id, day(-3)), await room.worth(issue.id, day(-2)), await room.worth(issue.id, T)]).toEqual([-384, -360, -364]);
    expect((await room.rows('erp_cost_entry', { id: off.data.id }))[0]).toMatchObject({ status: 'reversal', reverses: by_value.id, amount: 100, kind: 'added_cost', posted_at: expect.anything() });
    expect(await room.shares({ id: off.data.id })).toEqual([60, 20, 20]);
  });

  it('EX-03-63: by value of nothing it goes by quantity, and thirds add up', async () => {
    const lines = [];
    for (const quantity of [1, 1, 1]) lines.push(await of(await plain(T, quantity, null)));
    const entry = await room.entered({ kind: 'added_cost', amount: 100 }, lines);
    expect(await room.postEntry(entry)).toMatchObject({ ok: true });
    expect(await room.shares(entry)).toEqual([33.33, 33.34, 33.33]);
    expect(await desk()).toEqual([3, 100, true]);
  });

  it('EX-03-87: freight is off again when its goods went back, and on when they are here again', async () => {
    await plain(day(-9), 10, 90);
    const receipt = await received(await bought(10, 100), day(-6), 10);
    const entry = await room.entered({ kind: 'added_cost', amount: 50, entry_date: day(-5) }, [{ receipt_line: receipt.lines[0] }]);
    expect(await room.postEntry(entry)).toMatchObject({ ok: true });
    expect(await desk()).toEqual([20, 1950, false]);
    const gone = async () => (await room.rows('erp_cost_entry_line', { goods_gone: true })).map(({ cost_entry }) => cost_entry);
    expect(await gone()).toEqual([]);
    const back = await room.cameBack('purchase', receipt, { ...room.some(receipt, 10), date: day(-3) });
    expect([await desk(), await gone()]).toEqual([[10, 900, false], [entry.id]]);
    // Nothing can be added to them now.
    const refused = { ok: false, message: `Line 1: all DESK of ${receipt.number} were sent back or reversed. Delete the line.` };
    const other = await room.entered({ kind: 'added_cost', amount: 5 }, [{ receipt_line: receipt.lines[0] }]);
    expect(await room.postEntry(other)).toMatchObject(refused);
    // Also not with a date on which they were here: it is shared by what the lines keep when it is posted.
    const earlier = await room.entered({ kind: 'added_cost', amount: 5, entry_date: day(-5) }, [{ receipt_line: receipt.lines[0] }]);
    expect(await room.postEntry(earlier)).toMatchObject(refused);
    await room.reversed('purchase', back, { receipt_date: day(-2) });
    expect([await desk(), await gone()]).toEqual([[20, 1950, false], []]);
    expect((await room.rows('erp_value_ledger', { kind: 'added' })).map((row) => [String(row.value_date).slice(0, 10), Number(row.amount)]).sort()).toEqual([[day(-5), 50], [day(-3), -50], [day(-2), 50]]);
    await room.cameBack('purchase', receipt, { ...room.some(receipt, 10), date: day(-1) });
    expect(await room.reverseEntry(entry, T)).toMatchObject({ ok: true });
    expect([await desk(), await gone()]).toEqual([[10, 900, false], []]);
  });

  describe('A set cost for goods that all went back (rule 75)', () => {
    const setCost = async (line: object, entry_date: string, unit_cost = 50) => room.postEntry(await room.entered({ kind: 'set_cost', entry_date }, [{ ...line, unit_cost }]), 'accountsManager');

    it('names the day of the last of several returns, and the line of a receipt that was reversed', async () => {
      await plain(day(-20), 20, 5);
      const parts = await received(await bought(10, null), day(-10), 10);
      await room.cameBack('purchase', parts, { ...room.some(parts, 4), date: day(-8) });
      await room.cameBack('purchase', parts, { ...room.some(parts, 6), date: day(-6) });
      const whole = await plain(day(-9), 10, 7);
      expect(await room.press('erp_stock_movement', 'erp_reverse_movement', whole.id, 'manager', { movement_date: day(-4) })).toMatchObject({ ok: true });
      const kept = await plain(day(-9), 1, 7);
      const lines = [{ receipt_line: parts.lines[0], unit_cost: 8 }, { ...(await of(kept)), unit_cost: 8 }, { ...(await of(whole)), unit_cost: 8 }];
      const [number] = (await room.rows('erp_stock_movement', { id: whole.id })).map(({ movement_number }) => movement_number);
      const refused = await room.postEntry(await room.entered({ kind: 'set_cost', entry_date: day(-5) }, lines), 'accountsManager');
      expect(refused).toMatchObject(goneBy(parts.number, -6));
      const all = await room.postEntry(await room.entered({ kind: 'set_cost', entry_date: day(-4) }, lines), 'accountsManager');
      expect(all.message!.split('\n').slice(0, -1)).toEqual([goneBy(parts.number, -6).message, goneBy(number, -4, 3).message]);
      expect(await room.postEntry(await room.entered({ kind: 'set_cost', entry_date: day(-7) }, lines), 'accountsManager')).toMatchObject({ ok: true, data: { until: `1 · DESK: ${day(-7)}\n3 · DESK: ${day(-5)}` } });
    });

    it('goes by the last time they went, when a return was reversed and they went again', () => {
      const goods = (reversed: string | null, ...returns: [day: string, reversed: string | null][]) => goneOn({
        ledger: 'l', line: 'g', item: 'DESK', day: '2026-01-02', quantity: 5n, reversed, returns: returns.map(([day, reversed]) => ({ day, quantity: 5n, reversed })), set: [], added: [],
      });
      expect(goods(null)).toBeNull();
      expect(goods(null, ['2026-01-03', '2026-01-05'])).toBeNull();
      expect(goods(null, ['2026-01-03', '2026-01-05'], ['2026-01-08', null])).toEqual({ day: '2026-01-08', were_here: true });
      // They went again on the day on which the return was reversed, so they have been gone at the end of every day since the first time.
      expect(goods(null, ['2026-01-03', '2026-01-05'], ['2026-01-05', null])).toEqual({ day: '2026-01-03', were_here: true });
      expect(goods('2026-01-04')).toEqual({ day: '2026-01-04', were_here: true });
      expect(goods('2026-01-02')).toEqual({ day: '2026-01-02', were_here: false });
    });

    it('counts between two times that they went, also with a date on which they were gone, and is reversed whatever is left', async () => {
      await plain(day(-20), 10, 5);
      const receipt = await received(await bought(10, null), day(-10), 10);
      const back = () => room.cameBack('purchase', receipt, { ...room.some(receipt, 10), date: day(-8) });
      await room.reversed('purchase', await back(), { receipt_date: day(-6) });
      await room.cameBack('purchase', receipt, { ...room.some(receipt, 10), date: day(-4) });
      const line = { receipt_line: receipt.lines[0] };
      const worth = async () => {
        await run();
        return Promise.all([-9, -8, -7, -6, -5, -4, 0].map((on) => room.worth(receipt.id, day(on))));
      };
      const without = [50, 50, 50, 50, 50, 50, 50];
      expect(await worth()).toEqual(without);
      expect(await setCost(line, day(-4))).toMatchObject(goneBy(receipt.number, -4));
      // Nothing was there on that day, but later there was.
      const entry = await room.entered({ kind: 'set_cost', entry_date: day(-7) }, [{ ...line, unit_cost: 50 }]);
      expect(await room.postEntry(entry, 'accountsManager')).toMatchObject({ ok: true, data: { outcome: 'until_they_went', until: `1 · DESK: ${day(-5)}` } });
      expect(await worth()).toEqual([50, 50, 50, 500, 500, 50, 50]);
      expect(await desk()).toEqual([10, 50, false]);
      expect(await room.reverseEntry(entry, day(-5))).toMatchObject({ ok: true });
      expect(await worth()).toEqual([50, 50, 50, 500, 50, 50, 50]);
    });

    it('is refused with any date when they went on the day they came', async () => {
      await plain(day(-20), 10, 5);
      const receipt = await received(await bought(10, null), day(-5), 10);
      await room.cameBack('purchase', receipt, { ...room.some(receipt, 10), date: day(-5) });
      for (const on of [-6, -5, 0]) expect(await setCost({ receipt_line: receipt.lines[0] }, day(on))).toMatchObject(goneForGood(receipt.number, -5));
    });

    it('offers no earlier date when the accounts are closed through the last day on which they were here', async () => {
      await plain(day(-20), 10, 5);
      const receipt = await received(await bought(10, null), day(-10), 10);
      await room.cameBack('purchase', receipt, { ...room.some(receipt, 10), date: day(-5) });
      const line = { receipt_line: receipt.lines[0] };
      await room.stack.seed('erp_accounts_closing', [{ closed_through: day(-7) }]);
      expect(await setCost(line, day(-5))).toMatchObject(goneBy(receipt.number, -5));
      await room.stack.seed('erp_accounts_closing', [{ closed_through: day(-6) }]);
      expect(await setCost(line, day(-5))).toMatchObject(goneForGood(receipt.number, -5));
    });

    describe('for an order line that had a price', () => {
      /** 10 DESK that came ten days ago and went five days ago. The order line has `before` as its price, and from the day `on` the price `after`. */
      const gone = async (before: number | null, on: number, after: number | null) => {
        await plain(day(-20), 10, 5);
        const order = await bought(10, before);
        await room.write('erp_purchase_order_cost', { id: (await room.rows('erp_purchase_order_cost', { purchase_order_line: order.lines[0] }))[0].id, valid_from: day(-12) });
        const receipt = await received(order, day(-10), 10);
        if (after !== before) {
          await room.confirmedAgain(order, order.lines[0], { price: after });
          const later = (await room.rows('erp_purchase_order_cost', { purchase_order_line: order.lines[0] })).find(({ amount }) => (amount == null) === (after == null))!;
          await room.write('erp_purchase_order_cost', { id: later.id, valid_from: day(on) });
        }
        await room.cameBack('purchase', receipt, { ...room.some(receipt, 10), date: day(-5) });
        return { order, receipt, line: { receipt_line: receipt.lines[0] } };
      };
      const ordered = (number: string) => ({ ok: false, message: `Line 1: DESK has a price on ${number}. Reopen the order, correct the price and confirm it.` });

      it('no date helps when it had one on every day on which the goods were here', async () => {
        const { receipt, line } = await gone(10, 0, 10);
        for (const on of [0, -5, -6, -10, -11]) expect(await setCost(line, day(on)), `dated ${on}`).toMatchObject(goneForGood(receipt.number, -5));
      });

      it('nor when it had none only after they went, or only before they came', async () => {
        const after = await gone(10, -5, null);
        for (const on of [0, -5, -6]) expect(await setCost(after.line, day(on)), `dated ${on}`).toMatchObject(goneForGood(after.receipt.number, -5));
        const before = await gone(null, -10, 10);
        for (const on of [0, -5, -6, -10]) expect(await setCost(before.line, day(on)), `dated ${on}`).toMatchObject(goneForGood(before.receipt.number, -5));
        // Rule 75 refuses no other one: without a price on its date it is posted, and counts on no day.
        const priceRows = async () => (await room.rows('erp_value_ledger', { kind: 'price' })).length;
        const rows = await priceRows();
        expect(await setCost(before.line, day(-11))).toMatchObject({ ok: true });
        expect(await priceRows()).toBe(rows);
      });

      it('an earlier date helps when it had none on a day on which they were here, unless the accounts are closed through that day', async () => {
        const { order, receipt, line } = await gone(null, -8, 10);
        for (const on of [0, -5]) expect(await setCost(line, day(on)), `dated ${on}`).toMatchObject(goneBy(receipt.number, -5));
        expect(await setCost(line, day(-6))).toMatchObject(ordered(order.number));
        await room.stack.seed('erp_accounts_closing', [{ closed_through: day(-10) }]);
        expect(await setCost(line, day(-5))).toMatchObject(goneBy(receipt.number, -5));
        await room.stack.seed('erp_accounts_closing', [{ closed_through: day(-9) }]);
        for (const on of [-5, -6]) expect(await setCost(line, day(on)), `dated ${on}`).toMatchObject(goneForGood(receipt.number, -5));
        await room.remove('erp_accounts_closing');
        expect(await setCost(line, day(-9))).toMatchObject({ ok: true, data: { until: `1 · DESK: ${day(-6)}` } });
      });
    });

    it('the answer of Post names every line, however many there are', async () => {
      /** Came nine days ago, and was reversed on the day `on`. */
      const gone = async (items: string[], on: number) => {
        const movement = await room.receive('MAIN', items.map((item) => ({ item, quantity: 1, unit_cost: 7 })), { date: day(-9) });
        expect(await room.press('erp_stock_movement', 'erp_reverse_movement', movement.id, 'manager', { movement_date: day(on) })).toMatchObject({ ok: true });
        return Promise.all(items.map(async (_, n) => ({ ...(await of(movement, n)), unit_cost: 8 })));
      };
      const desks = (count: number) => Array.from({ length: count }, () => 'DESK');
      const first = await gone([...desks(22), 'SCREW', 'DESK'], -4); // lines 1 to 24
      const second = await gone(desks(1), -3); // line 25
      const third = await gone(desks(2), -4); // lines 26 and 27
      const kept = { ...(await of(await plain(day(-9), 1, 7))), unit_cost: 8 }; // line 28
      const posted = await room.postEntry(await room.entered({ kind: 'set_cost', entry_date: day(-6) }, [...first, ...second, ...third, kept]), 'accountsManager');
      expect(posted).toMatchObject({ ok: true, data: { until: `1–22 · DESK, 23 · SCREW, 24 · DESK, 26–27 · DESK: ${day(-5)}\n25 · DESK: ${day(-4)}` } });
    });
  });

  it('EX-03-280: no cost is set for goods that all went back, until they are here again', async () => {
    await plain(day(-9), 10, 5);
    const receipt = await received(await bought(10, null), day(-5), 10);
    const back = await room.cameBack('purchase', receipt, { ...room.some(receipt, 10), date: day(-3) });
    const line = { receipt_line: receipt.lines[0], unit_cost: 50 };
    const entry = await room.entered({ kind: 'set_cost' }, [line]);
    expect(await room.postEntry(entry, 'accountsManager')).toMatchObject(goneBy(receipt.number, -3));
    expect(await desk()).toEqual([10, 50, false]);
    await room.reversed('purchase', back, { receipt_date: day(-2) });
    const posted = await room.postEntry(entry, 'accountsManager');
    expect(posted).toMatchObject({ ok: true });
    expect(posted.data).not.toHaveProperty('outcome'); // they are here again
    expect(await desk()).toEqual([20, 550, false]);
  });

  it('EX-03-285: a cost that was set before the goods went back gives none while they are gone, and holds again from the reversal', async () => {
    await plain(day(-9), 10, 5);
    const receipt = await received(await bought(10, null), day(-8), 10);
    const entry = await room.entered({ kind: 'set_cost', entry_date: day(-8) }, [{ receipt_line: receipt.lines[0], unit_cost: 50 }]);
    expect(await room.postEntry(entry, 'accountsManager')).toMatchObject({ ok: true });
    await room.issue('MAIN', [{ item: 'DESK', quantity: 4 }], { date: day(-6) });
    expect(await desk()).toEqual([16, 440, false]);
    const back = await room.cameBack('purchase', receipt, { ...room.some(receipt, 10), date: day(-4) });
    expect(await desk()).toEqual([6, 30, false]);
    await room.reversed('purchase', back, { receipt_date: day(-1) });
    expect(await desk()).toEqual([16, 440, false]);
    // By the end of each day, from the value rows.
    const rows = await room.rows('erp_value_ledger', { item: room.idOf('DESK') });
    const worthAt = (date: string) => Math.round(rows.filter(({ value_date }) => String(value_date).slice(0, 10) <= date).reduce((all, { amount }) => all + Number(amount), 0) * 100) / 100;
    expect([-9, -8, -5, -4, -2, -1, 0].map((n) => worthAt(day(n)))).toEqual([50, 550, 440, 30, 30, 440, 440]);
  });

  it('EX-03-286: a cost can still be set for the days before the goods went back, and for no later one', async () => {
    const first = await plain(day(-20), 10, 5);
    const receipt = await received(await bought(10, null), day(-10), 10);
    const issue = await room.issue('MAIN', [{ item: 'DESK', quantity: 8 }], { date: day(-7) });
    const back = await room.cameBack('purchase', receipt, { ...room.some(receipt, 10), date: day(-5) });
    const at = async (...days: number[]) => {
      const all = [];
      for (const n of days) all.push(await Promise.all([first, receipt, issue, back].map(({ id }) => room.worth(id, day(n)))));
      return all;
    };
    const notBilled = async (...days: number[]) => {
      const all = [];
      for (const n of days) all.push((await room.call('accounts', 'POST', '/actions/erp_value_ledger/erp_received_not_billed_on', { params: { day: day(n) } })).data.total);
      return all;
    };
    await run();
    expect(await notBilled(-6, -5)).toEqual(['50.00 USD', '0.00 USD']);
    expect(await at(-10, -8, -7, -6, -5, 0)).toEqual([[50, 50, 0, 0], [50, 50, 0, 0], [50, 50, -40, 0], [50, 50, -40, 0], [50, 50, -40, -50], [50, 50, -40, -50]]);
    expect([await desk(), await room.rows('erp_goods_without_cost')]).toEqual([[2, 10, false], []]);

    const set = async (n: number) => room.postEntry(await room.entered({ kind: 'set_cost', entry_date: day(n) }, [{ receipt_line: receipt.lines[0], unit_cost: 50 }]), 'accountsManager');
    for (const n of [-5, 0]) expect(await set(n), `dated ${n}`).toMatchObject(goneBy(receipt.number, -5));
    expect(await set(-8)).toMatchObject({ ok: true, data: { outcome: 'until_they_went', until: `1 · DESK: ${day(-6)}` } });
    await run();
    expect(await at(-9, -8, -6, -5, 0)).toEqual([[50, 50, 0, 0], [50, 500, 0, 0], [50, 500, -220, 0], [50, 50, -40, -50], [50, 50, -40, -50]]);
    expect(await desk()).toEqual([2, 10, false]);
    expect(await notBilled(-6, -5)).toEqual(['500.00 USD', '0.00 USD']);

    const again = await room.reversed('purchase', back, { receipt_date: day(-3) });
    await run();
    expect(await at(-6, -4, -3, 0)).toEqual([[50, 500, -220, 0], [50, 50, -40, -50], [50, 500, -220, -275], [50, 500, -220, -275]]);
    expect(await notBilled(-6, -4, -3)).toEqual(['500.00 USD', '0.00 USD', '500.00 USD']);
    expect([await room.worth(again.id, day(-4)), await room.worth(again.id, day(-3)), await desk()]).toEqual([0, 275, [12, 330, false]]);
  });

  it('EX-03-62, EX-03-97: sets a cost for a receipt and for what a count found', async () => {
    const receipt = await plain(day(-10), 10, null);
    const issue = await room.issue('MAIN', [{ item: 'DESK', quantity: 4 }], { date: day(-5) });
    await run();
    const entry = await room.entered({ kind: 'set_cost' }, [{ ...(await of(receipt)), unit_cost: 90 }]);
    expect(await room.postEntry(entry, 'manager')).toMatchObject({ ok: true });
    expect([await desk(), await room.worth(issue.id, day(-1)), await room.worth(issue.id, T)]).toEqual([[6, 540, false], 0, -360]);

    await room.start();
    const count = await room.startCount('MAIN');
    await room.add(count.id, 'DESK', 2);
    expect(await room.postCount(count.id)).toMatchObject({ ok: true });
    expect(await desk()).toEqual([2, 0, true]);
    const [{ id: count_line }] = await room.linesOf(count.id);
    const added = await room.entered({ kind: 'added_cost', amount: 5 }, [{ count_line }], 'accountsManager');
    expect(await room.postEntry(added, 'accountsManager')).toMatchObject({ ok: false, message: 'Line 1: DESK was found in a count. Nothing is added to its cost. Set it instead.' });
    const found = await room.entered({ kind: 'set_cost' }, [{ count_line, unit_cost: 15 }]);
    expect(await room.postEntry(found, 'manager')).toMatchObject({ ok: true });
    expect(await desk()).toEqual([2, 30, false]);
    expect((await room.rows('erp_value_ledger', { kind: 'price' }))[0]).toMatchObject({ amount: 30, expected: false, quantity: 2 });
    expect(await room.reverseEntry(found)).toMatchObject({ ok: true });
    expect(await desk()).toEqual([2, 0, true]);
  });

  it('EX-03-117: a set cost holds until the order has a price, and of several the latest one', async () => {
    const set = async (receipt: { lines: string[] }, unit_cost: number, entry_date: string) => {
      const entry = await room.entered({ kind: 'set_cost', entry_date }, [{ receipt_line: receipt.lines[0], unit_cost }]);
      expect(await room.postEntry(entry, 'manager')).toMatchObject({ ok: true });
      return entry;
    };
    const order = await bought(10, null);
    const receipt = await received(order, day(-10), 10);
    await set(receipt, 90, day(-8));
    const issue = await room.issue('MAIN', [{ item: 'DESK', quantity: 4 }], { date: day(-7) });
    await room.write('erp_purchase_order_cost', { id: (await room.rows('erp_purchase_order_cost'))[0].id, valid_from: day(-12) });
    await room.confirmedAgain(order, order.lines[0], { price: 100 });
    expect(await desk()).toEqual([6, 600, false]);
    expect([await room.worth(receipt.id, day(-9)), await room.worth(receipt.id, day(-8)), await room.worth(issue.id, day(-7)), await room.worth(issue.id, T)]).toEqual([0, 900, -360, -400]);
    const late = await room.entered({ kind: 'set_cost' }, [{ receipt_line: receipt.lines[0], unit_cost: 1 }]);
    expect(await room.postEntry(late, 'manager')).toMatchObject({ ok: false, message: `Line 1: DESK has a price on ${order.number}. Reopen the order, correct the price and confirm it.` });

    await room.start();
    const other = await received(await bought(10, null), day(-10), 10);
    await set(other, 90, day(-8));
    const wrong = await set(other, 95, day(-6));
    expect(await room.reverseEntry(wrong, day(-4))).toMatchObject({ ok: true });
    await set(other, 80, day(-7));
    expect(await Promise.all([-9, -8, -7, -6, -5, -4, 0].map((at) => room.worth(other.id, day(at))))).toEqual([0, 900, 800, 950, 950, 800, 800]);
    expect((await room.rows('erp_value_ledger', { kind: 'price' })).every(({ expected }) => expected)).toBe(true);
  });

  it('counts from the day the goods came when it is dated earlier, as the bill of a carrier often is', async () => {
    const receipt = await plain(day(-3), 5, 10);
    const entry = await room.entered({ kind: 'added_cost', amount: 20, entry_date: day(-6) }, [await of(receipt)]);
    expect(await room.postEntry(entry)).toMatchObject({ ok: true });
    expect([await room.worth(receipt.id, day(-4)), await room.worth(receipt.id, day(-3))]).toEqual([0, 70]);
    expect(await room.reverseEntry(entry, day(-5))).toMatchObject({ ok: true });
    expect(await room.worth(receipt.id, T)).toBe(50);
  });

  it('EX-03-188: a set cost while there is a price', async () => {
    const order = await bought(10, null);
    const receipt = await received(order, day(-10), 10);
    await room.confirmedAgain(order, order.lines[0], { price: 100 });
    const costs = await room.rows('erp_purchase_order_cost');
    for (const { id, amount } of costs) await room.write('erp_purchase_order_cost', { id, valid_from: day(amount == null ? -12 : -5) });
    const set = async (on: number) => room.postEntry(await room.entered({ kind: 'set_cost', entry_date: day(on) }, [{ receipt_line: receipt.lines[0], unit_cost: 90 }]), 'manager');
    expect(await set(-3)).toMatchObject({ ok: false, message: `Line 1: DESK has a price on ${order.number}. Reopen the order, correct the price and confirm it.` });
    expect(await set(-7)).toMatchObject({ ok: true });
    expect(await Promise.all([-10, -8, -7, -6, -5, 0].map((on) => room.worth(receipt.id, day(on))))).toEqual([0, 0, 900, 900, 1000, 1000]);
  });

  it('sets a cost by the price that the order has on the date of the entry, also when the goods came later', async () => {
    const ask = async (before: number | null, after: number | null) => {
      const order = await bought(10, before);
      await room.write('erp_purchase_order_cost', { id: (await room.rows('erp_purchase_order_cost', { purchase_order_line: order.lines[0] }))[0].id, valid_from: day(-12) });
      await room.confirmedAgain(order, order.lines[0], { price: after });
      const receipt = await received(order, T, 10);
      const entry = await room.entered({ kind: 'set_cost', entry_date: day(-6) }, [{ receipt_line: receipt.lines[0], unit_cost: 90 }]);
      return { order, receipt, answer: await room.postEntry(entry, 'manager') };
    };
    const priced = await ask(100, null);
    expect(priced.answer).toMatchObject({ ok: false, message: `Line 1: DESK has a price on ${priced.order.number}. Reopen the order, correct the price and confirm it.` });
    expect(await room.worth(priced.receipt.id, T)).toBe(0);
    // It would hold for the days before the price came, and there are none on which the goods are here.
    const without = await ask(null, 100);
    expect(without.answer).toMatchObject({ ok: true });
    expect(await room.worth(without.receipt.id, T)).toBe(1000);
  });

  it('names only goods that came in: no transfer, and no reversal that brings back what was issued', async () => {
    await plain(day(-5), 10, 10);
    const moved = await room.moved({ type: 'transfer', from: 'MAIN', to: 'SHOP', date: day(-4), lines: [{ item: 'DESK', quantity: 2 }] });
    const issue = await room.issue('MAIN', [{ item: 'DESK', quantity: 3 }], { date: day(-3) });
    const { data: back } = await room.press('erp_stock_movement', 'erp_reverse_movement', issue.id, 'manager', { movement_date: day(-2) });
    expect(await desk()).toEqual([10, 100, false]);
    for (const [values, more] of [[{ kind: 'added_cost', amount: 50 }, {}], [{ kind: 'set_cost' }, { unit_cost: 99 }]]) {
      const answer = await room.postEntry(await room.entered(values, [{ ...(await of(moved)), ...more }, { ...(await of(back)), ...more }]), 'accountsManager');
      expect(answer).toMatchObject({ ok: false, code: 'COST_ENTRY_NOT_POSTED' });
      expect(answer.message!.split('\n').slice(0, 2)).toEqual([
        `Line 1: ${moved.number} brought no DESK into stock, so there is nothing to give a cost to.`,
        `Line 2: ${back.movement_number} is a reversal, and what it brings back costs what it did before. Choose the line with which the goods came in.`,
      ]);
    }
    expect(await desk()).toEqual([10, 100, false]);
  });

  it('an amount has no more decimals than the currency, and is not rounded', async () => {
    const line = await of(await plain(day(-3), 5, 1));
    const post = async (amount: number) => room.postEntry(await room.entered({ kind: 'added_cost', amount }, [line]));
    expect((await post(1.005)).message).toBe('1.005 has more decimals than the 2 of USD. Correct the amount.');
    expect(await post(1.05)).toMatchObject({ ok: true });
    expect([tooPrecise(1.5, 'JPY'), tooPrecise('1.005', 'KWD'), tooPrecise(1.1, 'USD')]).toEqual([{ reason: 'amount_whole', params: { amount: '1.5', currency: 'JPY', decimals: '0' } }, null, null]);
    expect(await room.rows('erp_value_ledger', { kind: 'added' })).toHaveLength(1);
  });

  it('a line of an added cost names the item that came in, also when the goods got another item after the line was saved', async () => {
    const [movement, other] = [await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }] }), await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }] })];
    const goods = [await of(movement), await of(other)];
    const entry = await room.entered({ kind: 'added_cost', amount: 10 }, goods);
    const items = async () => (await room.rows('erp_cost_entry_line', { cost_entry: entry.id })).sort((a, b) => a.line_number - b.line_number).map(({ item }) => item);
    expect(await room.call('manager', 'PATCH', `/data/erp_stock_movement_line/${goods[0].movement_line}`, { item: room.idOf('SCREW') })).toMatchObject({ ok: true });
    expect(await items()).toEqual([room.idOf('DESK'), room.idOf('DESK')]);
    for (const { id } of [movement, other]) expect(await room.post(id, 'manager')).toMatchObject({ ok: true });
    expect(await room.postEntry(entry, 'accountsManager')).toMatchObject({ ok: true });
    expect(await items()).toEqual([room.idOf('SCREW'), room.idOf('DESK')]);
    const rows = (await room.rows('erp_value_ledger', { kind: 'added', source_record: entry.id })).sort((a, b) => a.source_line_number - b.source_line_number);
    expect(rows.map(({ item, amount }) => [item, Number(amount)])).toEqual([[room.idOf('SCREW'), 5], [room.idOf('DESK'), 5]]);
  });

  it('EX-03-276: a set cost is refused when the goods became another item since it was typed, until its line is saved anew', async () => {
    const receipt = await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: 'DESK', quantity: 10 }] });
    const goods = await of(receipt);
    const entry = await room.entered({ kind: 'set_cost' }, [{ ...goods, unit_cost: 5 }]);
    const line = async () => (await room.rows('erp_cost_entry_line', { cost_entry: entry.id }))[0];
    expect(await room.call('manager', 'PATCH', `/data/erp_stock_movement_line/${goods.movement_line}`, { item: room.idOf('SCREW') })).toMatchObject({ ok: true });
    expect(await room.post(receipt.id, 'manager')).toMatchObject({ ok: true });
    expect(await room.postEntry(entry, 'accountsManager')).toMatchObject({
      ok: false, code: 'COST_ENTRY_NOT_POSTED',
      message: `Line 1: the cost was entered for DESK, and ${receipt.number} brought SCREW. Enter the cost of one SCREW and save the line.`,
    });
    expect([(await line()).item, await room.rows('erp_value_ledger')]).toEqual([room.idOf('DESK'), []]);
    expect(await room.call('accountsManager', 'PATCH', `/data/erp_cost_entry_line/${(await line()).id}`, { unit_cost: 0.05 })).toMatchObject({ ok: true });
    expect(await room.postEntry(entry, 'accountsManager')).toMatchObject({ ok: true });
    expect((await line()).item).toBe(room.idOf('SCREW'));
    expect((await room.rows('erp_value_ledger')).map(({ item, amount }) => [item, Number(amount)])).toEqual([[room.idOf('SCREW'), 0.5]]);
  });

  it.each([['added_cost', { amount: 10 }, {}], ['set_cost', {}, { unit_cost: 5 }]] as const)('%s: a line names what came in by the stock ledger, also when the receipt line says another item (#768)', async (kind, header, cost) => {
    const receipt = await received(await bought(1, null), T, 1);
    const line = { receipt_line: receipt.lines[0], ...cost };
    const items = async (entry: { id: string }) => (await room.rows('erp_cost_entry_line', { cost_entry: entry.id })).map(({ item }) => item);
    const before = await room.entered({ kind, ...header }, [line]);
    await damaged(receipt.lines[0], 'SCREW');
    const after = await room.entered({ kind, ...header }, [line]);
    expect([await items(before), await items(after)]).toEqual([[room.idOf('DESK')], [room.idOf('SCREW')]]);
    for (const entry of [before, after]) {
      expect(await room.postEntry(entry, 'accountsManager')).toMatchObject({ ok: true });
      expect(await items(entry)).toEqual([room.idOf('DESK')]);
    }
    await damaged(receipt.lines[0], 'DESK');
  });

  it('a line of a posted entry keeps its item when its goods go and when they are here again, also when the receipt line says another item (#768)', async () => {
    const order = await bought(2, null);
    const [first, second] = [await received(order, T, 1), await received(order, T, 1)];
    const entry = await room.entered({ kind: 'added_cost', amount: 10 }, [{ receipt_line: first.lines[0] }, { receipt_line: second.lines[0] }]);
    expect(await room.postEntry(entry)).toMatchObject({ ok: true });
    const lines = async () => (await room.rows('erp_cost_entry_line', { cost_entry: entry.id })).sort((a, b) => a.line_number - b.line_number).map(({ item, goods_gone }) => [item, goods_gone]);
    const back = await room.cameBack('purchase', first, room.some(first, 1));
    expect(await lines()).toEqual([[room.idOf('DESK'), true], [room.idOf('DESK'), false]]);
    for (const { lines: [line] } of [first, second]) await damaged(line, 'SCREW');
    await room.reversed('purchase', back);
    await room.reversed('purchase', second);
    expect(await lines()).toEqual([[room.idOf('DESK'), false], [room.idOf('DESK'), true]]);
    for (const { lines: [line] } of [first, second]) await damaged(line, 'DESK');
  });

  it('says everything that is wrong at once', async () => {
    const [good, draft, issue] = [await plain(day(-3), 5, 1), await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: 'SCREW', quantity: 1 }] }), await room.issue('MAIN', [{ item: 'DESK', quantity: 1 }])];
    const line = await of(good);
    const entry = await room.entered({ kind: 'added_cost' }, [{ ...line, unit_cost: 1 }, line, {}, await of(draft), await of(issue)]);
    const answer = await room.postEntry(entry);
    expect(answer).toMatchObject({ ok: false, status: 409, code: 'COST_ENTRY_NOT_POSTED' });
    expect(answer.message!.split('\n')).toEqual([
      'Line 1: an added cost has no cost per base unit. Remove it, or choose the kind Set Cost.', 'Line 2: these goods are on line 1 already.',
      'Line 3: choose the goods: a receipt line, a movement line, or to set a cost a count line.', `Line 4: ${draft.number} is not posted yet.`, `Line 5: ${issue.number} brought no DESK into stock, so there is nothing to give a cost to.`,
      'And 1 more.', `${entry.number} was not posted.`,
    ]);
    const one = async (values: Record<string, unknown>, lines: Record<string, unknown>[]) => (await room.postEntry(await room.entered(values, lines), 'accountsManager')).message;
    expect(await one({ kind: 'added_cost' }, [line])).toBe('Enter the amount. It must be above zero.');
    expect(await one({ kind: 'added_cost', amount: 0 }, [line])).toBe('Enter the amount. It must be above zero.');
    expect(await one({ kind: 'added_cost', amount: 1 }, [{ ...line, unit_cost: 1 }])).toBe('Line 1: an added cost has no cost per base unit. Remove it, or choose the kind Set Cost.');
    expect(await one({ kind: 'set_cost' }, [line])).toBe('Line 1: enter the cost per base unit. Zero is a cost too.');
    expect(await one({ kind: 'added_cost', amount: 1 }, [])).toMatch(/has no lines yet/);
    expect(await one({ kind: 'added_cost', amount: 1, entry_date: day(1) }, [line])).toMatch(/later than today/);
    await room.stack.seed('erp_accounts_closing', [{ closed_through: day(-2) }]);
    expect(await one({ kind: 'added_cost', amount: 1, entry_date: day(-2) }, [line])).toMatch(/^Accounts are closed through/);
    expect(await room.rows('erp_value_ledger', { kind: 'added' })).toEqual([]);
    expect((await room.rows('erp_cost_entry')).every(({ status }) => status === 'draft')).toBe(true);
  });
});
