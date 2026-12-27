import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer } from '../kit/app';
import { runAccountsOffice } from '../money/accounts-office';
import { billing } from '../money/bills/acts';
import { credit } from '../money/credit/credit';
import { till } from '../money/till';
import { goods } from '../orders/goods/acts';

/** Rule 85 of docs/stages/03/design.md beside other work. The design accepts one thing: two orders of a customer that are confirmed in the same instant, each of them within the limit. */
describe('The credit limit while others work, on PostgreSQL', () => {
  const start = async () => {
    const office = await runAccountsOffice();
    const { delivered: _, ...moving } = goods(office);
    return { ...office, ...moving, ...billing(office), ...credit(office), desk: till(office) };
  };
  let office: Awaited<ReturnType<typeof start>>;
  beforeAll(async () => {
    office = await start();
  }, 300_000);
  afterAll(() => office?.close());

  const order = (price: number) => office.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'ASSEMBLY', quantity: 1, price }] });
  const confirm = ({ id }: { id: string }) => office.press('erp_sales_order', 'erp_confirm_sales_order', id, 'sales');
  const cents = (amount: number) => Math.round(amount * 100) / 100;
  /** Confirms, or refuses because of the limit. Anything else is a failure. */
  const fits = (answer: Answer) => {
    if (!answer.ok) expect(answer, answer.message).toMatchObject({ code: 'CREDIT_NOT_ENOUGH' });
    return answer.ok;
  };
  /** What counts now, with a limit that is so much higher. */
  const room = async (left: number) => {
    await office.setCredit('NORTH', { credit_limit: 0 });
    const counts = await office.counts('NORTH');
    await office.setCredit('NORTH', { credit_limit: cents(counts + left) });
    return counts;
  };

  it('two orders of one customer: each that is confirmed was within the limit by itself, and one after the other only one is', async () => {
    const both: number[] = [];
    for (let round = 1; round <= 20; round++) {
      const before = await room(100);
      const orders = [await order(60), await order(60), await order(100.01)];
      const [first, second, never] = (await Promise.all(orders.map(confirm))).map(fits);
      expect(never, `round ${round}`).toBe(false);
      expect(first || second, `round ${round}: at least one`).toBe(true);
      both.push(Number(first && second));
      expect(await office.counts('NORTH')).toBe(cents(before + 60 * (Number(first) + Number(second))));
      expect(fits(await confirm(await order(60)))).toBe(false);
    }
    console.log(`both confirmed in ${both.filter(Boolean).length} of ${both.length} rounds`);
  });

  it('beside a payment: what was within the limit already is confirmed, and what is above it with the payment too is not', async () => {
    for (let round = 1; round <= 20; round++) {
      const bill = await office.desk.owes({ amount: 50 });
      const before = await room(100);
      const orders = [await order(33.33), await order(150.01), await order(120)];
      const payment = await office.desk.draftPayment({ amount: 50, lines: [{ for: bill, amount: 50 }] });
      const [paid, ...answers] = await Promise.all([office.desk.postPayment(payment.id), ...orders.map(confirm)]);
      expect(paid, paid.message).toMatchObject({ ok: true });
      const [within, above, depends] = answers.map(fits);
      expect([within, above], `round ${round}`).toEqual([true, false]);
      // The order for 120.00 may see the payment or not, and the one for 33.33 or not.
      expect(await office.counts('NORTH')).toBe(cents(before - 50 + 33.33 + (depends ? 120 : 0)));
    }
  });

  it('beside Post of a bill: goods that go from to bill to owed are counted once', async () => {
    for (let round = 1; round <= 20; round++) {
      await office.setCredit('NORTH', { credit_limit: null });
      const sold = await order(500);
      expect(await confirm(sold)).toMatchObject({ ok: true });
      await office.delivered(sold.lines[0], 1, { warehouse: null });
      const [draft] = await office.made(office.bill(sold));
      await room(100);
      const orders = [await order(100), await order(100.01)];
      const [posted, ...answers] = await Promise.all([office.postBill(draft), ...orders.map(confirm)]);
      expect(posted, posted.message).toMatchObject({ ok: true });
      expect(answers.map(fits), `round ${round}`).toEqual([true, false]);
    }
  });

  it('Take Approval Back beside Confirm, a delivery and another one who takes it back: each is before it, or refused', async () => {
    await office.setCredit('NORTH', { credit_limit: 0, on_hold: true });
    const state = async ({ id }: { id: string }) => (await office.rows('erp_sales_order', { id }))[0];
    for (let round = 1; round <= 10; round++) {
      const sold = await order(10);
      expect(await office.approve(sold)).toMatchObject({ ok: true });
      const [taken, confirmed] = await Promise.all([office.takeBack(sold), confirm(sold)]);
      fits(confirmed);
      // Whoever comes when the order has just been confirmed is told so, and presses again.
      if (!taken.ok) expect([taken.code, confirmed.ok], taken.message).toEqual(['ORDER_JUST_CHANGED', true]);
      expect([(await state(sold)).credit_approved_total == null, (await state(sold)).status], `round ${round}`).toEqual([taken.ok, confirmed.ok ? 'confirmed' : 'draft']);

      expect(await office.approve(sold)).toMatchObject({ ok: true });
      if (!confirmed.ok) expect(await confirm(sold)).toMatchObject({ ok: true });
      const goodsOut = await office.draftGoods('sales', { with: 'NORTH', warehouse: null, lines: [{ for: sold.lines[0], quantity: 1 }] });
      const [posted, ...both] = await Promise.all([office.postGoods('sales', goodsOut), office.takeBack(sold), office.takeBack(sold)]);
      if (!posted.ok) expect(posted, posted.message).toMatchObject({ code: 'CUSTOMER_ON_HOLD' });
      expect((await office.goodsHead('sales', goodsOut)).status).toBe(posted.ok ? 'posted' : 'draft');
      expect(both.map(({ ok, code }) => (ok ? 'taken back' : code)).sort(), `round ${round}`).toEqual(['CREDIT_NOT_APPROVED', 'taken back']);
      expect((await state(sold)).credit_approved_total).toBeNull();
    }
    await office.setCredit('NORTH', { credit_limit: null, on_hold: false });
  });

  it('a delivery beside On Hold is posted before it, or refused', async () => {
    await office.setCredit('NORTH', { credit_limit: null });
    for (let round = 1; round <= 10; round++) {
      await office.setCredit('NORTH', { on_hold: false });
      const sold = await order(10);
      expect(await confirm(sold)).toMatchObject({ ok: true });
      const goodsOut = await office.draftGoods('sales', { with: 'NORTH', warehouse: null, lines: [{ for: sold.lines[0], quantity: 1 }] });
      const [answer] = await Promise.all([office.postGoods('sales', goodsOut), office.setCredit('NORTH', { on_hold: true })]);
      if (!answer.ok) expect(answer, answer.message).toMatchObject({ code: 'CUSTOMER_ON_HOLD' });
      expect((await office.goodsHead('sales', goodsOut)).status).toBe(answer.ok ? 'posted' : 'draft');
    }
    await office.setCredit('NORTH', { on_hold: false });
  });
});
