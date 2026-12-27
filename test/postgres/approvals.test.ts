import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../kit/app';
import { runAccountsOffice } from '../money/accounts-office';
import { billingFromSuppliers } from '../money/bills/supplier-acts';
import { beside, codes, ROUNDS, TIMEOUT } from '../money/credits/at-once';
import { till } from '../money/till';

// Rule 95 of docs/stages/03/design.md: an approval beside what it is about. Each is a payment of 500.00 while everything above 100.00 needs one.
describe('Approvals beside a change, Post and Settings, on PostgreSQL', () => {
  const PAYMENT = 'erp_supplier_payment';
  let office: Awaited<ReturnType<typeof runAccountsOffice>>;
  let desk: ReturnType<typeof till>;
  let accounts: User[];
  let managers: User[];
  let settings: string;
  beforeAll(async () => {
    office = await runAccountsOffice();
    desk = till(office, 'purchase');
    [accounts, managers] = [await office.app.users(2, 'erp_accounts'), await office.app.users(2, 'erp_accounts_manager')];
    settings = (await office.rows('erp_settings'))[0].id as string;
    expect(await asks(100)).toMatchObject({ ok: true });
  }, 300_000);
  afterAll(() => office?.close());

  const asks = (amount: number | null) => office.call(managers[0], 'PATCH', `/data/erp_settings/${settings}`, { approve_payments_above: amount });
  const approve = (id: string, by = managers[0]) => office.press(PAYMENT, 'erp_approve_supplier_payment', id, by);
  const takeBack = (id: string, by = managers[1]) => office.press(PAYMENT, 'erp_take_supplier_payment_approval_back', id, by);
  const change = (id: string, values: Record<string, unknown>) => office.call(accounts[0], 'PATCH', `/data/${PAYMENT}/${id}`, values);
  const head = async (id: string) => (await office.rows(PAYMENT, { id }))[0];
  const draft = async () => (await desk.draftPayment({ amount: 500 })).id;

  it('Approve beside a higher amount: what is approved is not above what was looked at', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const id = await draft();
      const answers = codes(await beside(round, () => approve(id), () => change(id, { amount: 900 })));
      const { amount, approval, approved_amount } = await head(id);
      // The approval is of 900.00 when Approve came last, and it is gone or was never written when it came first.
      expect(['ok ok', 'DRAFT_JUST_CHANGED ok'], `round ${round}: ${answers}`).toContain(answers);
      expect([Number(amount), approval, approved_amount == null || Number(approved_amount) === 900], `round ${round}: ${answers}`).toEqual([900, approved_amount == null ? 'needed' : 'given', true]);
    }
  }, TIMEOUT);

  it('Post beside Take Approval Back, and beside a higher amount: nothing is posted that is not approved', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const [id, other] = [await draft(), await draft()];
      for (const one of [id, other]) expect(await approve(one)).toMatchObject({ ok: true });
      const answers = codes(await beside(round, () => desk.postPayment(id, accounts[0]), () => takeBack(id)));
      expect(['ok ALREADY_POSTED', 'ok DOCUMENT_BUSY', 'APPROVAL_NEEDED ok'], `round ${round}: ${answers}`).toContain(answers);
      const taken = await head(id);
      expect([taken.status, taken.approved_by != null], `round ${round}: ${answers}`).toEqual(answers.startsWith('ok') ? ['posted', true] : ['draft', false]);

      const [posted, changed] = await beside(round, () => desk.postPayment(other, accounts[1]), () => change(other, { amount: 900 }));
      expect(posted.ok, `round ${round}: ${codes([posted, changed])}`).toBe(!changed.ok);
      if (posted.ok) expect(Number((await head(other)).amount)).toBe(500);
      else expect(posted.code).toBe('APPROVAL_NEEDED');
    }
  }, TIMEOUT);

  it('Post beside a change of the amount in Settings: posted by the old one, or refused by the new one', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      expect(await asks(null)).toMatchObject({ ok: true });
      const id = await draft();
      const answers = codes(await beside(round, () => desk.postPayment(id, accounts[0]), () => asks(100)));
      expect(['ok ok', 'APPROVAL_NEEDED ok'], `round ${round}: ${answers}`).toContain(answers);
      expect(await head(id)).toMatchObject(answers === 'ok ok' ? { status: 'posted' } : { status: 'draft', approval: 'needed' });
    }
  }, TIMEOUT);

  it('two payments in advance for one order: at least one is posted, and nobody blocks the other', async () => {
    const { bought } = billingFromSuppliers(office);
    for (let round = 0; round < ROUNDS; round++) {
      const order = await bought({ lines: [{ item: 'DESK', quantity: 1, price: 60 }] });
      const drafts = [await desk.draftPayment({ amount: 60, lines: [{ order: order.id, amount: 60 }] }), await desk.draftPayment({ amount: 60, lines: [{ order: order.id, amount: 60 }] })];
      const answers = await beside(round, () => desk.postPayment(drafts[0].id, accounts[0]), () => desk.postPayment(drafts[1].id, accounts[1]));
      expect(answers.filter(({ ok }) => ok).length, `round ${round}: ${codes(answers)}`).toBeGreaterThan(0);
      expect(answers.filter(({ ok, code }) => !ok && code !== 'APPROVAL_NEEDED'), `round ${round}: ${codes(answers)}`).toEqual([]);
    }
    await desk.addsUp();
  }, TIMEOUT);
});
