import { Client } from 'pg';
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
  /** One for the whole file: it numbers the suppliers' paper bills. */
  let suppliers: ReturnType<typeof billingFromSuppliers>;
  let settings: string;
  beforeAll(async () => {
    office = await runAccountsOffice();
    desk = till(office, 'purchase');
    suppliers = billingFromSuppliers(office);
    [accounts, managers] = [await office.app.users(2, 'erp_accounts'), await office.app.users(2, 'erp_accounts_manager')];
    settings = (await office.rows('erp_settings'))[0].id as string;
    expect(await asks(100)).toMatchObject({ ok: true });
  }, 300_000);
  afterAll(() => office?.close());

  const asks = (amount: number | null) => office.call(managers[0], 'PATCH', `/data/erp_settings/${settings}`, { approve_payments_above: amount });
  const approve = async (id: string, by = managers[0]) => office.press(PAYMENT, 'erp_approve_supplier_payment', id, by, await office.asRead(PAYMENT, id));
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
      expect(['ok ok', 'DRAFT_JUST_CHANGED ok', 'CHANGED_SINCE_READ ok'], `round ${round}: ${answers}`).toContain(answers);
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

  /** Presses while somebody else holds the draft and makes it 900.00, which is seen when the press gets the draft: after its first look. */
  const whileItGetsHigher = async (id: string, press: () => Promise<{ ok: boolean; code?: string }>) => {
    const holder = new Client({ connectionString: office.app.database.url });
    await holder.connect();
    try {
      await holder.query('begin');
      await holder.query('update erp_supplier_payment set amount = 900 where id = $1', [id]);
      await holder.query('update erp_supplier_payment_line set amount = 900 where supplier_payment = $1', [id]);
      const pressed = press();
      const waits = async () => (await holder.query("select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'")).rowCount;
      for (let tries = 0; !(await waits()); tries++) {
        if (tries === 200) throw new Error('nobody waits for the draft');
        await new Promise((done) => setTimeout(done, 25));
      }
      await holder.query('commit');
      return await pressed;
    } finally {
      await holder.end();
    }
  };
  it('Approve does not approve a draft that got higher after it was looked at', async () => {
    const id = await draft();
    expect(await whileItGetsHigher(id, () => approve(id))).toMatchObject({ ok: false, code: 'DRAFT_JUST_CHANGED' });
    expect(await head(id)).toMatchObject({ approved_by: null, approved_amount: null });
    expect(await approve(id)).toMatchObject({ ok: true });
    expect(Number((await head(id)).approved_amount)).toBe(900);
  }, TIMEOUT);
  it('Post does not post more than was approved when the draft gets higher at that moment', async () => {
    // It pays a bill, so nothing is left over that would be refused as well.
    const bill = await suppliers.posted(await office.draftPurchaseBill({ lines: [{ price: 900 }] }));
    const { id } = await desk.draftPayment({ amount: 500, lines: [{ for: bill.id, amount: 500 }] });
    expect(await approve(id)).toMatchObject({ ok: true });
    expect(await whileItGetsHigher(id, () => desk.postPayment(id, accounts[0]))).toMatchObject({ ok: false, code: 'APPROVAL_NEEDED' });
    expect((await head(id)).status).toBe('draft');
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

  it('Post beside the hold that is set on its supplier: posted before it, or refused by it', async () => {
    const hold = (payments_on_hold: boolean) => office.call(managers[0], 'PATCH', `/data/erp_supplier/${office.idOf('MILL')}`, { payments_on_hold, ...(payments_on_hold ? { payments_held_because: 'Broken desks' } : {}) });
    expect(await asks(null)).toMatchObject({ ok: true });
    for (let round = 0; round < ROUNDS; round++) {
      const id = await draft();
      const answers = codes(await beside(round, () => desk.postPayment(id, accounts[0]), () => hold(true)));
      expect(['ok ok', 'APPROVAL_NEEDED ok'], `round ${round}: ${answers}`).toContain(answers);
      expect(await head(id)).toMatchObject(answers === 'ok ok' ? { status: 'posted' } : { status: 'draft', approval: 'needed' });
      expect(await hold(false)).toMatchObject({ ok: true });
    }
    expect(await asks(100)).toMatchObject({ ok: true });
  }, TIMEOUT);

  it('two payments in advance for one order: one is posted, and the other needs an approval', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const order = await suppliers.bought({ lines: [{ item: 'DESK', quantity: 1, price: 60 }] });
      const drafts = [await desk.draftPayment({ amount: 60, lines: [{ order: order.id, amount: 60 }] }), await desk.draftPayment({ amount: 60, lines: [{ order: order.id, amount: 60 }] })];
      const answers = await beside(round, () => desk.postPayment(drafts[0].id, accounts[0]), () => desk.postPayment(drafts[1].id, accounts[1]));
      expect(answers.filter(({ ok }) => ok).length, `round ${round}: ${codes(answers)}`).toBe(1);
      expect(answers.filter(({ ok, code }) => !ok && code !== 'APPROVAL_NEEDED'), `round ${round}: ${codes(answers)}`).toEqual([]);
    }
    await desk.addsUp();
  }, TIMEOUT);

  /** A draft for the whole of an order of 600.00, approved unless it is told otherwise. */
  const advance = async (order: string, approved = true) => {
    const made = await desk.draftPayment({ amount: 600, lines: [{ order, amount: 600 }] });
    if (approved) expect(await approve(made.id)).toMatchObject({ ok: true });
    return made;
  };
  const order = async () => (await suppliers.bought({ lines: [{ item: 'DESK', quantity: 1, price: 600 }] })).id;
  const keeps = async (line: string) => (await office.rows(`${PAYMENT}_line`, { id: line }))[0].approved_above_order;

  it('two approved payments for one order: the approval of the second does not hold after the first', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const id = await order();
      const drafts = [await advance(id), await advance(id)];
      const answers = codes(await beside(round, () => desk.postPayment(drafts[0].id, accounts[0]), () => desk.postPayment(drafts[1].id, accounts[1])));
      expect(['ok APPROVAL_NEEDED', 'APPROVAL_NEEDED ok'], `round ${round}: ${answers}`).toContain(answers);
    }
    await desk.addsUp();
  }, TIMEOUT);

  it('Approve beside the Post of another payment for the order: Post goes by what the line keeps', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const id = await order();
      const [first, second] = [await advance(id), await advance(id, false)];
      const answers = codes(await beside(round, () => desk.postPayment(first.id, accounts[0]), () => approve(second.id)));
      expect(answers, `round ${round}`).toBe('ok ok');
      const kept = Number(await keeps(second.lines[0]));
      expect([0, 600], `round ${round}`).toContain(kept);
      expect(await desk.postPayment(second.id, accounts[1]), `round ${round}: keeps ${kept}`).toMatchObject(kept ? { ok: true } : { ok: false, code: 'APPROVAL_NEEDED' });
    }
    await desk.addsUp();
  }, TIMEOUT);

  it('Approve beside a line that gets another order: nothing is approved for an order that nobody looked at', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { id, lines } = await advance(await order(), false);
      const other = await order();
      const answers = codes(await beside(round, () => approve(id), () => office.call(accounts[0], 'PATCH', `/data/${PAYMENT}_line/${lines[0]}`, { order: other })));
      expect(['ok ok', 'DRAFT_JUST_CHANGED ok', 'CHANGED_SINCE_READ ok', 'ok DOCUMENT_BUSY'], `round ${round}: ${answers}`).toContain(answers);
      const { approval, approved_amount } = await head(id);
      expect([approval, approved_amount != null, (await keeps(lines[0])) != null], `round ${round}: ${answers}`).toEqual(approved_amount == null ? ['needed', false, false] : ['given', true, true]);
    }
  }, TIMEOUT);

  it('two people undo ticked entries that overlap: every match is undone once', async () => {
    expect(await asks(null)).toMatchObject({ ok: true });
    for (let round = 0; round < ROUNDS; round++) {
      const paid = await desk.paid({ amount: 300 });
      const owed = [];
      for (let n = 0; n < 3; n++) {
        const { id } = await suppliers.posted(await office.draftPurchaseBill({ lines: [{ price: 100 }] }));
        expect(await desk.match([id, paid.id])).toMatchObject({ ok: true });
        owed.push({ id, entry: (await desk.settledOn(id)).at(-1)!.id as string });
      }
      const entries = owed.map(({ entry }) => entry);
      const answers = codes(await beside(round, () => desk.undoTicked(entries.slice(0, 2), accounts[0]), () => desk.undoTicked(entries.slice(1).reverse(), accounts[1])));
      expect(['ok NONE_UNDONE', 'NONE_UNDONE ok'], `round ${round}: ${answers}`).toContain(answers);
      const open = await Promise.all(owed.map(({ id }) => desk.open(id)));
      expect([...open, await desk.open(paid.id)], `round ${round}: ${answers}`).toEqual(answers.startsWith('ok') ? [100, 100, 0, -200] : [0, 100, 100, -200]);
    }
    await desk.addsUp();
    expect(await asks(100)).toMatchObject({ ok: true });
  }, TIMEOUT);
});
