import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import config from '../fixtures/config';
import type { Role } from '../fixtures/stock-company';
import { openAccountsOffice, type AccountsOffice } from './accounts-office';
import { billing } from './bills/acts';
import { billingFromSuppliers } from './bills/supplier-acts';
import { till } from './till';

/** Rule 95a of docs/stages/03/design.md: payments to a supplier are on hold. */
describe('Hold payments', () => {
  let office: AccountsOffice;
  let bills: ReturnType<typeof billingFromSuppliers>;
  let out: ReturnType<typeof till>;
  let settings: string;
  beforeAll(async () => {
    office = await openAccountsOffice(config);
    [bills, out] = [billingFromSuppliers(office), till(office, 'purchase')];
    settings = (await office.stack.seed('erp_settings', [{ key: 'settings' }]))[0].id as string;
  });
  afterAll(() => office?.close());
  beforeEach(async () => {
    await office.empty();
    await above(null);
    for (const code of ['MILL', 'PAINTCO']) await office.write('erp_supplier', { id: office.idOf(code), payments_on_hold: false, payments_held_because: null, payments_held_at: null });
  });
  afterEach(async () => {
    await out.addsUp();
    await billing(office).billsAddUp();
  });

  const above = (approve_payments_above: number | null) => office.write('erp_settings', { id: settings, approve_payments_above });
  const PAYMENT = 'erp_supplier_payment';
  const WHY = 'Two desks were broken';
  const POSTED = { ok: true };
  const REFUSED = { ok: false, status: 409, code: 'APPROVAL_NEEDED' };
  const hold = (values: Record<string, unknown>, by: Role = 'accountsManager', code = 'MILL') => office.call(by, 'PATCH', `/data/erp_supplier/${office.idOf(code)}`, values);
  const set = async (because = WHY) => expect(await hold({ payments_on_hold: true, payments_held_because: because })).toMatchObject(POSTED);
  const takeOff = async () => expect(await hold({ payments_on_hold: false })).toMatchObject(POSTED);
  const mill = async () => (await office.rows('erp_supplier', { id: office.idOf('MILL') }))[0];
  const head = async ({ id }: { id: string }) => (await office.rows(PAYMENT, { id }))[0];
  const approve = async ({ id }: { id: string }) => office.press(PAYMENT, 'erp_approve_supplier_payment', id, 'accountsManager', await office.asRead(PAYMENT, id));
  const owed = async (price: number, supplier = 'MILL') => bills.posted(await office.draftPurchaseBill({ with: supplier, lines: [{ price }] }));
  const read = async (path: string, by: Role = 'accounts') => {
    const { data } = await office.call(by, 'GET', `/data/${path}`);
    return (data as { record: Record<string, unknown> }).record;
  };

  it('EX-03-268 payments to a supplier are on hold', async () => {
    const [ofMill, ofPaintco] = [await owed(500), await owed(200, 'PAINTCO')];
    for (const values of [{ payments_on_hold: true }, { payments_on_hold: true, payments_held_because: '' }]) expect(await hold(values)).toMatchObject({ ok: false });
    expect((await mill()).payments_on_hold).toBeFalsy();
    await set();
    const [millOwed, paintcoOwed] = [await out.itemOf(ofMill.id), await out.itemOf(ofPaintco.id)];
    expect([(await read(`erp_payable/${millOwed}`)).supplier_held_because, (await read(`erp_payable/${paintcoOwed}`)).supplier_held_because ?? null]).toEqual([WHY, null]);

    const paid = await bills.pay([millOwed, paintcoOwed]);
    expect(paid).toMatchObject({ ok: true, data: { succeeded: [paintcoOwed], failed: [{ id: millOwed, message: expect.stringContaining(WHY) }] } });
    const { drafts, on_hold } = paid.data as { drafts: { id: string; amount: string }[]; on_hold: string };
    expect(drafts).toEqual([expect.objectContaining({ amount: '200.00' })]);
    expect(on_hold).toBe(`${(await mill()).name}: ${WHY}`);
    expect(await office.rows(PAYMENT)).toHaveLength(1);

    const draft = await out.draftPayment({ amount: 500, lines: [{ for: ofMill.id, amount: 500 }] });
    expect((await head(draft)).approval).toBe('needed');
    expect((await read(`${PAYMENT}/${draft.id}`)).payments_held_because).toBe(WHY);
    const refused = await out.postPayment(draft.id);
    expect(refused).toMatchObject(REFUSED);
    for (const words of [(await mill()).name as string, WHY, 'takes the hold off, or approves this payment']) expect(refused.message).toContain(words);
    expect(await approve(draft)).toMatchObject({ ok: true, data: { on_hold: `${(await mill()).name}: ${WHY}` } });
    expect((await head(draft)).approval).toBe('given');
    expect(await out.postPayment(draft.id)).toMatchObject(POSTED);

    await owed(100);
    expect(await out.postPayment((await out.draftPayment({ kind: 'received_back', amount: 50 })).id)).toMatchObject(POSTED);
  });

  it('EX-03-269 approved before the hold', async () => {
    await above(1000);
    const large = async () => {
      const draft = await out.draftPayment({ amount: 1500, lines: [{ for: (await owed(1500)).id, amount: 1500 }] });
      return draft;
    };
    const [first, second, third] = [await large(), await large(), await large()];
    for (const draft of [first, second]) expect(await approve(draft)).toMatchObject(POSTED);
    await set();
    const refused = await out.postPayment(first.id);
    expect(refused).toMatchObject(REFUSED);
    expect(refused.message).toContain('The approval is older than the hold');
    expect((await head(first)).approval).toBe('needed');

    // In another case the hold stays, and it is approved once more.
    expect(await approve(second)).toMatchObject(POSTED);
    expect(await out.postPayment(second.id)).toMatchObject(POSTED);

    await takeOff();
    expect(await out.postPayment(first.id)).toMatchObject(POSTED);

    // In a third it is approved while the hold is on, and the hold is taken off and set again.
    await set();
    expect(await approve(third)).toMatchObject(POSTED);
    await takeOff();
    await set();
    expect((await out.postPayment(third.id)).message).toContain('The approval is older than the hold');
  });

  it('another reason does not make a new hold, and the reason goes with the hold', async () => {
    await set();
    const { payments_held_at: since } = await mill();
    expect(since).toBeTruthy();
    const draft = await out.draftPayment({ amount: 300 });
    expect(await approve(draft)).toMatchObject(POSTED);
    expect(await hold({ payments_held_because: 'Three desks were broken' })).toMatchObject(POSTED);
    expect(await mill()).toMatchObject({ payments_held_at: since, payments_held_because: 'Three desks were broken' });
    expect(await hold({ payments_held_because: null })).toMatchObject({ ok: false });
    expect(await out.postPayment(draft.id)).toMatchObject(POSTED);
    await takeOff();
    expect(await mill()).toMatchObject({ payments_on_hold: false, payments_held_because: null });
  });

  it('only the hold is asked about while no amount is in Settings: not what is left over, and not what is left on an order', async () => {
    const order = await bills.bought({ lines: [{ item: 'DESK', quantity: 1, price: 100 }] });
    const draft = await out.draftPayment({ amount: 900, lines: [{ order: order.id, amount: 400 }] });
    expect((await head(draft)).approval ?? null).toBe(null);
    await set();
    const refused = await out.postPayment(draft.id);
    expect(refused).toMatchObject(REFUSED);
    expect(refused.message).not.toMatch(/left|leave/);
    // The page and Approve say all the same what is approved: 500.00 that its lines leave over, and a line that is 300.00 above its order.
    expect(Number(((await office.call('accounts', 'GET', `/data/erp_supplier_payment/${draft.id}`)).data as { record: Record<string, unknown> }).record.left_over_now)).toBe(500);
    expect((await approve(draft)).data).toMatchObject({ left_over: '500.00 USD', orders: [{ above: '300.00 USD' }] });
    expect(await out.postPayment(draft.id)).toMatchObject(POSTED);
  });

  it('asks for the amount beside the hold, and a higher amount takes the approval off', async () => {
    await above(1000);
    await set();
    const draft = await out.draftPayment({ amount: 1500, lines: [{ for: (await owed(2000)).id, amount: 1500 }] });
    const refused = await out.postPayment(draft.id);
    expect(refused.message).toMatch(/1,?500\.00/);
    expect(refused.message).toContain(WHY);
    expect(await approve(draft)).toMatchObject(POSTED);
    expect((await head(draft)).approved_hold_at).toBeTruthy();
    expect(await office.call('accounts', 'PATCH', `/data/${PAYMENT}/${draft.id}`, { amount: 1600 })).toMatchObject(POSTED);
    expect(await head(draft)).toMatchObject({ approval: 'needed', approved_amount: null, approved_hold_at: null });
  });

  it('Post compares the amount with the approval once more while only the hold asks', async () => {
    await set();
    const draft = await out.draftPayment({ amount: 500, lines: [{ for: (await owed(900)).id, amount: 500 }] });
    expect(await approve(draft)).toMatchObject(POSTED);
    // As a program of the installation writes, past the hooks that take the approval off.
    await office.write(PAYMENT, { id: draft.id, amount: 900 });
    await office.write(`${PAYMENT}_line`, { id: draft.lines[0], amount: 900 });
    expect(await head(draft)).toMatchObject({ approval: 'given', approved_amount: 500 });
    const refused = await out.postPayment(draft.id);
    expect(refused).toMatchObject(REFUSED);
    expect(refused.message).toMatch(/900\.00.*500\.00/s);
  });

  it('Pay on a bill of theirs is refused with the reason', async () => {
    const bill = await owed(500);
    await set();
    const pay = await office.press('erp_purchase_bill', 'erp_pay_purchase_bill', bill.id, 'accounts', { money_account: office.idOf('Bank') });
    expect(pay).toMatchObject({ ok: false, code: 'NO_PAYMENT_MADE' });
    expect(pay.message).toContain(WHY);
    expect(pay.message).toContain('entered by hand waits for the accounts manager');
    expect(await office.rows(PAYMENT)).toEqual([]);
  });

  it('a new supplier can be on hold from the start', async () => {
    const [{ id }] = await office.stack.seed('erp_supplier', [{ code: `HELD-${Date.now()}`, name: 'Held', payments_on_hold: true, payments_held_because: WHY }]);
    expect((await office.rows('erp_supplier', { id }))[0].payments_held_at).toBeTruthy();
  });
});
