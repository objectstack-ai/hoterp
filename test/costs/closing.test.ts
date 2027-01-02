import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { MonthInFigures } from '../../src/logic/accounts/month-in-figures';
import { settings } from '../../src/data/settings';
import { turn } from '../../src/data/turn';
import { dayAfter } from '../../src/logic/accounts/closed';
import { deliveredNotBilled } from '../../src/logic/accounts/not-billed';
import type { Ctx } from '../../src/logic/context';
import { day, type Role } from '../fixtures/stock-company';
import { issueRoom } from '../making/issues/issues';
import { asRead, openClosing, type Closingroom } from './closing-room';

/** Rules 86 to 89 of docs/stages/03/design.md. The random stories hold every figure of stock against the second calculation: stories.test.ts. */
describe('Closing the accounts', () => {
  let room: Closingroom;
  const T = day(0);
  beforeAll(async () => {
    room = await openClosing();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    // Start and changes are the end, in every month that was closed and in the one that runs.
    for (const { stock } of [...(await room.months()), await room.running()])
      expect(Math.round(Object.values(stock.changes).reduce((sum, amount) => sum + Number(amount), Number(stock.start)) * 100)).toBe(Math.round(Number(stock.end) * 100));
  });
  const stock = ({ stock: { start, changes, end } }: MonthInFigures) => ({ start: Number(start), end: Number(end), ...Object.fromEntries(Object.entries(changes).map(([cause, amount]) => [cause, Number(amount)])) });
  /** The month of EX-03-73, without the payment. */
  const month = async () => {
    const order = await room.bought(10, 100, -10);
    const sale = await room.sold(10, { lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
    await room.delivered({ with: 'NORTH', date: day(-8), lines: [{ for: sale.line, quantity: 4 }] });
    await room.issue('MAIN', [{ item: 'DESK', quantity: 1 }], { reason: 'scrap', date: day(-7) });
    const bill = await room.billed(-6, [{ order_line: order.line, quantity: 6, price: 110 }]);
    return { order, sale, bill };
  };

  it('EX-03-68: a closed month stays as it was', async () => {
    const order = await room.bought(10, 100, -10);
    await room.issue('MAIN', [{ item: 'DESK', quantity: 4 }], { reason: 'own_use', date: day(-8) });
    await room.closedThrough(day(-5));
    await room.billed(-2, [{ order_line: order.line, quantity: 10, price: 103 }]);
    await room.valued();
    expect((await room.months()).map(stock)).toEqual([{ start: 0, bought: 1000, own_use: -400, end: 600 }]);
    expect(stock(await room.running())).toEqual({ start: 600, bought: 30, own_use: -12, end: 618 });
  });

  it('EX-03-69: when accounts can be closed', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 1, unit_cost: 10 }], { date: day(-9) });
    await room.closeThrough(day(-5));
    expect(await room.closeAccounts(day(-3))).toMatchObject({ code: 'ACCOUNTS_NOT_CLOSED', message: `Stock is closed only through ${day(-5)}. Ask a stock manager to close it through ${day(-3)} first.` });
    await room.run(); // at the very moment of the posting: what may still be on its way counts as new
    expect(await room.closeAccounts(day(-5))).toMatchObject({ code: 'ACCOUNTS_NOT_CLOSED', message: expect.stringMatching(/^The cost of these items is still being worked out: DESK\. Try again in \d+ minutes\.$/) });
    // *Item Costs* says so too, and lists it.
    const notWorkedOut = async () => [(await room.itemCosts()).get('DESK')!.not_worked_out, (await room.rows('erp_item_cost', { runs_ended: { $gt: 1 } })).map(({ item_code }) => item_code)];
    // An item that the runs of the day leave out is not there in some minutes.
    const { id } = (await room.itemCosts()).get('DESK')!;
    await room.write('erp_item_cost', { id, runs_ended: 2 });
    expect(await notWorkedOut()).toEqual([true, ['DESK']]);
    expect(await room.closeAccounts(day(-5))).toMatchObject({ code: 'ACCOUNTS_NOT_CLOSED', message: 'The cost of these items could not be worked out: DESK. It is tried again every night. If they are still here tomorrow, ask an administrator to look for them in Setup under Job Runs.' });
    await room.write('erp_item_cost', { id, runs_ended: null });
    expect(await notWorkedOut()).toEqual([false, []]);
    await room.valued();
    expect(await room.closeAccounts(day(-5))).toMatchObject({ ok: true, data: { closed: day(-5) } });
    expect(await room.call('manager', 'POST', '/data/erp_stock_closing', { closed_through: day(-8) })).toMatchObject({ ok: false, message: `Accounts are closed through ${day(-5)}, so stock is not reopened to an earlier day. Ask the accounts manager to reopen the accounts first.` });
    expect(await room.call('manager', 'POST', '/data/erp_stock_closing', { closed_through: day(-5) })).toMatchObject({ ok: true });
  });

  it('whoever had Settings open before a closing saves it afterwards, and is not told that it was changed', async () => {
    await room.stack.seed('erp_turn', turn[0].records); // as every installation has it
    await room.receive('MAIN', [{ item: 'DESK', quantity: 1, unit_cost: 10 }], { date: day(-9) });
    await room.stack.seed('erp_settings', settings[0].records);
    const [{ id, updated_at: expectedVersion }] = await room.rows('erp_settings');
    await room.closedThrough(day(-5));
    expect(await room.call('accountsManager', 'PATCH', `/data/erp_settings/${id}`, { own_documents_too: false, expectedVersion })).toMatchObject({ ok: true });
    for (const object of ['erp_settings', 'erp_turn']) await room.remove(object);
  });

  it('rule 87: a closing of stock is for the company of whoever enters it, and one that names another company is refused', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 1, unit_cost: 10 }], { date: day(-9) });
    await room.valued();
    await room.closedThrough(day(-5));
    const entered = (values: Record<string, unknown>) => room.call('manager', 'POST', '/data/erp_stock_closing', values);
    const before = await room.rows('erp_stock_closing');
    const [{ organization_id }] = before;
    const [other] = await room.stack.seed('sys_organization', [{ name: 'Elsewhere', slug: 'elsewhere' }]);
    try {
      const refused = { ok: false, status: 409, message: 'Stock is closed and reopened for your own company only. Leave the company out.' };
      for (const closed_through of [day(-8), day(-3)]) expect(await entered({ closed_through, organization_id: other.id })).toMatchObject(refused);
      const imported = await room.call('manager', 'POST', '/data/erp_stock_closing/import', { format: 'json', writeMode: 'insert', rows: [{ closed_through: day(-8), organization_id: other.id }] });
      expect(imported.data).toMatchObject({ created: 0, errors: 1, results: [{ code: 'CLOSING_OF_ANOTHER_COMPANY', error: refused.message }] });
      expect(await room.rows('erp_stock_closing')).toHaveLength(before.length);
      // Rule 87 holds whatever is said of the company, and the entry is in the own one.
      for (const own of [{}, { organization_id }, { organization_id: null }]) {
        expect(await entered({ closed_through: day(-8), ...own })).toMatchObject({ ok: false, message: expect.stringContaining('stock is not reopened to an earlier day') });
        expect(await entered({ closed_through: day(-4), ...own })).toMatchObject({ ok: true });
      }
      // Who has chosen no company enters no closing where there are several.
      const admin = await room.stack.signIn();
      const works = (organizationId: unknown) => room.stack.apiAs(admin, 'POST', '/auth/organization/set-active', { organizationId });
      expect(await works(null)).toMatchObject({ ok: true });
      const [far] = await room.stack.seed('erp_accounts_closing', [{ organization_id: other.id, turn: 50, closed_through: day(-20), reopens: false }]);
      const answer = await room.stack.apiAs(admin, 'POST', '/data/erp_stock_closing', { closed_through: day(-8) });
      expect([answer.status, JSON.stringify(await answer.json())]).toEqual([500, expect.stringContaining('ERR_SYSTEM_WRITE_ORGANIZATION_REQUIRED')]);
      expect(await room.rows('erp_stock_closing')).toHaveLength(before.length + 3);
      expect(await works(organization_id)).toMatchObject({ ok: true });
      await room.stack.kernel.getService<any>('objectql').delete('erp_accounts_closing', { where: { id: far.id }, context: { isSystem: true } });
      // The installation itself works in no company and says for which. A person without one may not.
      const objectql = room.stack.kernel.getService<any>('objectql');
      const inserted = (context: Record<string, unknown>) => objectql.insert('erp_stock_closing', { closed_through: day(-4), organization_id }, { context: { isSystem: true, ...context } });
      const [{ id: userId }] = await room.rows('sys_user');
      await expect(inserted({ userId })).rejects.toMatchObject({ code: 'CLOSING_OF_ANOTHER_COMPANY' });
      await inserted({});
      const after = await room.rows('erp_stock_closing');
      expect(after).toHaveLength(before.length + 4);
      expect(new Set(after.map((row) => row.organization_id))).toEqual(new Set([organization_id]));
      expect(new Set(after.map(({ turn }) => turn)).size).toBe(after.length);
    } finally {
      await room.stack.kernel.getService<any>('objectql').delete('sys_organization', { where: { id: other.id }, context: { isSystem: true } });
    }
  });

  it('EX-03-73: the month in figures', async () => {
    const { sale } = await month();
    // NORTH is billed for 3 of the 4.
    const [draft] = await room.made(room.bill(sale));
    await room.editBill(draft, { bill_date: day(-5) });
    await room.editBillLine((await room.billLines(draft))[0].id, { quantity: 3 });
    await room.posted(draft);
    await room.customersTill.paid({ with: 'NORTH', date: day(-4), amount: 300, lines: [{ for: draft.id, amount: 300 }] });
    await room.valued();
    const running = await room.running();
    expect(stock(running)).toEqual({ start: 0, bought: 1060, sold: -424, scrap: -106, end: 530 });
    expect(running).toMatchObject({
      from: null, through: T, currency: 'USD', received_not_billed: '400.00', billed_not_here: '0.00', delivered_not_billed: { at_cost: '106.00', at_price: '180.00' },
      customers: { billed: '540.00', open: [{ currency: 'USD', owed: '240.00', deposits: '0.00' }] }, suppliers: { billed: '660.00', open: [{ currency: 'USD', owed: '660.00', deposits: '0.00' }] },
      money: [{ name: 'Bank', currency: 'USD', received: '300.00', paid: '0.00' }],
    });
  });

  // hoterp#857: the figures can be right and stand beside the wrong name. No two amounts of one table are the same here, so names that change places are noticed.
  it('EX-03-73: every figure of the month stands beside its name, in English and in Chinese', async () => {
    const { order, sale } = await month();
    const [draft] = await room.made(room.bill(sale));
    await room.editBill(draft, { bill_date: day(-5) });
    await room.editBillLine((await room.billLines(draft))[0].id, { quantity: 3 });
    await room.posted(draft);
    await room.customersTill.paid({ with: 'NORTH', date: day(-4), amount: 300, lines: [{ for: draft.id, amount: 300 }] });
    // More than in the example: money that both sides paid ahead.
    await room.customersTill.paid({ with: 'NORTH', date: day(-3), amount: 50, lines: [{ order: sale.id, amount: 50 }] });
    await room.suppliersTill.paid({ with: 'MILL', date: day(-3), amount: 70, lines: [{ order: order.id, amount: 70 }] });
    await room.valued();
    const { ok, data } = await room.act('erp_running_month', {}, 'accounts');
    expect(ok).toBe(true);
    expect(asRead(data, 'en')).toMatchObject({
      'Stock Value': [
        { What: 'Stock at the start', Amount: '0.00' }, { What: 'Bought', Amount: '1,060.00' }, { What: 'Sold, less what came back', Amount: '-424.00' }, { What: 'Scrap', Amount: '-106.00' },
        { What: 'Stock at the end', Amount: '530.00' },
      ],
      'Goods without a Bill, and Bills without Goods': expect.arrayContaining([
        { What: 'Received, not billed', Amount: '400.00' }, { What: 'Delivered, not billed, at cost', Amount: '106.00' }, { What: 'Delivered, not billed, at price', Amount: '180.00' },
      ]),
      'Billed, without Tax': expect.arrayContaining([{ What: 'Billed, less credits', Customers: '540.00', Suppliers: '660.00' }]),
      Money: [{ 'Money Account': 'Bank', Currency: 'USD', Received: '350.00', Paid: '70.00' }],
      'Open at the End': [{ Currency: 'USD', 'Customers Owe': '240.00', "Customers' Deposits": '50.00', 'Owed to Suppliers': '660.00', 'Deposits Paid to Suppliers': '70.00' }],
    });
    expect(asRead(data, 'zh-Hans')).toMatchObject({
      库存价值: [
        { 项目: '期初库存价值', 金额: '0.00' }, { 项目: '采购', 金额: '1,060.00' }, { 项目: '销售，已扣除退货', 金额: '-424.00' }, { 项目: '报废', 金额: '-106.00' }, { 项目: '期末库存价值', 金额: '530.00' },
      ],
      '未开账单的货物，未到货的账单': expect.arrayContaining([
        { 项目: '已收货未开账单', 金额: '400.00' }, { 项目: '已发货未开账单，按成本', 金额: '106.00' }, { 项目: '已发货未开账单，按价格', 金额: '180.00' },
      ]),
      '已开账单，不含税': expect.arrayContaining([{ 项目: '已开账单，已扣除贷项单', 客户: '540.00', 供应商: '660.00' }]),
      收付款: [{ 资金账户: 'Bank', 币种: 'USD', 收款: '350.00', 付款: '70.00' }],
      期末未结: [{ 币种: 'USD', 客户欠款: '240.00', 客户定金: '50.00', 欠供应商: '660.00', 付给供应商的定金: '70.00' }],
    });
  });

  it('EX-03-200: what is posted today does not hold up last month', async () => {
    await room.bought(10, 100, -8);
    await room.valued();
    await room.closeThrough(day(-5));
    const deliver = () => room.issue('MAIN', [{ item: 'DESK', quantity: 2 }], { reason: 'sale', date: T });
    await deliver();
    expect(await room.closeAccounts(day(-5))).toMatchObject({ ok: true, data: { closed: day(-5) } });

    // The other case: another item came in for the first time, and no run has come since.
    await room.closeAccounts(day(-9));
    await room.create('manager', 'erp_stock_closing', { closed_through: day(-9) });
    await room.receive('MAIN', [{ item: 'OIL', quantity: 5, unit_cost: 3 }], { date: day(-7) });
    await room.closeThrough(day(-5));
    await deliver();
    expect(await room.closeAccounts(day(-5))).toMatchObject({ code: 'ACCOUNTS_NOT_CLOSED', message: expect.stringMatching(/still being worked out: OIL\. Try again/) });
    await room.valued();
    expect(await room.closeAccounts(day(-5))).toMatchObject({ ok: true, data: { closed: day(-5) } });
  });

  it('goods that left before a month was closed are valued before it is, and what moves from its first open day on starts from that', async () => {
    const receipt = await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 10 }], { date: day(-20) });
    await room.valued();
    const issue = (on: number) => room.issue('MAIN', [{ item: 'DESK', quantity: 2 }], { reason: 'own_use', date: day(on) });
    const issues = [await issue(-15)];
    await room.closeThrough(day(-10));
    expect(await room.closeAccounts(day(-10))).toMatchObject({ code: 'ACCOUNTS_NOT_CLOSED', message: expect.stringContaining('DESK') });
    await room.valued();
    expect(await room.closeAccounts(day(-10))).toMatchObject({ ok: true });
    for (const on of [-9, -2]) {
      issues.push(await issue(on));
      await room.valued();
    }
    expect(await Promise.all([receipt, ...issues].map(({ id }) => room.worth(id, T)))).toEqual([100, -20, -20, -20]);
    expect([...(await room.months()), await room.running()].map(stock)).toEqual([{ start: 0, bought: 100, own_use: -20, end: 80 }, { start: 80, own_use: -40, end: 40 }]);
  });

  it('EX-03-92: a bill that is reversed in the next month', async () => {
    const [january, february] = [-60, -20];
    const sale = await room.sold(1, { lines: [{ item: 'DESK', quantity: 1, price: 500 }], order_date: day(january) });
    await room.receive('MAIN', [{ item: 'DESK', quantity: 1, unit_cost: 100 }], { date: day(january) });
    await room.delivered({ with: 'NORTH', date: day(january), lines: [{ for: sale.line, quantity: 1 }] });
    const [bill] = await room.made(room.bill(sale));
    await room.editBill(bill, { bill_date: day(january) });
    await room.posted(bill);
    await room.closedThrough(day(january + 10));
    await room.reversed(bill, day(february));
    await room.closedThrough(day(february + 10));
    expect((await room.months()).map(({ from, customers: { billed, open } }) => [from, Number(billed), Number(open[0].owed)])).toEqual([[null, 500, 500], [day(january + 11), -500, 0]]);
  });

  it('EX-03-103: a month that is reopened and closed again', async () => {
    const { order } = await month();
    await room.closedThrough(day(-4));
    expect(await room.closeAccounts(day(-7))).toMatchObject({ ok: true, data: { reopened: day(-7) } });
    await room.billed(-6, [{ order_line: order.line, quantity: 4, price: 100 }]);
    await room.valued();
    expect(await room.closeAccounts(day(-4))).toMatchObject({ ok: true, data: { closed: day(-4) } });
    const months = await room.months();
    // The reopening has no figures, and the first closing does not end on a closed day any more: so the second is of the same time.
    expect(months.map(stock)).toEqual([{ start: 0, bought: 1060, sold: -424, scrap: -106, end: 530 }, { start: 0, bought: 1060, sold: -424, scrap: -106, end: 530 }]);
    expect(months.map(({ from, received_not_billed, suppliers }) => [from, Number(received_not_billed), Number(suppliers.billed)])).toEqual([[null, 400, 660], [null, 0, 1060]]);
  });

  it('EX-03-131: reopened to the middle of a month', async () => {
    /** Both months lie in the past, whatever day it is. */
    const [january, february] = [(n: number) => n - 70, (n: number) => n - 39];
    const order = await room.bought(10, 100, january(5));
    const sale = await room.sold(10, { lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
    const deliver = (on: number, quantity: number) => room.delivered({ with: 'NORTH', date: day(on), lines: [{ for: sale.line, quantity }] });
    await deliver(january(7), 4);
    await room.issue('MAIN', [{ item: 'DESK', quantity: 1 }], { reason: 'scrap', date: day(january(8)) });
    await room.billed(january(9), [{ order_line: order.line, quantity: 6, price: 110 }]);
    await deliver(january(18), 2);
    await deliver(february(9), 1);
    await room.closedThrough(day(january(31)));
    await room.closedThrough(day(february(28)));
    const worth = async () => {
      const rows = await room.rows('erp_value_ledger');
      return Math.round(rows.filter(({ value_date }) => new Date(value_date).toISOString().slice(0, 10) <= day(january(15))).reduce((sum, { amount }) => sum + Number(amount), 0));
    };
    expect(await worth()).toBe(530);

    expect(await room.closeAccounts(day(january(15)))).toMatchObject({ ok: true });
    await room.billed(january(20), [{ order_line: order.line, quantity: 4, price: 105 }]);
    await room.valued();
    for (const through of [january(31), february(28)]) expect(await room.closeAccounts(day(through))).toMatchObject({ ok: true });
    const months = await room.months();
    // The journals of the example book the difference to the export before: 318, −106, 6 and −2 of stock.
    expect(months.map(({ from, stock: { start, end, ended_before } }) => [from, Number(start), Number(end), ended_before]))
      .toEqual([[null, 0, 318, undefined], [day(february(1)), 318, 212, undefined], [null, 0, 324, undefined], [day(february(1)), 324, 216, undefined]]);
    expect(months.map(({ received_not_billed }) => Number(received_not_billed))).toEqual([400, 400, 0, 0]);
    expect(months.map((of) => stock(of) as Record<string, number>).map(({ scrap = 0 }) => scrap)).toEqual([-106, 0, -108, 0]);
    expect(await worth()).toBe(530);
  });

  describe('EX-03-242: opened after it was closed', () => {
    /** Days of the month before the last, so that all lie in the past. */
    const january = (n: number) => day(n - 45);
    const through = async (n: number) => expect(await room.closeAccounts(january(n))).toMatchObject({ ok: true });
    const posted = async () => room.posted(await room.draftSalesBill({ bill_date: january(8), lines: [{ quantity: 1, price: 100 }] }));
    const billed = async () => (await room.months()).map(({ from, through: last, customers }) => [from, last, Number(customers.billed)]);
    beforeEach(() => room.closeThrough(january(30)));

    it('rows 1 and 2: one that ends on a closed day again still counts no more', async () => {
      await through(10);
      await through(5);
      await posted();
      for (const n of [30, 10, 30]) await through(n);
      expect(await billed()).toEqual([[null, january(10), 0], [null, january(30), 100], [null, january(30), 100]]);
      expect((await room.closeAccounts(january(30))).data).toEqual({ already: january(30) });
      expect(await room.rows('erp_accounts_closing')).toHaveLength(5);
      expect((await room.running()).from).toBe(january(31));
      // Only the page of the last one says nothing.
      const closings = (await room.rows('erp_accounts_closing', { reopens: false })).sort((a, b) => Number(new Date(a.created_at)) - Number(new Date(b.created_at)));
      const said = [];
      for (const { id } of closings) said.push((await room.press('erp_accounts_closing', 'erp_month_of_closing', id, 'accounts')).data.counts_no_more);
      expect(said).toEqual([
        expect.stringMatching(`^Accounts were opened again after this closing, to ${january(5)}\\.`), expect.stringMatching(`^Accounts were opened again after this closing, to ${january(10)}\\.`), undefined,
      ]);
    });

    it('row 3: closed through the same day again, and then through a later one', async () => {
      await through(10);
      await through(5);
      await posted();
      for (const n of [10, 30]) await through(n);
      expect(await billed()).toEqual([[null, january(10), 0], [null, january(10), 100], [january(11), january(30), 0]]);
    });

    it('row 4: one whose last day it was opened to still counts', async () => {
      await through(5);
      await posted();
      for (const n of [30, 5, 30]) await through(n);
      expect(await billed()).toEqual([[null, january(5), 0], [january(6), january(30), 100], [january(6), january(30), 100]]);
    });
  });

  it('a story of closings, reopenings and bills alone: each bill is in one month that counts, beside those of another company', async () => {
    // The stories with goods never close a day between the one that was opened to and the one before it: rule 89.
    let seed = 7;
    const upTo = (n: number) => (seed = (seed * 16_807) % 2_147_483_647) % n;
    await room.closeThrough(day(-1));
    /** Written from rule 89 alone: opening to a day takes away the months that end after it. */
    const months: string[] = [];
    const bills: { date: string; amount: number }[] = [];
    const between = (from: string | null, through: string) => bills.filter(({ date }) => (!from || date > from) && date <= through).reduce((sum, { amount }) => sum + amount, 0);
    let now: string | null = null;
    let closedInBetween = 0;
    for (let step = 1; step <= 36; step++) {
      const on = day(-1 - upTo(12));
      const before = months.at(-1) ?? null;
      if (upTo(3) === 0) {
        const bill = await room.postBill(await room.draftSalesBill({ bill_date: on, lines: [{ quantity: 1, price: step }] }));
        if (now && on <= now) expect(bill).toMatchObject({ code: 'ACCOUNTS_CLOSED' });
        else expect(bills.push({ date: on, amount: step }) && bill).toMatchObject({ ok: true });
      } else {
        const { data } = await room.closeAccounts(on);
        if (on === now) expect(data).toEqual({ already: on });
        else if (now && on < now) {
          expect(data).toEqual({ reopened: on });
          while (months.length && months.at(-1)! > on) months.pop();
        } else {
          expect(data).toMatchObject({ closed: on });
          const { from, customers } = (await room.months()).at(-1)!;
          expect([from, Number(customers.billed)]).toEqual([before && dayAfter(before), between(before, on)]);
          if (now && before !== now) closedInBetween++;
          months.push(on);
        }
        now = on;
        // Another company closes its accounts too, with a higher number and later days.
        await room.stack.seed('erp_accounts_closing', [{ organization_id: 'another', turn: 1_000 + step, closed_through: day(-upTo(3)), reopens: false }]);
      }
      const { from, customers } = await room.running();
      expect([from, Number(customers.billed)]).toEqual([months.length ? dayAfter(months.at(-1)!) : null, between(months.at(-1) ?? null, day())]);
    }
    expect(closedInBetween).toBeGreaterThan(2);
    // It has no figures to look at.
    for (const { id } of await room.rows('erp_accounts_closing', { organization_id: 'another' })) await room.stack.kernel.getService<any>('objectql').delete('erp_accounts_closing', { where: { id }, context: { isSystem: true } });
  });

  it('EX-03-240, row 3 of the second case: what was exported and is open again is closed first, the earliest day before the others', async () => {
    const exported = async (status = 'made') => {
      const taken = new Set((await room.rows('erp_accounting_export')).flatMap(({ closings }) => closings));
      const closings = (await room.rows('erp_accounts_closing', { reopens: false })).map(({ id }) => id).filter((id) => !taken.has(id));
      await room.stack.seed('erp_accounting_export', [{ through: day(-1), status, closings }]);
    };
    const refused = (first: number, then: number) => ({ code: 'ACCOUNTS_NOT_CLOSED', message: `The costs through ${day(first)} were exported, and that day is open again. Close the accounts through ${day(first)} first, then through ${day(then)}.` });
    try {
      await room.closeThrough(day(-5));
      for (const on of [-30, -20]) {
        expect(await room.closeAccounts(day(on))).toMatchObject({ ok: true });
        await exported();
      }
      // This one was taken back, and nothing holds the journal of it.
      expect(await room.closeAccounts(day(-10))).toMatchObject({ ok: true });
      await exported('taken_back');
      expect(await room.closeAccounts(day(-40))).toMatchObject({ ok: true, data: { reopened: day(-40) } });
      for (const on of [-20, -5]) expect(await room.closeAccounts(day(on))).toMatchObject(refused(-30, on));
      // A day before it, and it itself.
      for (const on of [-35, -30]) expect(await room.closeAccounts(day(on))).toMatchObject({ ok: true, data: { closed: day(on) } });
      expect(await room.closeAccounts(day(-5))).toMatchObject(refused(-20, -5));
      for (const on of [-20, -5]) expect(await room.closeAccounts(day(on))).toMatchObject({ ok: true, data: { closed: day(on) } });
    } finally {
      await room.remove('erp_accounting_export');
    }
  });

  it('the one that was entered last is in force, whatever the clock of its server said, of stock too', async () => {
    await room.closeThrough(day(-5));
    expect(await room.closeAccounts(day(-9))).toMatchObject({ ok: true });
    // The server that wrote these two was an hour ahead.
    for (const object of ['erp_accounts_closing', 'erp_stock_closing'])
      for (const { id } of await room.rows(object)) await room.write(object, { id, created_at: new Date(Date.now() + 3_600_000).toISOString() });
    expect(await room.closeAccounts(day(-20))).toMatchObject({ ok: true, data: { reopened: day(-20) } });
    const bill = await room.draftSalesBill({ bill_date: day(-12), lines: [{ quantity: 1, price: 30 }] });
    expect(await room.postBill(bill)).toMatchObject({ ok: true });
    expect((await room.running()).from).toBeNull();
    await room.closeThrough(day(-15));
    expect(await room.closeAccounts(day(-9))).toMatchObject({ code: 'ACCOUNTS_NOT_CLOSED', message: expect.stringContaining(`Stock is closed only through ${day(-15)}.`) });
    await room.receive('MAIN', [{ item: 'DESK', quantity: 1, unit_cost: 10 }], { date: day(-10) });
  });

  it('closings from a version that did not count them are older than those that are counted', async () => {
    // A hook gives a seeded closing its turn too, so it is taken away here. Its server was an hour ahead of this one.
    const [{ id }] = await room.stack.seed('erp_stock_closing', [{ closed_through: day(-3) }]);
    await room.write('erp_stock_closing', { id, turn: null, created_at: new Date(Date.now() + 3_600_000).toISOString() });
    await expect(room.receive('MAIN', [{ item: 'DESK', quantity: 1, unit_cost: 10 }], { date: day(-4) })).rejects.toThrow();
    await room.closeThrough(day(-6));
    await room.receive('MAIN', [{ item: 'DESK', quantity: 1, unit_cost: 10 }], { date: day(-4) });
  });

  it('and so are those of the accounts, which keep their order among themselves', async () => {
    await room.closeThrough(day(-1));
    for (const on of [-20, -10, -30, -15]) expect(await room.closeAccounts(day(on))).toMatchObject({ ok: true });
    const old = (await room.rows('erp_accounts_closing')).sort((a, b) => a.turn - b.turn);
    for (const [i, { id }] of old.entries()) await room.write('erp_accounts_closing', { id, turn: null, created_at: new Date(Date.now() + 3_600_000 + i * 1_000).toISOString() });
    // The third opened them again, and the fourth is in force.
    expect((await room.closeAccounts(day(-15))).data).toEqual({ already: day(-15) });
    expect((await room.running()).from).toBe(day(-14));
    expect((await room.closeAccounts(day(-18))).data).toEqual({ reopened: day(-18) });
    expect(await room.rows('erp_accounts_closing', { turn: 1 })).toMatchObject([{ reopens: true }]);
    expect((await room.running()).from).toBeNull();
    expect((await room.closeAccounts(day(-16))).data).toMatchObject({ closed: day(-16) });
    expect((await room.running()).from).toBe(day(-15));
  });

  it('refuses what is no day', async () => {
    await room.closeThrough(day(-1));
    for (const no of ['2026-02-30', '2026-13-01'])
      expect(await room.closeAccounts(no)).toMatchObject({ code: 'ACCOUNTS_NOT_CLOSED', message: `${no} is not a day in the calendar. Enter the day as year-month-day, such as 2027-01-31.` });
    expect(await room.rows('erp_accounts_closing')).toEqual([]);
  });

  it('refuses today, and a day that stock was never closed through', async () => {
    expect(await room.closeAccounts(T)).toMatchObject({ code: 'ACCOUNTS_NOT_CLOSED', message: 'Accounts are closed through yesterday at the latest.' });
    expect(await room.closeAccounts(day(-1))).toMatchObject({ code: 'ACCOUNTS_NOT_CLOSED', message: `Stock is not closed yet. Ask a stock manager to close it through ${day(-1)} first.` });
  });

  it('names ten of the items it waits for, says that scheduled work is off, and what waits for an exchange rate', async () => {
    const codes = Array.from({ length: 12 }, (_, i) => `NEW${String(i + 1).padStart(2, '0')}`);
    for (const code of codes) room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', kind: 'stock' })).id);
    await room.receive('MAIN', codes.map((item) => ({ item, quantity: 1, unit_cost: 10 })), { date: day(-9) });
    await room.closeThrough(day(-5));
    await room.remove('sys_job_run');
    expect((await room.closeAccounts(day(-5))).message).toBe(
      `The cost of these items is not worked out, because scheduled work is off: ${codes.slice(0, 10).join(', ')}. Ask an administrator to turn it on.\nAnd 2 more.\nAccounts were not closed through ${day(-5)}.`,
    );
    await room.valued();
    // An order from before costs were kept, in a currency that never got a rate.
    await room.exchange('EUR', 0.8, day(-60));
    const order = await room.confirmed('purchase', { with: 'HOLZ', currency: 'EUR', lines: [{ item: 'DESK', quantity: 1, price: 10 }] });
    await room.received({ with: 'HOLZ', date: day(-3), lines: [{ for: order.lines[0], quantity: 1 }] });
    for (const object of ['erp_purchase_order_cost', 'erp_value_ledger', 'erp_item_cost', 'sys_exchange_rate']) await room.remove(object);
    // The first run writes what came in, and the next one finds nothing new.
    await room.valued();
    await room.valued();
    await room.closeThrough(day(-2));
    expect((await room.closeAccounts(day(-2))).message).toMatch(/^These items came in for an order in another currency that has no exchange rate: DESK\. Enter the rate, and try again ten minutes later\./);
  });

  it('lists the drafts of the period, and adds nothing when the day is closed already', async () => {
    const [before, during, after] = await Promise.all([-20, -8, -3].map((on) => room.draftSalesBill({ bill_date: day(on), lines: [{ quantity: 1, price: 30 }] })));
    await room.closedThrough(day(-10));
    await room.closeThrough(day(-5));
    const closed = await room.closeAccounts(day(-5));
    expect(closed.data).toMatchObject({ closed: day(-5), sales_bills: [{ party: 'North', date: day(-8), amount: '30.00', currency: 'USD' }] });
    expect(closed.data).not.toHaveProperty('purchase_bills');
    expect((await room.closeAccounts(day(-5))).data).toEqual({ already: day(-5) });
    expect(await room.rows('erp_accounts_closing')).toHaveLength(2);
    for (const { id } of [before, during]) expect(await room.postBill({ id })).toMatchObject({ code: 'ACCOUNTS_CLOSED' });
    expect(await room.postBill(after)).toMatchObject({ ok: true });
  });

  it('refuses a payment, and the reversal of a payment and of a bill, on a day that is closed', async () => {
    const { draftPayment, paid, postPayment, reversePayment } = room.customersTill;
    const bill = await room.posted(await room.draftSalesBill({ bill_date: day(-8), lines: [{ quantity: 1, price: 30 }] }));
    const [draft, posted] = [await draftPayment({ date: day(-6), amount: 10 }), await paid({ date: day(-7), amount: 20 })];
    await room.closedThrough(day(-5));
    const refused = { ok: false, code: 'ACCOUNTS_CLOSED' };
    expect(await postPayment(draft.id)).toMatchObject(refused);
    expect(await reversePayment(posted.id, { payment_date: day(-5) })).toMatchObject(refused);
    expect(await room.reverseBill(bill, day(-5))).toMatchObject(refused);
    // Nothing of it was written, and the first open day is good for both reversals.
    expect(await room.rows('erp_customer_payment')).toHaveLength(2);
    expect(await reversePayment(posted.id, { payment_date: day(-4) })).toMatchObject({ ok: true });
    expect(await room.reverseBill(bill, day(-4))).toMatchObject({ ok: true });
  });

  it('counts what a work order gave back with what it used, and not with what stock movements brought back', async () => {
    const [MAIN, making] = [room.idOf('MAIN'), issueRoom(room)];
    try {
      await room.receive('MAIN', [{ item: 'SCREW', quantity: 100, unit_cost: 2 }], { date: day(-20) });
      const order = await room.create('production', 'erp_work_order', { product: room.idOf('DESK'), quantity: 10, material_warehouse: MAIN, product_warehouse: MAIN });
      await room.create('production', 'erp_work_order_operation', { work_order: order.id, operation_number: 10, name: 'Assemble' });
      await room.create('production', 'erp_work_order_material', { work_order: order.id, item: room.idOf('SCREW'), base_quantity: 4 });
      expect(await room.press('erp_work_order', 'erp_release_work_order', order.id, 'production')).toMatchObject({ ok: true });
      await making.issued(order.id, [{ item: 'SCREW', quantity: 30 }], { date: day(-9) });
      const back = await making.returned(order.id, [{ item: 'SCREW', quantity: 5 }], { date: day(-8) });
      await room.receive('MAIN', [{ item: 'SCREW', quantity: 3 }], { reason: 'brought_back', date: day(-8) });
      await room.closedThrough(day(-6));
      const expected = { start: 0, bought: 200, brought_back: 6, production: -50, end: 156 };
      expect((await room.months()).map(stock)).toEqual([expected]);
      expect(await making.reverse(back, 'manager', { issue_date: day(-4) })).not.toHaveProperty('code');
      await room.valued();
      expect(stock(await room.running())).toEqual({ start: 156, production: -10, end: 146 });
    } finally {
      for (const object of ['erp_material_issue_line', 'erp_material_issue', 'erp_work_order_material', 'erp_work_order_operation', 'erp_work_order']) await room.remove(object);
    }
  });

  it('material that came back from a work order at what it left at costs the month nothing, and after an update nothing is closed before the job has seen to it', async () => {
    const [MAIN, making] = [room.idOf('MAIN'), issueRoom(room)];
    try {
      const order = await room.create('production', 'erp_work_order', { product: room.idOf('DESK'), quantity: 10, material_warehouse: MAIN, product_warehouse: MAIN });
      await room.create('production', 'erp_work_order_operation', { work_order: order.id, operation_number: 10, name: 'Assemble' });
      await room.create('production', 'erp_work_order_material', { work_order: order.id, item: room.idOf('SCREW'), base_quantity: 4 });
      expect(await room.press('erp_work_order', 'erp_release_work_order', order.id, 'production')).toMatchObject({ ok: true });
      await room.receive('MAIN', [{ item: 'SCREW', quantity: 10, unit_cost: 2 }, { item: 'DESK', quantity: 1, unit_cost: 7 }], { date: day(-12) });
      await making.issued(order.id, [{ item: 'SCREW', quantity: 10 }], { date: day(-11) });
      await room.receive('MAIN', [{ item: 'SCREW', quantity: 10, unit_cost: 4 }], { date: day(-10) });
      await making.returned(order.id, [{ item: 'SCREW', quantity: 10 }], { date: day(-9) });
      await room.valued();
      await room.closeThrough(day(-6));
      // As an earlier version leaves its costs.
      for (const [, { id }] of await room.itemCosts()) await room.write('erp_item_cost', { id, orders_counted: null });
      expect(await room.closeAccounts(day(-6))).toMatchObject({ code: 'ACCOUNTS_NOT_CLOSED', message: expect.stringMatching(/^The cost of these items is still being worked out: SCREW\. Try again in \d+ minutes\.$/) });
      // Before the material came back there was nothing to put right.
      expect(await room.closeAccounts(day(-10))).toMatchObject({ ok: true });
      await room.valued();
      expect(await room.closeAccounts(day(-6))).toMatchObject({ ok: true });
      expect((await room.months()).map(stock)).toEqual([{ start: 0, bought: 67, production: -20, end: 47 }, { start: 47, production: 20, end: 67 }]);
    } finally {
      for (const object of ['erp_material_issue_line', 'erp_material_issue', 'erp_work_order_material', 'erp_work_order_operation', 'erp_work_order']) await room.remove(object);
    }
  });

  it('says of a product and of its other materials that no run of the day helps them, while an item that it is made from is left out', async () => {
    const [MAIN, making] = [room.idOf('MAIN'), issueRoom(room)];
    try {
      const order = await room.create('production', 'erp_work_order', { product: room.idOf('DESK'), quantity: 10, material_warehouse: MAIN, product_warehouse: MAIN });
      await room.create('production', 'erp_work_order_operation', { work_order: order.id, operation_number: 10, name: 'Assemble' });
      for (const item of ['SCREW', 'LEG']) await room.create('production', 'erp_work_order_material', { work_order: order.id, item: room.idOf(item), base_quantity: 1 });
      expect(await room.press('erp_work_order', 'erp_release_work_order', order.id, 'production')).toMatchObject({ ok: true });
      for (const item of ['SCREW', 'LEG', 'TOP']) await room.receive('MAIN', [{ item, quantity: 20, unit_cost: 2 }], { date: day(-12) });
      await making.issued(order.id, [{ item: 'SCREW', quantity: 10 }, { item: 'LEG', quantity: 10 }], { date: day(-11) });
      await room.valued();
      await room.closeThrough(day(-6));
      // Both materials have another value since, the job has valued LEG and not yet been at the order, and TOP has nothing to do with it.
      const costs = await room.itemCosts();
      const [cost] = await room.rows('erp_work_order_cost');
      await room.write('erp_work_order_cost', { id: cost.id, looked_at: null });
      await room.write('erp_item_cost', { id: costs.get('SCREW')!.id, valued_through: null });
      await room.write('erp_item_cost', { id: costs.get('LEG')!.id, orders_from: new Date().toISOString() });
      await room.write('erp_item_cost', { id: costs.get('TOP')!.id, valued_through: null });
      const refused = async () => (await room.closeAccounts(day(-6))).message!.replace(/in \d+ minutes/, 'in some minutes');
      expect(await refused()).toBe('The cost of these items is still being worked out: DESK, LEG, SCREW, TOP. Try again in some minutes.');
      await room.write('erp_item_cost', { id: costs.get('SCREW')!.id, runs_ended: 2 });
      expect(await refused()).toMatch(/being worked out: TOP\. Try again in some minutes\.[^]*could not be worked out: DESK, LEG, SCREW\. It is tried again every night\./);
    } finally {
      for (const object of ['erp_material_issue_line', 'erp_material_issue', 'erp_work_order_cost', 'erp_work_order_material', 'erp_work_order_operation', 'erp_work_order']) await room.remove(object);
    }
  });

  it('says it too of a product two levels above the item that is left out, when nothing is posted yet for the order between them', async () => {
    const [MAIN, making] = [room.idOf('MAIN'), issueRoom(room)];
    const order = async (product: string, items: string[]) => {
      const made = await room.create('production', 'erp_work_order', { product: room.idOf(product), quantity: 10, material_warehouse: MAIN, product_warehouse: MAIN });
      await room.create('production', 'erp_work_order_operation', { work_order: made.id, operation_number: 10, name: 'Assemble' });
      for (const item of items) await room.create('production', 'erp_work_order_material', { work_order: made.id, item: room.idOf(item), base_quantity: 1 });
      expect(await room.press('erp_work_order', 'erp_release_work_order', made.id, 'production')).toMatchObject({ ok: true });
      return made.id as string;
    };
    try {
      for (const item of ['SCREW', 'LEG', 'TOP']) await room.receive('MAIN', [{ item, quantity: 20, unit_cost: 2 }], { date: day(-12) });
      await room.valued();
      // TOP is made of SCREW by an order that has taken nothing yet, and DESK of TOP and LEG.
      await order('TOP', ['SCREW']);
      await making.issued(await order('DESK', ['TOP', 'LEG']), [{ item: 'TOP', quantity: 10 }, { item: 'LEG', quantity: 10 }], { date: day(-11) });
      await room.closeThrough(day(-6));
      const { id } = (await room.itemCosts()).get('SCREW')!;
      await room.write('erp_item_cost', { id, valued_through: null, runs_ended: 2 });
      // The run of the day works out neither order, and so it helps none of them.
      expect(await room.run()).toContain('The cost of SCREW was not worked out');
      expect((await room.rows('erp_work_order_cost')).filter(({ looked_at }) => looked_at)).toEqual([]);
      await room.write('erp_item_cost', { id, runs_ended: 2 });
      const refused = (await room.closeAccounts(day(-6))).message!;
      expect(refused).not.toContain('Try again in');
      expect(refused).toMatch(/could not be worked out: DESK, LEG, SCREW, TOP\. It is tried again every night\./);
    } finally {
      for (const object of ['erp_material_issue_line', 'erp_material_issue', 'erp_work_order_cost', 'erp_work_order_material', 'erp_work_order_operation', 'erp_work_order', 'erp_item_made_from']) await room.remove(object);
    }
  });

  it('waits for a work order that work was reported for in the period, though nothing moved, and not for work of the next month', async () => {
    const MAIN = room.idOf('MAIN');
    try {
      const order = await room.create('production', 'erp_work_order', { product: room.idOf('DESK'), quantity: 10, material_warehouse: MAIN, product_warehouse: MAIN });
      const [first] = [await room.create('production', 'erp_work_order_operation', { work_order: order.id, operation_number: 10, name: 'Assemble', reported: true }), await room.create('production', 'erp_work_order_operation', { work_order: order.id, operation_number: 20, name: 'Check', reported: true })];
      expect(await room.press('erp_work_order', 'erp_release_work_order', order.id, 'production')).toMatchObject({ ok: true });
      const reported = async (report_date: string) => {
        const { id } = await room.create('production', 'erp_production_report', { work_order: order.id, operation: first.id, good_quantity: 1, minutes: 10, report_date });
        expect(await room.press('erp_production_report', 'erp_post_production_report', id, 'production')).toMatchObject({ ok: true });
      };
      await reported(day(-3));
      await room.closeThrough(day(-6));
      expect(await room.closeAccounts(day(-6))).toMatchObject({ ok: true });
      await room.valued();
      await reported(day(-5));
      await reported(day(-2));
      await room.closeThrough(day(-4));
      expect(await room.closeAccounts(day(-4))).toMatchObject({ code: 'ACCOUNTS_NOT_CLOSED', message: expect.stringMatching(/^The cost of these items is still being worked out: DESK\. Try again in \d+ minutes\.$/) });
      await room.valued();
      expect(await room.closeAccounts(day(-4))).toMatchObject({ ok: true });
    } finally {
      for (const object of ['erp_production_report_cost', 'erp_production_report', 'erp_work_order_cost', 'erp_work_order_operation', 'erp_work_order']) await room.remove(object);
    }
  });

  it('goods that went back at what they had come in at: after an update nothing is closed before the job has seen to it', async () => {
    const bought = await room.bought(10, 100, -12);
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 200 }], { date: day(-11) });
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 10, unit_cost: 2 }], { date: day(-11) });
    await room.cameBack('purchase', bought.receipt, { ...room.some(bought.receipt, 2), date: day(-9) });
    await room.valued();
    await room.closeThrough(day(-6));
    // As an earlier version leaves its costs.
    const costs = [...(await room.itemCosts()).values()];
    expect(costs.map(({ returns_counted }) => returns_counted)).toEqual(costs.map(() => true));
    for (const { id } of costs) await room.write('erp_item_cost', { id, returns_counted: null });
    expect(await room.closeAccounts(day(-6))).toMatchObject({ code: 'ACCOUNTS_NOT_CLOSED', message: expect.stringMatching(/^The cost of these items is still being worked out: DESK\. Try again in \d+ minutes\.$/) });
    // Before they went back there was nothing to put right.
    expect(await room.closeAccounts(day(-10))).toMatchObject({ ok: true });
    await room.valued();
    expect(await room.closeAccounts(day(-6))).toMatchObject({ ok: true });
    expect((await room.months()).map(stock).at(-1)).toMatchObject({ sent_back: -200, end: 2820 });
  });

  it('and neither when only a receipt was reversed', async () => {
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 10, unit_cost: 2 }], { date: day(-12) });
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 20 }], { date: day(-12) });
    const wrong = await room.receive('MAIN', [{ item: 'SCREW', quantity: 10, unit_cost: 5 }], { date: day(-11) });
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', wrong.id, 'manager', { movement_date: day(-9) })).toMatchObject({ ok: true });
    await room.valued();
    await room.closeThrough(day(-6));
    for (const { id } of (await room.itemCosts()).values()) await room.write('erp_item_cost', { id, returns_counted: null });
    expect(await room.closeAccounts(day(-6))).toMatchObject({ code: 'ACCOUNTS_NOT_CLOSED', message: expect.stringMatching(/being worked out: SCREW\. Try/) });
    await room.valued();
    expect(await room.closeAccounts(day(-6))).toMatchObject({ ok: true });
  });

  it('delivered, not billed on a day: the lines behind the figure, and what came back and is still billed', async () => {
    const asked = async (on: number, more: object = {}) => {
      const answer = await room.call('accounts', 'POST', '/actions/erp_value_ledger/erp_delivered_not_billed_on', { params: { day: day(on), ...more } });
      expect(answer.ok, answer.message).toBe(true);
      return answer.data;
    };
    /** `[customer, item, quantity, amount]` of each line. */
    const lines = (some: Record<string, any>[] = []) => some.map(({ customer, item, quantity, amount }) => [customer, item, quantity, amount]);
    await room.receive('MAIN', [{ item: 'DESK', quantity: 30, unit_cost: 10 }], { date: day(-20) });
    const sale = await room.sold(10, { lines: [{ item: 'DESK', quantity: 10, price: 30 }] });
    const delivery = await room.delivered({ with: 'NORTH', date: day(-12), lines: [{ for: sale.line, quantity: 10 }] });
    await room.issue('MAIN', [{ item: 'DESK', quantity: 4 }], { reason: 'sale', customer: room.idOf('NORTH'), date: day(-11) });
    const bill = await room.draftSalesBill({ bill_date: day(-10), lines: [{ order_line: sale.line, quantity: 10, price: 30 }] });
    await room.posted(bill);
    await room.cameBack('sales', delivery, { ...room.some(delivery, 2, false), date: day(-8) });
    // A service that is not billed has no cost, and no line.
    const work = await room.sold(2, { lines: [{ item: 'ASSEMBLY', quantity: 2, unit: 'HUR', price: 50, warehouse: null }] });
    await room.delivered({ with: 'NORTH', warehouse: null, date: day(-12), lines: [{ for: work.line, quantity: 2 }] });
    await room.valued();
    expect(await asked(-13)).toMatchObject({ total: '0.00 USD', came_back: '0.00 USD', customers: [], goods: [] });
    const both = await asked(-11);
    expect([both.total, both.came_back, lines(both.goods), both.goods_back]).toEqual(['140.00 USD', '0.00 USD', [['NORTH', 'DESK', 4, '40.00'], ['NORTH', 'DESK', 10, '100.00']], undefined]);
    expect(both.customers).toEqual([{ customer: 'NORTH', amount: '140.00', came_back: '0.00', lines: 2 }]);
    expect(lines((await asked(-9)).goods)).toEqual([['NORTH', 'DESK', 4, '40.00']]);
    // Each by itself: what came back is not taken off.
    const now = await asked(-8);
    expect([now.total, now.came_back, lines(now.goods), lines(now.goods_back)]).toEqual(['40.00 USD', '20.00 USD', [['NORTH', 'DESK', 4, '40.00']], [['NORTH', 'DESK', 2, '20.00']]]);
    expect(now.goods_back[0]).toMatchObject({ document: (await room.rows('erp_sales_order', { id: sale.id }))[0].order_number, line: 1 });
    expect(await asked(-8, { customer: room.idOf('NORTH') })).toMatchObject({ total: now.total, came_back: now.came_back });
    const other = (await room.rows('erp_customer')).find(({ code }) => code !== 'NORTH')!;
    expect(await asked(-8, { customer: other.id })).toMatchObject({ total: '0.00 USD', came_back: '0.00 USD', goods: [] });

    // The button on a closing says the same of its day, and it is what the figures have.
    await room.closedThrough(day(-6));
    const [closing] = await room.rows('erp_accounts_closing');
    const answer = await room.press('erp_accounts_closing', 'erp_delivered_not_billed_at_closing', closing.id, 'accounts');
    expect(answer).toMatchObject({ ok: true, data: { day: day(-6), total: '40.00 USD', came_back: '20.00 USD', goods_back: now.goods_back } });
    expect(closing.figures.delivered_not_billed).toMatchObject({ at_cost: '40.00', came_back: '20.00' });
    // Nobody asks about a day that is still to come, or without the right to.
    const on = (by: Role, when: number) => room.call(by, 'POST', '/actions/erp_value_ledger/erp_delivered_not_billed_on', { params: { day: day(when) } });
    expect(await on('accounts', 2)).toMatchObject({ code: 'DATE_IN_FUTURE' });
    expect((await on('sales', -8)).ok).toBe(false);
  });

  it('counts goods that are billed with a later day while it reads', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 20, unit_cost: 10 }], { date: day(-20) });
    const sale = await room.sold(10, { lines: [{ item: 'DESK', quantity: 10, price: 30 }] });
    await room.delivered({ with: 'NORTH', date: day(-9), lines: [{ for: sale.line, quantity: 10 }] });
    const issue = await room.issue('MAIN', [{ item: 'DESK', quantity: 4 }], { reason: 'sale', customer: room.idOf('NORTH'), date: day(-9) });
    await room.create('masterData', 'erp_sales_price', { item: room.idOf('DESK'), currency: 'USD', unit: 'H87', valid_from: day(-30), price: 30 });
    await room.valued();
    const bills = { erp_sales_order_line: (await room.made(room.bill(sale)))[0], erp_stock_movement_line: (await room.made(room.billGoods(issue)))[0] };
    const [{ organization_id }] = await room.rows('erp_sales_order', { id: sale.id });
    const api = room.stack.kernel.getService<any>('objectql').createContext({ isSystem: true, tenantId: organization_id });
    // Each bill is posted just before the lines that are to bill are looked for: after what changed since the day was read.
    const left = new Map(Object.entries(bills));
    const beside = { object: (name: string) => {
      const real = api.object(name);
      return new Proxy(real, { get: (of, method) => (method !== 'find' ? (typeof of[method] === 'function' ? of[method].bind(of) : of[method]) : async (asked: any) => {
        const bill = JSON.stringify(asked.where).includes('to_bill_quantity') && left.get(name);
        if (bill && left.delete(name)) await room.posted(bill);
        return of.find(asked);
      }) });
    } };
    const on = { day: day(-6), today: T, currency: 'USD', organization: organization_id };
    expect(await deliveredNotBilled({ api: beside } as unknown as Ctx, on)).toEqual({ at_cost: 14_000n, came_back: 0n, at_price: 42_000n });
    expect(left.size).toBe(0);
    expect((await room.running()).delivered_not_billed.at_cost).toBe('0.00');
  });

  it('counts goods that are still to be replaced, though their order is closed while it reads', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 20, unit_cost: 10 }], { date: day(-20) });
    const sale = await room.sold(10, { lines: [{ item: 'DESK', quantity: 10, price: 30 }] });
    const delivery = await room.delivered({ with: 'NORTH', date: day(-12), lines: [{ for: sale.line, quantity: 10 }] });
    await room.posted(await room.draftSalesBill({ bill_date: day(-10), lines: [{ order_line: sale.line, quantity: 10, price: 30 }] }));
    await room.cameBack('sales', delivery, { ...room.some(delivery, 3, true), date: day(-8) });
    await room.valued();
    const [{ organization_id }] = await room.rows('erp_sales_order', { id: sale.id });
    const api = room.stack.kernel.getService<any>('objectql').createContext({ isSystem: true, tenantId: organization_id });
    // Closed as soon as what is to credit was looked for: from then on they are to credit, and no longer to be replaced.
    let closed = false;
    const beside = { object: (name: string) => {
      const real = api.object(name);
      return new Proxy(real, { get: (of, method) => (method !== 'find' ? (typeof of[method] === 'function' ? of[method].bind(of) : of[method]) : async (asked: any) => {
        const found = await of.find(asked);
        if (!closed && name === 'erp_sales_order_line' && JSON.stringify(asked.where).includes('to_credit_quantity')) {
          closed = true;
          expect(await room.press('erp_sales_order', 'erp_close_sales_order', sale.id, 'sales')).toMatchObject({ ok: true });
        }
        return found;
      }) });
    } };
    expect(await deliveredNotBilled({ api: beside } as unknown as Ctx, { day: day(-6), today: T, currency: 'USD', organization: organization_id })).toEqual({ at_cost: 0n, came_back: 3_000n, at_price: 0n });
    expect(closed).toBe(true);
    expect((await room.running()).delivered_not_billed.came_back).toBe('30.00');
  });

  it('knows a delivery that was not billed at its end, though it was reversed since', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 10 }], { date: day(-20) });
    const sale = await room.sold(10);
    const delivery = await room.delivered({ with: 'NORTH', date: day(-9), lines: [{ for: sale.line, quantity: 4 }] });
    expect(await room.reverseGoods('sales', delivery, { delivery_date: day(-3) })).toMatchObject({ ok: true });
    await room.closedThrough(day(-6));
    expect((await room.months())[0].delivered_not_billed.at_cost).toBe('40.00');
    expect((await room.running()).delivered_not_billed.at_cost).toBe('0.00');
  });

  it('counts goods once that were billed in part since its end', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 20, unit_cost: 10 }], { date: day(-20) });
    const sale = await room.sold(10, { lines: [{ item: 'DESK', quantity: 10, price: 30 }] });
    await room.delivered({ with: 'NORTH', date: day(-9), lines: [{ for: sale.line, quantity: 10 }] });
    const [draft] = await room.made(room.bill(sale));
    expect(await room.editBill(draft, { bill_date: day(-3) })).toMatchObject({ ok: true });
    await room.editBillLine((await room.billLines(draft))[0].id, { quantity: 4 });
    await room.posted(draft);
    // And without an order.
    await room.create('masterData', 'erp_sales_price', { item: room.idOf('DESK'), currency: 'USD', unit: 'H87', valid_from: day(-30), price: 30 });
    const issue = await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }], { reason: 'sale', customer: room.idOf('NORTH'), date: day(-9) });
    const [other] = await room.made(room.billGoods(issue));
    expect(await room.editBill(other, { bill_date: day(-3) })).toMatchObject({ ok: true });
    await room.editBillLine((await room.billLines(other))[0].id, { quantity: 4 });
    await room.posted(other);
    await room.closedThrough(day(-6));
    expect((await room.months())[0].delivered_not_billed).toEqual({ at_cost: '200.00', came_back: '0.00', at_price: '600.00' });
    expect((await room.running()).delivered_not_billed).toEqual({ at_cost: '120.00', came_back: '0.00', at_price: '360.00' });
  });

  it('knows what was billed and not here at its end, though it has come by now', async () => {
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 12 }] });
    await room.billed(-9, [{ order_line: order.lines[0], quantity: 10, price: 12 }]);
    await room.received({ with: 'MILL', date: day(-5), lines: [{ for: order.lines[0], quantity: 10 }] });
    // Without an order: the goods are entered with a later day than the bill that names them.
    const movement = await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 8 }], { reason: 'purchase', supplier: room.idOf('MILL'), date: day(-5) });
    const [{ id: movement_line }] = await room.rows('erp_stock_movement_line', { stock_movement: movement.id });
    await room.billed(-9, [{ movement_line, quantity: 10, price: 8 }]);
    await room.closedThrough(day(-7));
    expect((await room.months())[0]).toMatchObject({ billed_not_here: '200.00', received_not_billed: '0.00', suppliers: { billed: '200.00' } });
    expect(await room.running()).toMatchObject({ billed_not_here: '0.00', received_not_billed: '0.00' });
  });

  it('knows what had left without an order and was not billed at its end, though it was reversed since', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 10 }], { date: day(-20) });
    const issue = await room.issue('MAIN', [{ item: 'DESK', quantity: 4 }], { reason: 'sale', customer: room.idOf('NORTH'), date: day(-9) });
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', issue.id, 'manager', { movement_date: day(-3) })).toMatchObject({ ok: true });
    await room.closedThrough(day(-6));
    expect((await room.months())[0].delivered_not_billed.at_cost).toBe('40.00');
    expect((await room.running()).delivered_not_billed.at_cost).toBe('0.00');
  });

  it('says so where the start is not what the closing before had at its end', async () => {
    await month();
    await room.closedThrough(day(-4));
    // What was posted in the same instant as the closing is let through: the design accepts it.
    const [row] = await room.rows('erp_value_ledger', { expected: false });
    await room.stack.seed('erp_value_ledger', [{ ...Object.fromEntries(Object.entries(row).filter(([name]) => !['id', 'created_at', 'updated_at', 'created_by', 'updated_by'].includes(name))), amount: 7 }]);
    const { data } = await room.act('erp_running_month', {}, 'accounts');
    expect(data).toMatchObject({ period: `From ${day(-3)} through ${T}, in USD`, start_differs: 'It was 530.00 at the end of the closing before, and is 537.00 now.' });
    expect(data.stock).toEqual([{ what: 'Stock at the start', amount: '537.00' }, { what: 'Stock at the end', amount: '537.00' }]);
  });

  it('shows what a closing has kept, and a reopening has nothing to show', async () => {
    const { sale } = await month();
    await room.posted((await room.made(room.bill(sale)))[0]);
    await room.closedThrough(day(-4));
    await room.closeAccounts(day(-6));
    const show = async (reopens: boolean) => {
      const closings = await room.rows('erp_accounts_closing');
      return room.press('erp_accounts_closing', 'erp_month_of_closing', closings.find((closing) => Boolean(closing.reopens) === reopens)!.id, 'accounts');
    };
    const { data } = await show(false);
    expect(data).toMatchObject({
      period: `From the first document through ${day(-4)}, in USD`,
      goods: [{ what: 'Received, not billed', amount: '400.00' }, { what: 'Billed, not here', amount: '0.00' }, { what: 'Outside work received, not billed', amount: '0.00' }, { what: 'Outside work billed, not received', amount: '0.00' }, { what: 'Delivered, not billed, at cost', amount: '424.00' }, { what: 'Came back, still billed, at cost', amount: '0.00' }, { what: 'Delivered, not billed, at price', amount: '720.00' }],
      billed: [{ what: 'Billed, less credits', customers: '0.00', suppliers: '660.00' }],
    });
    expect(data.stock.map(({ what }: { what: string }) => what)).toEqual(['Stock at the start', 'Bought', 'Sold, less what came back', 'Scrap', 'Stock at the end']);
    for (const list of ['taxes', 'money', 'written_off']) expect(data).not.toHaveProperty(list);
    expect(await show(true)).toMatchObject({ code: 'REOPENING_WITHOUT_FIGURES' });
  });
});
