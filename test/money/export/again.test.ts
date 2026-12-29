import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { costsOffice } from '../../costs/costs-office';
import { day } from '../../fixtures/stock-company';
import { openJournals, type JournalOffice } from './journal-acts';

/** What an export says of days that an export before it had, and of accounts that were changed since: rule 91 of docs/stages/03/design.md. */
describe('An export after another one', () => {
  let room: JournalOffice;
  beforeAll(async () => {
    room = await openJournals();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());

  // The latest January and February that are over.
  const year = Number(day(0).slice(0, 4)) - (day(0) > `${day(0).slice(0, 4)}-03-05` ? 0 : 1);
  const dated = (month: string) => (date: number) => `${month}-${String(date).padStart(2, '0')}`;
  const [december, january, february] = [`${year - 1}-12`, `${year}-01`, `${year}-02`].map(dated);
  const on = (date: string) => Math.round((Date.parse(date) - Date.parse(day(0))) / 86_400_000);
  const cents = (amount: number) => Math.round(amount * 100) / 100;
  const engine = () => room.stack.kernel.getService<any>('objectql');
  const change = (object: string, id: string, values: object) => engine().update(object, { id, ...values }, { context: { isSystem: true } });

  /** Stock and accounts are closed through a day and exported through it. */
  const exportedThrough = async (...days: string[]) => {
    for (const date of days) await room.closedThrough(date);
    return room.exported(days.at(-1));
  };
  /** The journals of these exports by the day that they are dated, and what those through a day come to. */
  const journals = async (id: string) => (await room.journals(id)).map(({ day: date, lines }) => [date, lines]);
  const through = async (ids: string[], date: string) => {
    let stock = 0;
    for (const id of ids) for (const { day: of, lines } of await room.journals(id)) if (of <= date) stock = cents(stock + (lines.stock ?? 0));
    return stock;
  };

  describe('EX-03-240 closed through a day in between', () => {
    let delivered: (quantity: number, date: string) => Promise<unknown>;
    beforeEach(async () => {
      const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
      await room.received({ with: 'MILL', date: january(5), lines: [{ for: order.lines[0], quantity: 10 }] });
      await room.billed(on(january(9)), [{ order_line: order.lines[0], item: room.idOf('DESK'), quantity: 10, price: 100 }]);
      const sale = await room.sold(10, { lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
      delivered = (quantity, date) => room.delivered({ with: 'NORTH', date, lines: [{ for: sale.line, quantity }] });
      await delivered(4, january(12));
      await delivered(2, january(25));
      await delivered(1, february(9));
    });
    const opened = async () => {
      expect(await room.closeAccounts(january(15))).toMatchObject({ ok: true });
      await room.closeThrough(january(15));
    };
    const scrapped = () => room.issue('MAIN', [{ item: 'DESK', quantity: 1 }], { reason: 'scrap', date: january(18) });

    it('nothing was changed, and then one is scrapped', async () => {
      const ids = [await exportedThrough(january(31)), await exportedThrough(february(28))];
      expect([await journals(ids[0]), await journals(ids[1])]).toEqual([[[january(31), { stock: 400, 'delivered, not billed': 600, 'cost of goods': -1000 }]], [[february(28), { stock: -100, 'delivered, not billed': 100 }]]]);
      await opened();

      ids.push(await exportedThrough(january(20)));
      expect(await journals(ids[2])).toEqual([[january(20), { stock: 600, 'delivered, not billed': 400, 'cost of goods': -1000 }], [january(31), { stock: -600, 'delivered, not billed': -400, 'cost of goods': 1000 }]]);
      // Both say which closing they are of, and each balances by itself.
      expect(await room.column(ids[2], 'cost_journal', 'line_number', 'booked_for', 'debit', 'credit')).toEqual([
        [1, 'stock', 600, null], [2, 'delivered_not_billed', 400, null], [3, 'cost_of_goods', null, 1000], [1, 'stock', null, 600], [2, 'delivered_not_billed', null, 400], [3, 'cost_of_goods', 1000, null],
      ]);
      expect((await room.sheet(ids[2], 'cost_journal')).map(({ closed_through }) => String(closed_through).slice(0, 10))).toEqual(Array(6).fill(january(20)));
      const books = async () => [await through(ids, january(20)), await through(ids, january(31)), await through(ids, february(28))];
      expect(await books()).toEqual([600, 400, 300]);

      ids.push(await exportedThrough(january(31)));
      expect(await journals(ids[3])).toEqual([]);
      ids.push(await exportedThrough(february(10)));
      expect(await journals(ids[4])).toEqual([[february(10), { stock: -100, 'delivered, not billed': 100 }], [february(28), { stock: 100, 'delivered, not billed': -100 }]]);
      ids.push(await exportedThrough(february(28)));
      expect(await journals(ids[5])).toEqual([]);
      expect([...(await books()), await through(ids, february(10))]).toEqual([600, 400, 300, 300]);

      await opened();
      await scrapped();
      ids.push(await exportedThrough(january(20)));
      expect(await journals(ids[6])).toEqual([[january(20), { stock: -100, scrap: 100 }]]);
      const after = [500, 300, 200, 200];
      expect([...(await books()), await through(ids, february(10))]).toEqual(after);
      for (const date of [january(31), february(10), february(28)]) {
        ids.push(await exportedThrough(date));
        expect(await journals(ids.at(-1)!)).toEqual([]);
      }
      expect([...(await books()), await through(ids, february(10))]).toEqual(after);
    }, 120_000);

    it('one is scrapped before the closing through the day in between', async () => {
      const ids = [await exportedThrough(january(31)), await exportedThrough(february(28))];
      await opened();
      await scrapped();
      ids.push(await exportedThrough(january(20)));
      expect(await journals(ids[2])).toEqual([[january(20), { stock: 500, scrap: 100, 'delivered, not billed': 400, 'cost of goods': -1000 }], [january(31), { stock: -500, scrap: -100, 'delivered, not billed': -400, 'cost of goods': 1000 }]]);
      expect([await through(ids, january(20)), await through(ids, january(31)), await through(ids, february(28))]).toEqual([500, 400, 300]);
      await room.valued();
      await room.closeThrough(february(28));
      expect(await room.closeAccounts(february(28))).toMatchObject({ ok: false, code: 'ACCOUNTS_NOT_CLOSED', message: expect.stringContaining(january(31)) });
      ids.push(await exportedThrough(january(31)));
      expect(await journals(ids[3])).toEqual([[january(31), { stock: -100, scrap: 100 }]]);
      expect([await through(ids, january(31)), await through(ids, february(28))]).toEqual([300, 200]);
      ids.push(await exportedThrough(february(28)));
      expect(await journals(ids[4])).toEqual([]);
    }, 120_000);

    it('one export has both closings, and is made again after Take Back', async () => {
      await exportedThrough(january(31));
      await exportedThrough(february(28));
      await opened();
      await scrapped();
      const both = await exportedThrough(january(20), january(31));
      const made = [
        [january(20), { stock: 500, scrap: 100, 'delivered, not billed': 400, 'cost of goods': -1000 }], [january(31), { stock: -500, scrap: -100, 'delivered, not billed': -400, 'cost of goods': 1000 }], [january(31), { stock: -100, scrap: 100 }],
      ];
      expect(await journals(both)).toEqual(made);
      expect([...new Set((await room.sheet(both, 'cost_journal')).map(({ date, closed_through }) => `${String(date).slice(0, 10)} ${String(closed_through).slice(0, 10)}`))])
        .toEqual([`${january(20)} ${january(20)}`, `${january(31)} ${january(20)}`, `${january(31)} ${january(31)}`]);
      await room.takenBack(both);
      expect(await journals(await room.exported(january(31)))).toEqual(made);
    }, 120_000);

    it('the later day is of another month, and is after the day of the export', async () => {
      const first = await exportedThrough(january(31), february(28));
      await room.takenBack(first);
      // In one step.
      expect(await room.closeAccounts(january(1))).toMatchObject({ ok: true });
      await room.closeThrough(january(1));
      const ids = [await exportedThrough(february(28))];
      expect(await journals(ids[0])).toEqual([[february(28), { stock: 300, 'delivered, not billed': 700, 'cost of goods': -1000 }]]);
      await opened();
      ids.push(await exportedThrough(january(20)));
      expect(await journals(ids[1])).toEqual([[january(20), { stock: 600, 'delivered, not billed': 400, 'cost of goods': -1000 }], [february(28), { stock: -600, 'delivered, not billed': -400, 'cost of goods': 1000 }]]);
    }, 120_000);

    it('a journal without a row is one too', async () => {
      // On 3 January there is nothing yet.
      expect(await journals(await exportedThrough(january(3)))).toEqual([]);
      expect(await room.closeAccounts(january(1))).toMatchObject({ ok: true });
      await room.closeThrough(january(1));
      await room.receive('MAIN', [{ item: 'DESK', quantity: 1, unit_cost: 100 }], { reason: 'opening_stock', date: january(2) });
      const booked = { stock: 100, 'opening stock': -100 };
      expect(await journals(await exportedThrough(january(2)))).toEqual([[january(2), booked], [january(3), { stock: -100, 'opening stock': 100 }]]);
      expect(await journals(await exportedThrough(january(3)))).toEqual([[january(3), booked]]);
    }, 120_000);
  });

  describe('an export that stopped when it had collected everything', () => {
    /** It stops before its journals, because there is no room for files. */
    const stopped = async () => {
      const insert = engine().insert;
      engine().insert = (object: string, ...given: unknown[]) => {
        if (object === 'erp_export_file') throw new Error('No space left on the storage');
        return insert.call(engine(), object, ...given);
      };
      try {
        const { data } = await room.make(january(31));
        expect(data).toMatchObject({ outcome: 'stopped' });
        const [there] = await room.rows('erp_accounting_export', { id: data.id });
        expect([Boolean(there.collected_at), there.closings ?? []]).toEqual([true, []]);
        return data.id as string;
      } finally {
        engine().insert = insert;
      }
    };
    const goesOn = async (id: string) => {
      // The job waits for half a minute after somebody was at it.
      await engine().update('erp_accounting_export', { id, updated_at: new Date(Date.now() - 300_000).toISOString() }, { context: { isSystem: true, skipAudit: true, preserveAudit: true } });
      await room.stack.kernel.getService<any>('job').trigger('erp_work_on_exports');
      expect((await room.rows('erp_accounting_export', { id }))[0].status).toBe('made');
    };
    const closingsOf = async (id: string) => (await room.rows('erp_accounting_export', { id }))[0].closings ?? [];

    it('has no journal of a closing that was made after that', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 100 }], { reason: 'opening_stock', date: january(5) });
      // A bill, so that there is a file that it has no room for.
      await room.billed(on(january(6)), [{ price: 50 }]);
      await room.closedThrough(january(10));
      const first = await stopped();
      await room.closedThrough(january(20));
      await goesOn(first);
      expect(await journals(first)).toEqual([[january(10), { stock: 1000, 'opening stock': -1000 }]]);
      const [earlier, later] = (await room.rows('erp_accounts_closing')).sort((a, b) => String(a.closed_through).localeCompare(String(b.closed_through)));
      expect(await closingsOf(first)).toEqual([earlier.id]);
      expect(await closingsOf(await room.exported(january(31)))).toEqual([later.id]);
    }, 120_000);

    it('goes by the order of the closings, whatever the clocks of their servers say', async () => {
      const hours = async (through: string, ahead: number) => {
        const [{ id }] = (await room.rows('erp_accounts_closing', { reopens: false })).filter(({ closed_through }) => String(closed_through).startsWith(through));
        await engine().update('erp_accounts_closing', { id, created_at: new Date(Date.now() + ahead * 3_600_000).toISOString() }, { context: { isSystem: true, skipAudit: true, preserveAudit: true } });
        const [{ created_at }] = await room.rows('erp_accounts_closing', { id });
        expect(Math.abs(Date.parse(created_at) - Date.now())).toBeGreaterThan(3_000_000);
        return id as string;
      };
      await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 100 }], { reason: 'opening_stock', date: january(5) });
      await room.billed(on(january(6)), [{ price: 50 }]);
      await room.closedThrough(january(10));
      const earlier = await hours(january(10), 1);
      const first = await stopped();
      await room.closedThrough(january(20));
      const later = await hours(january(20), -1);
      await goesOn(first);
      expect(await closingsOf(first)).toEqual([earlier]);
      expect(await closingsOf(await room.exported(january(31)))).toEqual([later]);

      // Opened again, it counts no more, although its clock says that it came last.
      await room.closedThrough(january(25));
      await hours(january(25), 1);
      expect(await room.closeAccounts(january(20))).toMatchObject({ ok: true, data: { reopened: january(20) } });
      expect(await closingsOf(await room.exported(january(31)))).toEqual([]);
    }, 120_000);

    it('leaves a closing that is made during its last look to the next one', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 100 }], { reason: 'opening_stock', date: january(5) });
      await room.closedThrough(january(10));
      await room.closeThrough(january(20));
      const find = engine().find;
      let closing: Awaited<ReturnType<typeof room.closeAccounts>> | undefined;
      engine().find = async (object: string, ...given: unknown[]) => {
        // Only a look after the first one asks when something was posted. This one finds nothing, so it is the last.
        if (object === 'erp_purchase_bill' && !closing && JSON.stringify(given[0]).includes('posted_at')) {
          engine().find = find;
          closing = await room.closeAccounts(january(20));
        }
        return find.call(engine(), object, ...given);
      };
      let first: string;
      try {
        first = await room.exported(january(31));
      } finally {
        engine().find = find;
      }
      expect(closing).toMatchObject({ ok: true, data: { closed: january(20) } });
      const [earlier, later] = (await room.rows('erp_accounts_closing')).sort((a, b) => String(a.closed_through).localeCompare(String(b.closed_through)));
      expect(await closingsOf(first)).toEqual([earlier.id]);
      expect(await closingsOf(await room.exported(january(31)))).toEqual([later.id]);
    }, 120_000);

    it('has none of a closing that counts no more, because accounts were opened again', async () => {
      const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
      await room.received({ with: 'MILL', date: january(5), lines: [{ for: order.lines[0], quantity: 10 }] });
      await room.billed(on(january(6)), [{ price: 50 }]);
      await room.closedThrough(january(31));
      const first = await stopped();
      expect(await room.closeAccounts(january(15))).toMatchObject({ ok: true });
      await room.closeThrough(january(15));
      const bill = await room.billed(on(january(20)), [{ order_line: order.lines[0], item: room.idOf('DESK'), quantity: 10, price: 100 }]);
      await goesOn(first);
      expect([await journals(first), await closingsOf(first)]).toEqual([[], []]);
      expect(await room.documentsIn(first)).not.toContain(bill.id);
      const second = await exportedThrough(january(31));
      expect(await room.documentsIn(second)).toEqual([bill.id]);
      expect(await journals(second)).toEqual([[january(31), { stock: 1000, 'cost of goods': -1000 }]]);
    }, 120_000);
  });

  describe('EX-03-245 the account was changed after the export', () => {
    let desks: string;
    let goods: Awaited<ReturnType<JournalOffice['billed']>>;
    let freight: Awaited<ReturnType<JournalOffice['billed']>>;
    let ids: string[];
    const category = (account: string | null) => change('erp_bill_category', room.idOf('Freight'), { account });
    const add = async (bill: { lines: string[] }, amount: number, date: string) =>
      room.costEntry({ kind: 'added_cost', entry_date: date, spread: 'by_value', purchase_bill_line: bill.lines[0], amount }, [{ movement_line: desks }]);
    /** What an account comes to in all exports so far. */
    const stands = async (account: string) => {
      let sum = 0;
      for (const id of ids) {
        for (const { lines } of await room.journals(id)) sum += lines[account] ?? 0;
        for (const row of await room.sheet(id, 'purchase_bill_lines')) if (row.account === account) sum += (row.kind === 'credit' ? -1 : 1) * Number(row.amount);
      }
      return cents(sum);
    };
    beforeEach(async () => {
      await category('6000');
      await room.settings({ cost_of_goods_account: '5000' });
      const receipt = await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 100 }], { reason: 'purchase', supplier: room.idOf('MILL'), date: december(10) });
      desks = (await room.rows('erp_stock_movement_line', { stock_movement: receipt.id }))[0].id;
      goods = await room.billed(on(december(12)), [{ movement_line: desks, item: room.idOf('DESK'), quantity: 10, price: 100 }]);
      ids = [await exportedThrough(december(31))];
      freight = await room.billed(on(january(10)), [{ price: 50 }]);
      ids.push(await room.exported(january(10)));
      await category('6100');
    });

    it('an added cost goes to the account of its bill, and back to it when it is taken off', async () => {
      const entry = await add(freight, 50, january(12));
      ids.push(await exportedThrough(january(31)));
      expect(await journals(ids[2])).toEqual([[january(31), { stock: 50, 6000: -50 }]]);
      expect([await stands('6000'), await stands('6100')]).toEqual([0, 0]);

      expect(await costsOffice(room).reverseEntry({ id: entry }, february(5))).toMatchObject({ ok: true });
      await add(await room.billed(on(february(5)), [{ price: 20 }]), 20, february(6));
      ids.push(await exportedThrough(february(28)));
      expect(await room.column(ids[3], 'purchase_bill_lines', 'account', 'amount')).toEqual([[6100, 20]]);
      expect(await journals(ids[3])).toEqual([[february(28), { stock: -30, 6000: 50, 6100: -20 }]]);
      expect([await stands('6000'), await stands('6100')]).toEqual([50, 0]);
    }, 120_000);

    it('a reversal goes to the account of its bill', async () => {
      await room.billReversed(freight, on(february(3)));
      ids.push(await room.exported(february(28)));
      expect(await room.column(ids[2], 'purchase_bill_lines', 'account', 'amount')).toEqual([[6000, -50]]);
      expect(await stands('6000')).toBe(0);
    }, 120_000);

    it('a credit goes to the account of the line that it names, and its reversal in the same export too', async () => {
      const credit = await room.credited(on(february(3)), [{ credited_line: freight.lines[0], price: 20, price_only: true }]);
      ids.push(await room.exported(february(28)));
      expect(await room.column(ids[2], 'purchase_bill_lines', 'kind', 'account', 'amount')).toEqual([['credit', 6000, 20]]);
      expect([await stands('6000'), await stands('6100')]).toEqual([30, 0]);
      await room.takenBack(ids.pop()!);
      await room.billReversed(credit, on(`${year}-03-02`));
      ids.push(await room.exported());
      expect(await room.column(ids[2], 'purchase_bill_lines', 'kind', 'account', 'amount')).toEqual([['credit', 6000, 20], ['credit', 6000, -20]]);
    }, 120_000);

    it('goods stand on cost of goods as it is now', async () => {
      await room.settings({ cost_of_goods_account: '5100' });
      await room.billReversed(goods, on(january(15)));
      ids.push(await exportedThrough(january(31)));
      expect(await room.column(ids[2], 'purchase_bill_lines', 'account', 'amount')).toEqual([[5100, -1000]]);
      expect(await journals(ids[2])).toEqual([[january(31), { 'received, not billed': -1000, 5100: 1000 }]]);
      expect([await stands('5000'), await stands('5100')]).toEqual([0, 0]);
    }, 120_000);

    it('an account that was empty stays empty', async () => {
      await room.takenBack(ids.pop()!);
      await category(null);
      ids.push(await room.exported(january(10)));
      await category('6100');
      await room.billReversed(freight, on(february(3)));
      expect(await room.column(await room.exported(february(28)), 'purchase_bill_lines', 'account', 'amount')).toEqual([[null, -50]]);
    }, 120_000);

    it('what is in no export yet takes the account of now', async () => {
      await room.takenBack(ids.pop()!);
      await add(freight, 50, january(12));
      ids.push(await exportedThrough(january(31)));
      expect(await room.column(ids[1], 'purchase_bill_lines', 'account', 'amount')).toEqual([[6100, 50]]);
      expect(await journals(ids[1])).toEqual([[january(31), { stock: 50, 6100: -50 }]]);
    }, 120_000);
  });
});
