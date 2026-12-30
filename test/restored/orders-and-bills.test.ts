import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../fixtures/stock-company';
import { openAccountsOffice, type AccountsOffice } from '../money/accounts-office';
import { till } from '../money/till';
import { ownerOf } from './bin';

const back = { ok: true };
const refused = (message: string) => ({ ok: false, status: expect.toBeOneOf([400, 409]), message: expect.stringContaining(message) });

/** Rule 25a of docs/stages/01/design.md: a draft whose line comes back from the recycle bin has the total and the tax with it, and nothing comes back that could not be entered now. */
describe('The lines of orders, bills and payments come back from the recycle bin', () => {
  let office: AccountsOffice;
  let owner: Awaited<ReturnType<typeof ownerOf>>;
  let settings: string;
  beforeAll(async () => {
    office = await openAccountsOffice();
    owner = await ownerOf(office);
    settings = (await office.stack.seed('erp_settings', [{ key: 'settings' }]))[0].id as string;
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());
  const rate = async (percentage: number) => office.idOf(await office.rate(percentage));
  const change = async (object: string, id: string, values: Record<string, unknown>) => {
    const { ok, message } = await office.call('accountsManager', 'PATCH', `/data/${object}/${id}`, values);
    expect(ok, message).toBe(true);
  };

  describe.each([['sales', 'NORTH'], ['purchase', 'MILL']] as const)('An order of %s', (side, one) => {
    const object = `erp_${side}_order`;
    const line = `${object}_line`;
    const sums = async (id: string) => {
      const { total, tax, total_with_tax } = await owner.one(object, id);
      return [total, tax, total_with_tax].map(Number);
    };
    const confirm = (id: string) => office.press(object, `erp_confirm_${side}_order`, id, side === 'sales' ? 'sales' : 'purchasing');

    it('EX-02-152 A line of a draft comes back', async () => {
      const { id, lines } = await office.draftOrder(side, { with: one, lines: [{ item: 'DESK', quantity: 1, price: 100 }, { item: 'LEG', quantity: 2, price: 25 }] });
      expect((await sums(id))[0]).toBe(150);
      await owner.remove(line, lines[1]);
      expect((await sums(id))[0]).toBe(100);
      expect(await owner.restore(line, lines[1])).toMatchObject(back);
      expect((await sums(id))[0]).toBe(150);
      await owner.remove(line, lines[1]);
      expect(await confirm(id)).toMatchObject(back);
      expect((await owner.restore(line, lines[1])).ok).toBe(false);
      expect((await sums(id))[0]).toBe(100);
    });

    it('with the tax, whichever lines are away', async () => {
      const [twenty, five] = [await rate(20), await rate(5)];
      const { id, lines } = await office.draftOrder(side, {
        with: one, lines: [{ item: 'DESK', quantity: 1, price: 100, tax_rate: twenty }, { item: 'LEG', quantity: 1, price: 10, tax_rate: five }, { item: 'TOP', quantity: 1, price: 40, tax_rate: twenty }],
      });
      const all = [150, 28.5, 178.5];
      expect(await sums(id)).toEqual(all);
      const before = await office.rows(line, { [object.slice(4)]: id });
      // The first while the newest is away too, and then the newest.
      for (const away of [lines[0], lines[2]]) await owner.remove(line, away);
      expect(await owner.restore(line, lines[0])).toMatchObject(back);
      expect(await sums(id)).toEqual([110, 20.5, 130.5]);
      expect(await owner.restore(line, lines[2])).toMatchObject(back);
      expect(await sums(id)).toEqual(all);
      const same = (rows: Record<string, any>[]) => rows.map(({ updated_at: _at, updated_by: _by, ...fields }) => fields).sort((a, b) => a.line_number - b.line_number);
      expect(same(await office.rows(line, { [object.slice(4)]: id }))).toEqual(same(before));
      // A new line gets the next number.
      expect((await office.addOrderLine(side, id, { item: 'GLUE', quantity: 1, price: 1 })).ok).toBe(true);
      expect((await office.rows(line, { [object.slice(4)]: id })).map(({ line_number }) => line_number).sort()).toEqual([1, 2, 3, 4]);
      expect((await sums(id))[0]).toBe(151);
      expect(await confirm(id)).toMatchObject(back);
    });

    it('a whole draft has the tax of today', async () => {
      const twenty = await rate(20);
      const { id, lines } = await office.draftOrder(side, { with: one, lines: [{ item: 'DESK', quantity: 1, price: 100, tax_rate: twenty }, { item: 'LEG', quantity: 1, price: 50, tax_rate: twenty }] });
      await owner.remove(object, id);
      await change('erp_tax_rate', twenty, { percentage: 10 });
      expect(await owner.restore(object, id)).toMatchObject(back);
      expect(await sums(id)).toEqual([150, 15, 165]);
      expect(await office.rows(line, { [object.slice(4)]: id })).toHaveLength(lines.length);
    });

    it('a tax rate that is inactive and a unit that the item has lost are refused, for a line and for a whole draft', async () => {
      const twenty = await rate(20);
      const { id, lines } = await office.draftOrder(side, { with: one, lines: [{ item: 'DESK', quantity: 1, price: 100, tax_rate: twenty }, { item: 'SCREW', quantity: 1, price: 5, unit: UNITS.box }] });
      for (const away of lines) await owner.remove(line, away);
      await change('erp_tax_rate', twenty, { active: false });
      expect(await owner.restore(line, lines[0])).toMatchObject(refused('20 percent'));
      const [box] = await office.rows('erp_item_unit', { item: office.idOf('SCREW'), unit: UNITS.box });
      await owner.remove('erp_item_unit', box.id);
      expect(await owner.restore(line, lines[1])).toMatchObject(refused('SCREW'));
      expect(await sums(id)).toEqual([0, 0, 0]);
      expect(await owner.restore('erp_item_unit', box.id)).toMatchObject(back);
      await change('erp_tax_rate', twenty, { active: true });
      for (const away of lines) expect(await owner.restore(line, away)).toMatchObject(back);
      expect(await sums(id)).toEqual([105, 20, 125]);

      await owner.remove(object, id);
      await change('erp_tax_rate', twenty, { active: false });
      expect(await owner.restore(object, id)).toMatchObject(refused('20 percent'));
      expect([await owner.one(object, id), await office.rows(line, { [object.slice(4)]: id })]).toEqual([undefined, []]);
    });
  });

  describe.each([['erp_sales_bill', 'draftSalesBill'], ['erp_purchase_bill', 'draftPurchaseBill']] as const)('A draft of %s', (object, draft) => {
    const line = `${object}_line`;
    const figures = async (id: string) => {
      const taxes = await office.rows(`${object}_tax`, { [object.slice(4)]: id });
      const { net, tax, total } = await office.amounts(object, id);
      return { net, tax, total, rates: taxes.map(({ percentage, taxed_amount, tax: of }) => [percentage, taxed_amount, of].map(Number)).sort(([a], [b]) => a - b) };
    };
    const post = async (id: string) => {
      if (object === 'erp_purchase_bill') await change(object, id, { supplier_bill_number: `PAPER-${id}`, total_on_paper: (await office.amounts(object, id)).total });
      expect(await office.press(object, `erp_post_${object.slice(4)}`, id, 'accounts')).toMatchObject(back);
    };
    const drafted = async () => {
      await rate(20);
      await rate(5);
      return office[draft]({ lines: [{ quantity: 3, price: 33.335, discount: 10, tax: '20 percent' }, { quantity: 2, price: 10, tax: '5 percent' }, { price: 7, tax: null }] });
    };

    it('has its tax and its totals again, whichever lines are away', async () => {
      const { id, lines } = await drafted();
      const all = await figures(id);
      expect(all).toMatchObject({ net: 117, tax: 19, total: 136 });
      for (const away of [lines[1], lines[2]]) await owner.remove(line, away);
      expect(await owner.restore(line, lines[1])).toMatchObject(back);
      expect(await figures(id)).toEqual({ net: 110, tax: 19, total: 129, rates: all.rates });
      expect(await owner.restore(line, lines[2])).toMatchObject(back);
      expect(await figures(id)).toEqual(all);
      await post(id);
    });

    it('that comes back whole has the tax of today', async () => {
      const { id } = await drafted();
      await owner.remove(object, id);
      await change('erp_tax_rate', office.idOf('5 percent'), { percentage: 10 });
      expect(await owner.restore(object, id)).toMatchObject(back);
      expect(await figures(id)).toMatchObject({ net: 117, tax: 20, total: 137 });
    });

    it('does not take a line whose rate is inactive by now', async () => {
      const { id, lines } = await drafted();
      await owner.remove(line, lines[1]);
      await change('erp_tax_rate', office.idOf('5 percent'), { active: false });
      expect(await owner.restore(line, lines[1])).toMatchObject(refused('5 percent'));
      expect(await figures(id)).toMatchObject({ net: 97, tax: 18 });
    });

    it('that is a credit takes its amounts and its tax from what it credits', async () => {
      const bill = await drafted();
      await post(bill.id);
      const [first, second] = bill.lines;
      const { id, lines } = await office[draft]({ kind: 'credit', lines: [{ credited_line: first, price_only: true, quantity: 1, price: 5 }, { credited_line: second, price_only: true, quantity: 1, price: 2 }] });
      const all = await figures(id);
      expect(all).toMatchObject({ net: 7, tax: 1.1 });
      for (const away of lines) {
        await owner.remove(line, away);
        expect(await figures(id)).not.toEqual(all);
        expect(await owner.restore(line, away)).toMatchObject(back);
        expect(await figures(id)).toEqual(all);
      }
      await post(id);
    });
  });

  it("a supplier's bill and a payment say that they need an approval again when a line comes back", async () => {
    await office.write('erp_settings', { id: settings, approve_payments_above: 60, approve_bills_above: 60 });
    const bill = await office.draftPurchaseBill({ lines: [{ price: 100 }, { price: 50 }] });
    const says = async (object: string, id: string) => {
      const { approval, approved_by } = await owner.one(object, id);
      return [approval, Boolean(approved_by)];
    };
    expect(await says('erp_purchase_bill', bill.id)).toEqual(['needed', false]);
    await owner.remove('erp_purchase_bill_line', bill.lines[1]);
    expect(await office.press('erp_purchase_bill', 'erp_approve_purchase_bill', bill.id, 'accountsManager', await office.asRead('erp_purchase_bill', bill.id))).toMatchObject(back);
    expect(await says('erp_purchase_bill', bill.id)).toEqual(['given', true]);
    expect(await owner.restore('erp_purchase_bill_line', bill.lines[1])).toMatchObject(back);
    expect(await says('erp_purchase_bill', bill.id)).toEqual(['needed', false]);

    await owner.remove('erp_purchase_bill', bill.id);
    await office.write('erp_settings', { id: settings, approve_bills_above: 1000 });
    expect(await owner.restore('erp_purchase_bill', bill.id)).toMatchObject(back);
    expect(await says('erp_purchase_bill', bill.id)).toEqual(['not_needed', false]);

    for (const [side, party, by] of [['purchase', 'MILL', 'purchasing'], ['sales', 'NORTH', 'sales']] as const) {
      const PAYMENT = side === 'purchase' ? 'erp_supplier_payment' : 'erp_customer_payment';
      const order = await office.draftOrder(side, { with: party, lines: [{ item: 'DESK', quantity: 1, price: 100 }] });
      expect(await office.press(`erp_${side}_order`, `erp_confirm_${side}_order`, order.id, by)).toMatchObject(back);
      const { id, lines } = await till(office, side).draftPayment({ amount: 100, lines: [{ order: order.id, amount: 100 }], ...(side === 'sales' ? { kind: 'paid_back' } : {}) } as never);
      expect(await says(PAYMENT, id)).toEqual(['needed', false]);
      // A whole one says it by the limit of today, and so does a bill.
      await owner.remove(PAYMENT, id);
      await office.write('erp_settings', { id: settings, approve_payments_above: 1000 });
      expect(await owner.restore(PAYMENT, id)).toMatchObject(back);
      expect(await says(PAYMENT, id)).toEqual(['not_needed', false]);
      await office.write('erp_settings', { id: settings, approve_payments_above: 60 });
      await owner.remove(`${PAYMENT}_line`, lines[0]);
      expect(await office.press(PAYMENT, `erp_approve_${PAYMENT.slice(4)}`, id, 'accountsManager', await office.asRead(PAYMENT, id))).toMatchObject(back);
      expect(await says(PAYMENT, id)).toEqual(['given', true]);
      expect(await owner.restore(`${PAYMENT}_line`, lines[0])).toMatchObject(back);
      expect(await says(PAYMENT, id)).toEqual(['needed', false]);
    }
    await office.write('erp_settings', { id: settings, approve_payments_above: null, approve_bills_above: null });
  });

  it('a line that comes back changes the draft, so Approve asks to read it again (rule 95)', async () => {
    await office.write('erp_settings', { id: settings, approve_payments_above: 60, approve_bills_above: 60 });
    const bill = await office.draftPurchaseBill({ lines: [{ price: 100 }, { price: 50 }] });
    const drafts = [['erp_purchase_bill', bill.id, bill.lines[1]]];
    for (const [side, party, by] of [['purchase', 'MILL', 'purchasing'], ['sales', 'NORTH', 'sales']] as const) {
      const order = await office.draftOrder(side, { with: party, lines: [{ item: 'DESK', quantity: 1, price: 100 }] });
      expect(await office.press(`erp_${side}_order`, `erp_confirm_${side}_order`, order.id, by)).toMatchObject(back);
      const { id, lines } = await till(office, side).draftPayment({ amount: 100, lines: [{ order: order.id, amount: 30 }], ...(side === 'sales' ? { kind: 'paid_back' } : {}) } as never);
      drafts.push([side === 'purchase' ? 'erp_supplier_payment' : 'erp_customer_payment', id, lines[0]]);
    }
    for (const [object, id, line] of drafts) {
      const approve = async (page: { updated_at: string }) => office.press(object, `erp_approve_${object.slice(4)}`, id, 'accountsManager', page);
      await owner.remove(`${object}_line`, line);
      const page = await office.asRead(object, id);
      expect(await owner.restore(`${object}_line`, line)).toMatchObject(back);
      expect(await approve(page), object).toMatchObject({ ok: false, status: 409, code: 'CHANGED_SINCE_READ' });
      expect(await approve(await office.asRead(object, id)), object).toMatchObject(back);
    }
    await office.write('erp_settings', { id: settings, approve_payments_above: null, approve_bills_above: null });
  });

  it('the line of a payment is of the supplier that the payment has by now, and an order on it was not approved', async () => {
    await office.write('erp_settings', { id: settings, approve_payments_above: 10 });
    const order = await office.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 1, price: 100 }] });
    expect(await office.press('erp_purchase_order', 'erp_confirm_purchase_order', order.id, 'purchasing')).toMatchObject(back);
    const { id, lines } = await till(office, 'purchase').draftPayment({ amount: 50, lines: [{ order: order.id, amount: 50 }] });
    const [LINE, PAYMENT] = ['erp_supplier_payment_line', 'erp_supplier_payment'];
    await owner.remove(LINE, lines[0]);
    expect(await office.press(PAYMENT, 'erp_approve_supplier_payment', id, 'accountsManager', await office.asRead(PAYMENT, id))).toMatchObject(back);
    expect((await owner.one(PAYMENT, id)).approved_by).not.toBeNull();
    expect(await owner.restore(LINE, lines[0])).toMatchObject(back);
    expect((await owner.one(PAYMENT, id)).approved_by).toBeNull();

    await owner.remove(LINE, lines[0]);
    await change(PAYMENT, id, { supplier: office.idOf('PAINTCO') });
    expect(await owner.restore(LINE, lines[0])).toMatchObject(back);
    expect((await owner.one(LINE, lines[0])).supplier).toBe(office.idOf('PAINTCO'));
    await office.write('erp_settings', { id: settings, approve_payments_above: null });
  });
});
