import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { costsOffice } from '../../costs/costs-office';
import { issueRoom } from '../../making/issues/issues';
import { openJournals, type JournalOffice } from './journal-acts';

/** The cost journal: rule 91 of docs/stages/03/design.md. The random stories hold it against the second calculation. */
describe('The cost journal', () => {
  let room: JournalOffice;
  beforeAll(async () => {
    room = await openJournals();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());

  /** What the lines of all bills of suppliers and all journals of these exports come to, by account. */
  const booked = async (...ids: string[]) => {
    const sums: Record<string, number> = {};
    const add = (account: string, amount: number) => {
      sums[account] = Math.round(((sums[account] ?? 0) + amount) * 100) / 100;
    };
    for (const id of ids) {
      for (const { lines } of await room.journals(id)) {
        expect(Math.round(Object.values(lines).reduce((sum, amount) => sum + amount * 100, 0))).toBe(0);
        for (const [account, amount] of Object.entries(lines)) add(account, amount);
      }
      for (const { kind, account, amount } of await room.sheet(id, 'purchase_bill_lines')) add(account, kind === 'credit' ? -Number(amount) : Number(amount));
    }
    return sums;
  };
  const linesOf = async (id: string) => (await room.journals(id)).map(({ lines }) => lines);

  /** The month of EX-03-73: 10 DESK for an order at 100.00, 4 delivered, 1 scrapped, and MILL bills 6 at 110.00. */
  const month = async () => {
    const order = await room.bought(10, 100, -10);
    const sale = await room.sold(10, { lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
    await room.delivered({ with: 'NORTH', date: day(-8), lines: [{ for: sale.line, quantity: 4 }] });
    await room.issue('MAIN', [{ item: 'DESK', quantity: 1 }], { reason: 'scrap', date: day(-7) });
    await room.billed(-6, [{ order_line: order.line, item: room.idOf('DESK'), quantity: 6, price: 110 }]);
    return order;
  };

  it('EX-03-79 the cost journal, and EX-03-103 a month closed again', async () => {
    const order = await month();
    await room.closedThrough(day(-4));
    const first = await room.exported();
    expect(await linesOf(first)).toEqual([{ stock: 530, scrap: 106, 'received, not billed': -400, 'cost of goods': -236 }]);
    expect((await booked(first))['cost of goods']).toBe(424);

    expect(await room.closeAccounts(day(-7))).toMatchObject({ ok: true });
    await room.billed(-6, [{ order_line: order.line, item: room.idOf('DESK'), quantity: 4, price: 100 }]);
    await room.closedThrough(day(-4));
    const second = await room.exported();
    expect(await linesOf(second)).toEqual([{ 'received, not billed': 400, 'cost of goods': -400 }]);
    expect((await booked(first, second))['cost of goods']).toBe(424);
  });

  it('EX-03-108 freight in the journal', async () => {
    const receipt = await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 100 }], { reason: 'purchase', supplier: room.idOf('MILL'), date: day(-9) });
    const [line] = await room.rows('erp_stock_movement_line', { stock_movement: receipt.id });
    await room.billed(-8, [{ movement_line: line.id, item: room.idOf('DESK'), quantity: 10, price: 100 }]);
    const freight = await room.billed(-8, [{ price: 50 }]);
    await room.costEntry({ kind: 'added_cost', entry_date: day(-7), spread: 'by_value', purchase_bill_line: freight.lines[0], amount: 50 }, [{ movement_line: line.id }]);
    await room.closedThrough(day(-4));
    const id = await room.exported();
    expect(await linesOf(id)).toEqual([{ stock: 1050, freight: -50, 'cost of goods': -1000 }]);
    expect(await booked(id)).toMatchObject({ freight: 0, 'cost of goods': 0 });
  });

  it('EX-03-111 bought and sold without a name', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 100 }], { reason: 'purchase', date: day(-9) });
    await room.issue('MAIN', [{ item: 'DESK', quantity: 3 }], { reason: 'sale', date: day(-8) });
    await room.closedThrough(day(-4));
    expect(await linesOf(await room.exported())).toEqual([{ stock: 700, 'cost of goods': -700 }]);
  });

  it('EX-03-112 samples that come back', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 15, unit_cost: 115 }], { reason: 'opening_stock', date: day(-49) });
    await room.issue('MAIN', [{ item: 'DESK', quantity: 5 }], { reason: 'sample', date: day(-48) });
    await room.closedThrough(day(-40));
    await room.receive('MAIN', [{ item: 'DESK', quantity: 2 }], { reason: 'brought_back', date: day(-20) });
    await room.closedThrough(day(-10));
    // Both months go out in one export, the earlier one first.
    expect(await room.journals(await room.exported())).toEqual([
      { day: day(-40), lines: { stock: 1150, samples: 575, 'opening stock': -1725 } }, { day: day(-10), lines: { stock: 230, 'own use': -230 } },
    ]);
  });

  it('EX-03-131 reopened to the middle of a month', async () => {
    const on = (date: string) => Math.round((Date.parse(date) - Date.parse(day(0))) / 86_400_000);
    // The latest January and February that are over.
    const year = day(0) > `${day(0).slice(0, 4)}-03-05` ? day(0).slice(0, 4) : String(Number(day(0).slice(0, 4)) - 1);
    const january = (date: number) => `${year}-01-${String(date).padStart(2, '0')}`;
    const february = (date: number) => `${year}-02-${String(date).padStart(2, '0')}`;
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
    await room.received({ with: 'MILL', date: january(5), lines: [{ for: order.lines[0], quantity: 10 }] });
    const sale = await room.sold(10, { lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
    const delivered = (quantity: number, date: string) => room.delivered({ with: 'NORTH', date, lines: [{ for: sale.line, quantity }] });
    await delivered(4, january(7));
    await room.issue('MAIN', [{ item: 'DESK', quantity: 1 }], { reason: 'scrap', date: january(8) });
    await room.billed(on(january(9)), [{ order_line: order.lines[0], item: room.idOf('DESK'), quantity: 6, price: 110 }]);
    await delivered(2, january(18));
    await delivered(1, february(9));
    await room.closedThrough(january(31));
    await room.closedThrough(february(28));
    const first = await room.exported();
    expect(await room.journals(first)).toEqual([
      { day: january(31), lines: { stock: 318, scrap: 106, 'received, not billed': -400, 'cost of goods': -24 } }, { day: february(28), lines: { stock: -106, 'cost of goods': 106 } },
    ]);
    const [before] = await room.months();

    expect(await room.closeAccounts(january(15))).toMatchObject({ ok: true });
    await room.billed(on(january(20)), [{ order_line: order.lines[0], item: room.idOf('DESK'), quantity: 4, price: 105 }]);
    await room.closedThrough(january(31));
    const second = await room.exported();
    expect(await linesOf(second)).toEqual([{ stock: 6, scrap: 2, 'received, not billed': 400, 'cost of goods': -408 }]);
    await room.closedThrough(february(28));
    const third = await room.exported();
    expect(await linesOf(third)).toEqual([{ stock: -2, 'cost of goods': 2 }]);
    expect((await booked(first, second, third))['cost of goods']).toBe(756);
    expect(Number(before.stock.end)).toBe(318);
  });

  it('EX-03-201 two months are closed, and one is exported', async () => {
    // The three closings are of T−60, T−40 and T−20.
    const receipt = await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 100 }], { reason: 'purchase', supplier: room.idOf('MILL'), date: day(-80) });
    const [line] = await room.rows('erp_stock_movement_line', { stock_movement: receipt.id });
    await room.billed(-80, [{ movement_line: line.id, item: room.idOf('DESK'), quantity: 10, price: 100 }]);
    const sale = await room.sold(10, { lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
    await room.delivered({ with: 'NORTH', date: day(-65), lines: [{ for: sale.line, quantity: 4 }] });
    await room.delivered({ with: 'NORTH', date: day(-50), lines: [{ for: sale.line, quantity: 3 }] });
    for (const on of [-60, -40, -20]) await room.closedThrough(day(on));
    const closings = (await room.rows('erp_accounts_closing')).sort((a, b) => String(a.closed_through).localeCompare(String(b.closed_through))).map(({ id }) => id);

    const first = await room.exported(day(-60));
    expect(await room.journals(first)).toEqual([{ day: day(-60), lines: { stock: 600, 'cost of goods': -600 } }]);
    const second = await room.exported(day(-40));
    expect(await room.journals(second)).toEqual([{ day: day(-40), lines: { stock: -300, 'cost of goods': 300 } }]);
    expect(await booked(first)).toMatchObject({ 'cost of goods': 400 });
    expect(await booked(first, second)).toMatchObject({ 'cost of goods': 700 });
    const third = await room.make(day(-20));
    expect(third).toMatchObject({ ok: true, data: { status: 'made', outcome: 'empty' } });
    expect(await Promise.all([first, second, third.data.id].map(async (id) => (await room.rows('erp_accounting_export', { id }))[0].closings))).toEqual(closings.map((id) => [id]));
    expect(await room.make(day(1))).toMatchObject({ ok: false, code: 'DATE_IN_FUTURE' });
  });

  it('is not made of a closing that was reopened and not closed again', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 100 }], { reason: 'opening_stock', date: day(-30) });
    await room.closedThrough(day(-20));
    expect(await room.closeAccounts(day(-25))).toMatchObject({ ok: true });
    expect(await room.journals(await room.exported())).toEqual([]);
    // The day is closed again, by the closing of a later one.
    await room.closedThrough(day(-10));
    expect(await room.journals(await room.exported())).toEqual([{ day: day(-10), lines: { stock: 1000, 'opening stock': -1000 } }]);
  });

  it('names the account that Settings and the category have when it is made', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 100 }], { reason: 'opening_stock', date: day(-30) });
    await room.closedThrough(day(-20));
    expect(await linesOf(await room.exported())).toEqual([{ stock: 1000, 'opening stock': -1000 }]);
    await room.receive('MAIN', [{ item: 'DESK', quantity: 1, unit_cost: 100 }], { reason: 'opening_stock', date: day(-15) });
    await room.closedThrough(day(-10));
    // What went to the old account stays there, and only what changed goes to the new one.
    await room.settings({ stock_account: 'inventory', opening_stock_account: null });
    expect(await linesOf(await room.exported())).toEqual([{ inventory: 100, opening_stock: -100 }]);
  });

  it('counts the tax that is a cost to what a supplier credited for goods sent back without their receipt', async () => {
    const { id: tax_rate } = await room.create('accountsManager', 'erp_tax_rate', { name: 'Duty', percentage: 10, counts_as_cost: true });
    const order = await room.bought(10, 100, -10);
    const bill = await room.billed(-9, [{ order_line: order.line, item: room.idOf('DESK'), quantity: 10, price: 100, tax_rate }]);
    await room.issue('MAIN', [{ item: 'DESK', quantity: 2 }], { reason: 'returned_to_supplier', supplier: room.idOf('MILL'), date: day(-8) });
    await room.credited(-7, [{ credited_line: bill.lines[0], price: 200, price_only: true, for_goods_sent_back: true }]);
    await room.closedThrough(day(-4));
    const id = await room.exported();
    // They left at 220.00, and 200.00 and 20.00 were credited.
    expect(await linesOf(id)).toEqual([{ stock: 880, 'cost of goods': -880 }]);
    expect((await booked(id))['cost of goods']).toBe(0);
  });

  it.each([false, true])('a credit with a quantity takes goods off the bill, also when somebody wrote the mark for goods sent back on it: %s', async (for_goods_sent_back) => {
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
    await room.received({ with: 'MILL', date: day(-10), lines: [{ for: order.lines[0], quantity: 8 }] });
    const bill = await room.billed(-9, [{ order_line: order.lines[0], quantity: 10, price: 103 }]);
    const credit = await room.credited(-7, [{ credited_line: bill.lines[0], quantity: 2 }]);
    await room.credited(-6, [{ credited_line: bill.lines[0], price: 1, price_only: true }]);
    await room.write('erp_purchase_bill_line', { id: credit.lines[0], for_goods_sent_back });
    await room.closedThrough(day(-4));
    expect(await linesOf(await room.exported())).toEqual([{ stock: 823, 'cost of goods': -823 }]);
  });

  it('does not count a credit for a service that was marked for goods sent back before HotERP took the mark off', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 100 }], { reason: 'opening_stock', date: day(-10) });
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'ASSEMBLY', quantity: 1, price: 40 }] });
    const bill = await room.billed(-9, [{ order_line: order.lines[0], quantity: 1, price: 40 }]);
    const credit = await room.credited(-7, [{ credited_line: bill.lines[0], price: 40, price_only: true }]);
    await room.write('erp_purchase_bill_line', { id: credit.lines[0], for_goods_sent_back: true });
    await room.closedThrough(day(-4));
    expect(await linesOf(await room.exported())).toEqual([{ stock: 1000, 'opening stock': -1000 }]);
  });

  it('says what the exchange rate made of a credit for goods sent back, and takes it back with its reversal', async () => {
    const { id: tax_rate } = await room.create('accountsManager', 'erp_tax_rate', { name: 'Duty abroad', percentage: 10, counts_as_cost: true });
    await room.exchange('EUR', 0.8, day(-30));
    await room.exchange('EUR', 0.9, day(-7));
    const abroad = { with: 'HOLZ', currency: 'EUR' };
    const order = await room.confirmed('purchase', { ...abroad, lines: [{ item: 'DESK', quantity: 10, price: 50, tax_rate }] });
    const receipt = await room.received({ with: 'HOLZ', date: day(-10), lines: [{ for: order.lines[0], quantity: 10 }] });
    const bill = await room.billed(-9, [{ order_line: order.lines[0], item: room.idOf('DESK'), quantity: 10, price: 50, tax_rate }], abroad);
    await room.cameBack('purchase', receipt, { ...room.some(receipt, 4), date: day(-8) });
    const credit = await room.credited(-7, [{ credited_line: bill.lines[0], order_line: order.lines[0], item: room.idOf('DESK'), quantity: 4, price: 50, tax_rate }], abroad);
    await room.closedThrough(day(-5));
    // 550.00 EUR were 687.50, of which 275.00 left again, and 220.00 EUR at 0.9 are 244.44.
    expect(await linesOf(await room.exported())).toEqual([{ stock: 412.5, exchange_rates: 30.56, 'cost of goods': -443.06 }]);
    await room.billReversed(credit, -4);
    await room.closedThrough(day(-2));
    expect(await linesOf(await room.exported())).toEqual([{ 'billed, not here': 275, exchange_rates: -30.56, 'cost of goods': -244.44 }]);
  });

  it('EX-03-130 found without a count', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 10 }], { reason: 'opening_stock', date: day(-20) });
    await room.closedThrough(day(-15));
    await room.exported();
    await room.receive('MAIN', [{ item: 'DESK', quantity: 2 }], { reason: 'found', date: day(-10) });
    await room.closedThrough(day(-5));
    expect(await linesOf(await room.exported())).toEqual([{ stock: 20, 'count differences': -20 }]);
  });

  /** 10 DESK without an order at 100.00, received and billed. */
  const unordered = async (on: number) => {
    const receipt = await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 100 }], { reason: 'purchase', supplier: room.idOf('MILL'), date: day(on) });
    const [line] = await room.rows('erp_stock_movement_line', { stock_movement: receipt.id });
    await room.billed(on, [{ movement_line: line.id, item: room.idOf('DESK'), quantity: 10, price: 100 }]);
    return line.id as string;
  };

  it('EX-03-190 freight taken back in the next month', async () => {
    const movement_line = await unordered(-20);
    const freight = await room.billed(-19, [{ price: 50 }]);
    const entry = await room.costEntry({ kind: 'added_cost', entry_date: day(-18), spread: 'by_value', purchase_bill_line: freight.lines[0], amount: 50 }, [{ movement_line }]);
    await room.closedThrough(day(-15));
    expect(await costsOffice(room).reverseEntry({ id: entry }, day(-10))).toMatchObject({ ok: true });
    await room.closedThrough(day(-5));
    expect(await room.journals(await room.exported())).toEqual([
      { day: day(-15), lines: { stock: 1050, freight: -50, 'cost of goods': -1000 } }, { day: day(-5), lines: { stock: -50, freight: 50 } },
    ]);
  });

  it('EX-03-192 freight that is billed before the goods are here', async () => {
    const freight = await room.billed(-20, [{ price: 50 }]);
    const movement_line = await unordered(-10);
    await room.costEntry({ kind: 'added_cost', entry_date: day(-20), spread: 'by_value', purchase_bill_line: freight.lines[0], amount: 50 }, [{ movement_line }]);
    await room.closedThrough(day(-15));
    const first = await room.exported(day(-15));
    expect([await room.journals(first), await booked(first)]).toEqual([[], { freight: 50 }]);
    await room.closedThrough(day(-5));
    const second = await room.exported();
    expect(await linesOf(second)).toEqual([{ stock: 1050, freight: -50, 'cost of goods': -1000 }]);
    expect((await booked(first, second)).freight).toBe(0);
  });

  it('says what a credit left on a line with nothing billed any more', async () => {
    const first = await room.bought(10, 100, -10);
    const bill = await room.billed(-9, [{ order_line: first.line, item: room.idOf('DESK'), quantity: 10, price: 100 }]);
    await room.cameBack('purchase', first.receipt, { ...room.some(first.receipt, 10), date: day(-8) });
    // MILL takes 50.00 off for the trouble.
    await room.credited(-7, [{ credited_line: bill.lines[0], order_line: first.line, quantity: 10, amount: 950 }]);
    await room.closedThrough(day(-4));
    const id = await room.exported();
    expect(await linesOf(id)).toEqual([{ credited_short: 50, 'cost of goods': -50 }]);
    expect((await booked(id))['cost of goods']).toBe(0);
  });

  it('says what goods sent back left at, less what they had come in at', async () => {
    const first = await room.bought(10, 100, -10);
    await room.bought(10, 200, -9);
    const bill = await room.billed(-9, [{ order_line: first.line, item: room.idOf('DESK'), quantity: 10, price: 100 }]);
    // 20 are worth 3,000.00, so 2 of the first leave at 300.00 and had come in at 200.00.
    await room.cameBack('purchase', first.receipt, { ...room.some(first.receipt, 2), date: day(-8) });
    await room.credited(-7, [{ credited_line: bill.lines[0], order_line: first.line, item: room.idOf('DESK'), quantity: 2, price: 100 }]);
    await room.closedThrough(day(-4));
    const id = await room.exported();
    expect(await linesOf(id)).toEqual([{ stock: 2700, 'received, not billed': -2000, sent_back: 100, 'cost of goods': -800 }]);
    expect((await booked(id))['cost of goods']).toBe(0);
  });

  it('counts a bill that was reversed on the last day as not billed', async () => {
    const order = await room.bought(10, 100, -10);
    const bill = await room.billed(-9, [{ order_line: order.line, item: room.idOf('DESK'), quantity: 10, price: 100 }]);
    await room.billReversed(bill, -4);
    await room.closedThrough(day(-4));
    const id = await room.exported();
    expect(await linesOf(id)).toEqual([{ stock: 1000, 'received, not billed': -1000 }]);
  });

  it('has what a work order gave back with what it used', async () => {
    const [MAIN, making] = [room.idOf('MAIN'), issueRoom(room)];
    try {
      await room.receive('MAIN', [{ item: 'SCREW', quantity: 100, unit_cost: 2 }], { reason: 'opening_stock', date: day(-20) });
      const order = await room.create('production', 'erp_work_order', { product: room.idOf('DESK'), quantity: 10, material_warehouse: MAIN, product_warehouse: MAIN });
      await room.create('production', 'erp_work_order_operation', { work_order: order.id, operation_number: 10, name: 'Assemble' });
      await room.create('production', 'erp_work_order_material', { work_order: order.id, item: room.idOf('SCREW'), base_quantity: 4 });
      expect(await room.press('erp_work_order', 'erp_release_work_order', order.id, 'production')).toMatchObject({ ok: true });
      await making.issued(order.id, [{ item: 'SCREW', quantity: 30 }], { date: day(-9) });
      await making.returned(order.id, [{ item: 'SCREW', quantity: 5 }], { date: day(-8) });
      await room.receive('MAIN', [{ item: 'SCREW', quantity: 3 }], { reason: 'brought_back', date: day(-8) });
      await room.closedThrough(day(-6));
      // 25 were used, and the 3 lower what the company used itself.
      expect(await linesOf(await room.exported())).toEqual([{ stock: 156, production: 50, 'own use': -6, 'opening stock': -200 }]);
    } finally {
      for (const object of ['erp_material_issue_line', 'erp_material_issue', 'erp_work_order_material', 'erp_work_order_operation', 'erp_work_order']) await room.remove(object);
    }
  });

  it('does not count what an export had that was taken back, while its files are still being deleted', async () => {
    await month();
    await room.closedThrough(day(-4));
    const first = await room.exported();
    const made = await room.journals(first);
    const engine = room.stack.kernel.getService<any>('objectql');
    const system = { context: { isSystem: true } };
    for (const object of ['erp_sales_bill', 'erp_purchase_bill']) for (const { id } of await room.rows(object, { accounting_export: first })) await engine.update(object, { id, accounting_export: null }, system);
    await engine.update('erp_accounting_export', { id: first, status: 'taken_back', clearing: true, closings: null }, system);
    expect(await room.journals(first)).toEqual(made);
    expect(await room.journals(await room.exported())).toEqual(made);
  });

  it('is made again after Take Back, and belongs to one export', async () => {
    await month();
    await room.closedThrough(day(-4));
    const first = await room.exported();
    const made = await room.journals(first);
    const second = await room.exported();
    expect(await room.journals(second)).toEqual([]);
    await room.takenBack(second);
    await room.takenBack(first);
    expect(await room.journals(first)).toEqual([]);
    expect((await room.rows('erp_accounting_export')).every(({ closings }) => !closings?.length)).toBe(true);
    const third = await room.exported();
    expect(await room.journals(third)).toEqual(made);
    const [{ closings }] = await room.rows('erp_accounting_export', { id: third });
    expect(closings).toEqual((await room.rows('erp_accounts_closing')).map(({ id }) => id));
  });
});
