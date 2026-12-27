import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { openBillingFromSuppliers, type BillingFromSuppliers } from './supplier-acts';

/** How much a supplier may bill, and a paper that is there already: rules 69 and 71 of docs/stages/03/design.md. */
describe('What a supplier may bill', () => {
  let office: BillingFromSuppliers;
  beforeAll(async () => {
    office = await openBillingFromSuppliers();
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());
  afterEach(async () => {
    await office.billsAddUp();
    await office.ordersAddUp();
    await mayExceed(0);
  });

  const NEEDS_ACCEPTANCE = { status: 409, code: 'DIFFERENCE_NOT_ACCEPTED' };
  const NOT_POSTED = { status: 409, code: 'BILL_NOT_POSTED' };
  const POSTED = { ok: true };
  /** 100 DESK of MILL at 11.80, of which so many came. */
  const desks = async (came: number) => {
    const order = await office.bought({ lines: [{ item: 'DESK', quantity: 100, price: 11.8 }] });
    const receipt = came ? await office.came(order.lines[0], came) : undefined;
    return { ...order, line: order.lines[0], receipt: receipt! };
  };
  const paperFor = async (line: string, quantity: number) => office.withPaper(await office.draftPurchaseBill({ lines: [{ order_line: line, quantity, price: 11.8 }] }));
  const mayExceed = async (may_exceed_percent: number) =>
    expect(await office.call('masterData', 'PATCH', `/data/erp_item/${office.idOf('DESK')}`, { may_exceed_percent })).toMatchObject({ ok: true });

  describe('EX-03-210 billed for what will not come', () => {
    it('an order that was closed short: 40 too many', async () => {
      const order = await desks(60);
      await office.did('purchase', 'close', order);
      const bill = await paperFor(order.line, 100);
      const answer = await office.postBill(bill);
      expect(answer).toMatchObject(NEEDS_ACCEPTANCE);
      expect(answer.message).toContain('Line 1: 100 DESK would be billed, and at most 60 are here or still to come.');
      expect(await office.accept(bill)).toMatchObject({ ok: true });
      expect(Object.values((await office.head(bill)).accepted_differences)).toEqual([String(40 * 100_000)]);
      expect(await office.postBill(bill)).toMatchObject(POSTED);
      expect(await office.owed()).toBe(1180);
      expect(await office.progress(order.line)).toEqual({ billed: 100, to_bill: 0, not_here: 40 });
    });

    it('what came of it needs nobody', async () => {
      const order = await desks(60);
      await office.did('purchase', 'close', order);
      expect(await office.postBill(await paperFor(order.line, 60))).toMatchObject(POSTED);
      expect(await office.owed()).toBe(708);
    });

    it('nor does all of it while the rest is still to come, and the bill stays when the order is closed', async () => {
      const order = await desks(60);
      const bill = await paperFor(order.line, 100);
      expect(await office.postBill(bill)).toMatchObject(POSTED);
      await office.did('purchase', 'close', order);
      expect(await office.head(bill)).toMatchObject({ status: 'posted' });
      expect(await office.progress(order.line)).toEqual({ billed: 100, to_bill: 0, not_here: 40 });
      expect(await office.owed()).toBe(1180);
    });

    it('what was accepted before the order was closed is too little afterwards', async () => {
      const order = await desks(60);
      const bill = await paperFor(order.line, 101);
      expect(await office.accept(bill)).toMatchObject({ ok: true });
      await office.did('purchase', 'close', order);
      expect(await office.postBill(bill)).toMatchObject(NEEDS_ACCEPTANCE);
    });
  });

  describe('EX-03-211 billed for what went back', () => {
    it('without a replacement: 98, and one more is too many', async () => {
      const order = await desks(100);
      await office.cameBack('purchase', order.receipt, office.some(order.receipt, 2));
      const bill = await paperFor(order.line, 98);
      expect(await office.postBill(bill)).toMatchObject(POSTED);
      expect(await office.sums(bill)).toEqual([1156.4, 0, 1156.4]);
      const answer = await office.postBill(await paperFor(order.line, 1));
      expect(answer).toMatchObject(NEEDS_ACCEPTANCE);
      expect(answer.message).toMatch(/\b99 DESK\b.*\b98\b/);
    });

    it('with a replacement that is still to come: 100', async () => {
      const order = await desks(100);
      await office.cameBack('purchase', order.receipt, office.some(order.receipt, 2, true));
      expect(await office.postBill(await paperFor(order.line, 100))).toMatchObject(POSTED);
    });

    it('billed before they went back: the bill stays', async () => {
      const order = await desks(100);
      const bill = await paperFor(order.line, 100);
      expect(await office.postBill(bill)).toMatchObject(POSTED);
      await office.cameBack('purchase', order.receipt, office.some(order.receipt, 2));
      expect(await office.head(bill)).toMatchObject({ status: 'posted' });
      expect(await office.progress(order.line)).toEqual({ billed: 100, to_bill: 0, not_here: 2 });
    });

    it('more than was ordered counts once it has come', async () => {
      await mayExceed(10);
      const order = await desks(0);
      const bill = await paperFor(order.line, 105);
      const answer = await office.postBill(bill);
      expect(answer).toMatchObject(NEEDS_ACCEPTANCE);
      expect(answer.message).toMatch(/\b105 DESK\b.*\b100\b/);
      await office.came(order.line, 105);
      expect(await office.postBill(bill)).toMatchObject(POSTED);
    });
  });

  describe('EX-03-213 a number that is alike', () => {
    /** A bill or credit for 590.00 with this number on its paper. */
    const paper = async (number: string, { with: supplier = 'MILL', ...others }: { with?: string; kind?: string; bill_date?: string } = {}) =>
      office.withPaper(await office.draftPurchaseBill({ with: supplier, ...others, lines: [{ category: office.idOf('Freight'), quantity: 1, price: 590 }] }), { number });
    const first = async () => {
      const bill = await paper('FR-9001', { bill_date: day(-3) });
      expect(await office.postBill(bill)).toMatchObject(POSTED);
      return { ...bill, number: (await office.head(bill)).bill_number as string };
    };
    const tick = async (bill: { id: string }, values: Record<string, unknown> = {}) => expect(await office.editBill(bill, { another_paper: true, ...values })).toMatchObject({ ok: true });
    const ticked = async (bill: { id: string }) => Boolean((await office.head(bill)).another_paper);

    it('is refused and named, until somebody says that it is another paper', async () => {
      const { number } = await first();
      const second = await paper('FR9001');
      const answer = await office.postBill(second);
      expect(answer).toMatchObject(NOT_POSTED);
      for (const said of ['FR-9001', day(-3), '590.00 USD', number, 'Another Paper']) expect(answer.message).toContain(said);
      await tick(second);
      expect(await ticked(second)).toBe(true);
      expect(await office.editBill(second, { supplier_bill_number: 'FR/9001' })).toMatchObject({ ok: true });
      expect(await ticked(second)).toBe(false);
      expect(await office.postBill(second)).toMatchObject(NOT_POSTED);
      await tick(second);
      expect(await office.postBill(second)).toMatchObject(POSTED);
      expect(await office.owed()).toBe(1180);
    });

    it('other digits, another supplier and a credit are no concern of it', async () => {
      await first();
      for (const other of [await paper('FR-9010'), await paper('FR 9001', { with: 'PAINTCO' }), await paper('FR9001', { kind: 'credit' })]) expect(await office.postBill(other)).toMatchObject(POSTED);
      expect(await office.postBill(await paper('FR 9001', { kind: 'credit' }))).toMatchObject(NOT_POSTED);
    });

    it('a reversed one does not count, and nor does its reversal', async () => {
      await office.reversed(await first());
      expect(await office.postBill(await paper('FR9001'))).toMatchObject(POSTED);
    });

    it('the same number is refused with the tick too', async () => {
      const { number } = await first();
      const again = await paper('fr-9001 ');
      await tick(again);
      const answer = await office.postBill(again);
      expect(answer).toMatchObject(NOT_POSTED);
      expect(answer.message).toContain(`already has FR-9001, on ${number}`);
    });

    it('the tick goes with every save that changes the number or the supplier, also with one that sets it, and with no other', async () => {
      const bill = await paper('A-1');
      await tick(bill, { supplier_bill_number: 'A-2' });
      expect(await ticked(bill)).toBe(false);
      await tick(bill, { note: 'Asked them.' });
      expect(await office.editBill(bill, { supplier_bill_number: ' a-2', total_on_paper: 590 })).toMatchObject({ ok: true }); // the same number
      expect(await ticked(bill)).toBe(true);
      expect(await office.editBill(bill, { supplier: office.idOf('PAINTCO') })).toMatchObject({ ok: true });
      expect(await ticked(bill)).toBe(false);
      const { data } = await office.call('accounts', 'POST', '/data/erp_purchase_bill', { supplier: office.idOf('MILL'), currency: 'USD', supplier_bill_number: 'A-3', another_paper: true });
      expect(await ticked(data.record ?? data)).toBe(false);
    });

    it.each<[string, string, boolean]>([
      ['FR-9001', 'fr 90.01', true],
      ['FR-9001', 'FR-09001', false], // zeros in front count
      ['FR-9001', 'FR-9OO1', false], // the letter O
      ['发票-12', '发票 12', true],
      ['发票-12', '收据-12', false],
      ['№ ٣/٤', '٣٤', true], // the digits of another script
      ['Å-7', 'A-7', false],
      ['---', '//', false], // nothing is left of either
    ])('%s and %s: alike is %s', async (one, other, alike) => {
      expect(await office.postBill(await paper(one))).toMatchObject(POSTED);
      expect(await office.postBill(await paper(other))).toMatchObject(alike ? NOT_POSTED : POSTED);
    });

    it('of several the one that was posted last is named', async () => {
      const [a, b] = [await paper('X-1'), await paper('X/1')];
      // The second one is posted first.
      expect(await office.postBill(b)).toMatchObject(POSTED);
      await tick(a);
      expect(await office.postBill(a)).toMatchObject(POSTED);
      const answer = await office.postBill(await paper('X1'));
      expect(answer.message).toContain((await office.head(a)).bill_number);
      expect(answer.message).not.toContain((await office.head(b)).bill_number);
    });

    it('an opening document counts, and asks', async () => {
      const opening = async (supplier_bill_number: string) => office.draftPurchaseBill({ kind: 'opening', opening_amount: 75, supplier_bill_number }, 'accountsManager');
      expect(await office.postBill(await opening('OA-1'), 'accountsManager')).toMatchObject(POSTED);
      const bill = await paper('OA1');
      const answer = await office.postBill(bill);
      expect(answer).toMatchObject(NOT_POSTED);
      expect(answer.message).toContain('75.00 USD');
      const again = await opening('OA.1');
      expect(await office.postBill(again, 'accountsManager')).toMatchObject(NOT_POSTED);
      await tick(again);
      expect(await office.postBill(again, 'accountsManager')).toMatchObject(POSTED);
    });
  });
});
