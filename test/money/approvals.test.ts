import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import config from '../fixtures/config';
import type { Role } from '../fixtures/stock-company';
import { day } from '../fixtures/stock-company';
import { goods } from '../orders/goods/acts';
import { openAccountsOffice, type AccountsOffice } from './accounts-office';
import { billing } from './bills/acts';
import { billingFromSuppliers } from './bills/supplier-acts';
import { till } from './till';

/** Rule 95 of docs/stages/03/design.md: large payments, and large bills without goods, wait for the accounts manager. */
describe('Approvals', () => {
  /** A set of a company of its own: Purchasing, but without what goods cost. */
  const purchasing = (config.permissions as Record<string, any>[]).find(({ name }) => name === 'erp_purchasing')!;
  const own = { ...purchasing, name: 'own_reads_payments', label: 'Reads payments', isDefault: false, systemPermissions: purchasing.systemPermissions.filter((one: string) => one !== 'erp_see_costs') };
  const accounts = (config.permissions as Record<string, any>[]).find(({ name }) => name === 'erp_accounts')!;
  const accountsManager = (config.permissions as Record<string, any>[]).find(({ name }) => name === 'erp_accounts_manager')!;
  const ownManager = { ...accountsManager, name: 'own_manager', label: 'Own accounts manager', isDefault: false, systemPermissions: accountsManager.systemPermissions.filter((one: string) => one !== 'erp_see_costs') };
  const ownAccounts = { ...accounts, name: 'own_accounts', label: 'Own accounts', isDefault: false, systemPermissions: accounts.systemPermissions.filter((one: string) => one !== 'erp_see_costs') };
  let office: AccountsOffice;
  let bills: ReturnType<typeof billingFromSuppliers>;
  let out: ReturnType<typeof till>;
  let back: ReturnType<typeof till>;
  let settings: string;
  beforeAll(async () => {
    office = await openAccountsOffice({ ...config, permissions: [...config.permissions!, own, ownAccounts, ownManager] } as unknown as typeof config);
    bills = billingFromSuppliers(office);
    [out, back] = [till(office, 'purchase'), till(office, 'sales')];
    settings = (await office.stack.seed('erp_settings', [{ key: 'settings' }]))[0].id as string;
  });
  afterAll(() => office?.close());
  beforeEach(async () => {
    await office.empty();
    await above({ payments: null, bills: null });
  });
  afterEach(async () => {
    await out.addsUp();
    await back.addsUp();
    await billing(office).billsAddUp();
  });

  const above = ({ payments, bills }: { payments?: number | null; bills?: number | null }) =>
    office.write('erp_settings', { id: settings, ...(payments === undefined ? {} : { approve_payments_above: payments }), ...(bills === undefined ? {} : { approve_bills_above: bills }) });
  const PAYMENT = 'erp_supplier_payment';
  const BILL = 'erp_purchase_bill';
  type Document = { id: string };
  const approve = async ({ id }: Document, by: Role = 'accountsManager', object = PAYMENT) => office.press(object, `erp_approve_${object.slice(4)}`, id, by, await office.asRead(object, id));
  const takeBack = ({ id }: Document, by: Role = 'accountsManager', object = PAYMENT) => office.press(object, `erp_take_${object.slice(4)}_approval_back`, id, by);
  const head = async ({ id }: Document, object = PAYMENT) => (await office.rows(object, { id }))[0];
  const says = async (document: Document, object = PAYMENT) => (await head(document, object)).approval ?? null;
  const ask = (by: Role, method: string, path: string, values?: Record<string, unknown>) => office.call(by, method, `/data/${path}`, values);
  const change = async (object: string, id: string, values: Record<string, unknown>, by: Role = 'accounts') => {
    const { ok, message } = await ask(by, 'PATCH', `${object}/${id}`, values);
    expect(ok, message).toBe(true);
  };
  const manager = async () => (await office.rows('sys_user', { email: 'accountsmanager@example.com' }))[0].id as string;
  /** A bill of a supplier for freight, posted, so that a payment has something to pay. */
  const owed = async (price: number, others: Record<string, unknown> = {}) => bills.posted(await office.draftPurchaseBill({ ...others, lines: [{ price }] }));
  /** A draft that pays a bill for the whole amount. */
  const paying = async (amount: number, others: Record<string, unknown> = {}, by: Role = 'accounts') =>
    out.draftPayment({ amount, ...others, lines: [{ for: (await owed(amount, others.currency ? { currency: others.currency } : {})).id, amount }] }, by);
  const POSTED = { ok: true };
  const REFUSED = { ok: false, status: 409, code: 'APPROVAL_NEEDED' };

  it('EX-03-231 a payment above the amount', async () => {
    await office.exchange('EUR', 0.92, '2020-01-01');
    await above({ payments: 10000 });
    const euros = (amount: number) => paying(amount, { currency: 'EUR', account_amount: amount });
    const pounds = await back.draftPayment({ amount: 5, currency: 'GBP', account_amount: 6 });
    expect(await back.postPayment(pounds.id)).toMatchObject(POSTED);
    // A credit for the customer, that is paid back.
    const credit = await back.owes({ amount: -12000 });

    const drafts = {
      1: await paying(10000), 2: await paying(10000.01), 3: await euros(9200), 4: await euros(9200.01),
      5: await back.draftPayment({ kind: 'paid_back', amount: 5, currency: 'GBP', account_amount: 6, lines: [{ for: pounds.id, amount: 5 }] }),
      6: await back.draftPayment({ kind: 'paid_back', amount: 12000, lines: [{ for: credit, amount: 12000 }] }),
      7: await back.draftPayment({ amount: 50000 }),
      8: await paying(6000), 9: await paying(6000),
    };
    const CUSTOMER = 'erp_customer_payment';
    // What each draft says is what Post does then.
    const states = await Promise.all(Object.entries(drafts).map(([row, draft]) => says(draft, ['5', '6', '7'].includes(row) ? CUSTOMER : PAYMENT)));
    expect(states).toEqual(['not_needed', 'needed', 'not_needed', 'needed', 'needed', 'needed', 'not_needed', 'not_needed', 'not_needed']);

    expect(await out.postPayment(drafts[1].id)).toMatchObject(POSTED);
    const second = await out.postPayment(drafts[2].id);
    expect(second).toMatchObject(REFUSED);
    expect(second.message).toMatch(/10,?000\.01.*10,?000\.00/s);
    expect(second.message).toContain('accounts manager');
    expect(await out.postPayment(drafts[3].id)).toMatchObject(POSTED);
    const fourth = await out.postPayment(drafts[4].id);
    expect(fourth).toMatchObject(REFUSED);
    expect(fourth.message).toMatch(/10,?000\.01/);
    const fifth = await back.postPayment(drafts[5].id);
    expect(fifth).toMatchObject(REFUSED);
    expect(fifth.message).toMatch(new RegExp(`no exchange rate for GBP on ${day()}`));
    expect(await back.postPayment(drafts[6].id)).toMatchObject(REFUSED);
    expect(await back.postPayment(drafts[7].id)).toMatchObject(POSTED);
    for (const row of [8, 9] as const) expect(await out.postPayment(drafts[row].id)).toMatchObject(POSTED);

    await above({ payments: null });
    for (const { id } of [drafts[2], drafts[4]]) expect(await out.postPayment(id)).toMatchObject(POSTED);
    for (const { id } of [drafts[5], drafts[6]]) expect(await back.postPayment(id)).toMatchObject(POSTED);
  });

  // The company of the tests has desks for the chairs of the example.
  it('EX-03-232 in advance, and more than the order', async () => {
    const tax = await office.rate(10);
    const order = () => bills.bought({ lines: [{ item: 'DESK', quantity: 10, price: 59, tax }] });
    const [first, second, third] = [await order(), await order(), await order()];
    await bills.came(second.lines[0], 4);
    const four = await bills.billed(second);
    expect((await office.amounts(BILL, four.id)).total).toBe(259.6);
    await above({ payments: 10000 });
    const inAdvance = (order: { id: string }, amount: number) => out.draftPayment({ amount, lines: [{ order: order.id, amount }] });

    expect(await out.postPayment((await inAdvance(first, 649)).id)).toMatchObject(POSTED);
    const more = await inAdvance(first, 0.01);
    const nothingLeft = await out.postPayment(more.id);
    expect(nothingLeft).toMatchObject(REFUSED);
    expect(nothingLeft.message).toMatch(/0\.01.*0\.00.*left to pay in advance on PO-/s);
    const cent = await out.postPayment((await inAdvance(second, 389.41)).id);
    expect(cent).toMatchObject(REFUSED);
    expect(cent.message).toMatch(/389\.41.*389\.40/s);
    const both = await out.draftPayment({ amount: 649, lines: [{ for: four.id, amount: 259.6 }, { order: second.id, amount: 389.4 }] });
    expect(await out.postPayment(both.id)).toMatchObject(POSTED);
    const unnamed = await out.draftPayment({ amount: 200 });
    const left = await out.postPayment(unnamed.id);
    expect(left).toMatchObject(REFUSED);
    expect(left.message).toMatch(/200\.00 USD over/);

    // Billed in full, and nothing has come.
    const paper = await office.draftPurchaseBill({ lines: [{ order_line: third.lines[0], quantity: 10, unit: 'H87' }] });
    await bills.posted(paper);
    const billed = await inAdvance(third, 0.01);
    expect(await out.postPayment(billed.id)).toMatchObject(REFUSED);

    await above({ payments: null });
    for (const { id } of [more, unnamed, billed]) expect(await out.postPayment(id)).toMatchObject(POSTED);
  });

  it('EX-03-233 a bill for something else than goods', async () => {
    const tax = await office.rate(10);
    await above({ bills: 1000 });
    const freight = async (price: number) => {
      const bill = await office.draftPurchaseBill({ lines: [{ price, tax }] });
      await bills.withPaper(bill);
      return { ...bill, to: async (other: number) => { await change(`${BILL}_line`, bill.lines[0], { price: other }); await bills.withPaper(bill, { number: null }); } };
    };
    const totalOf = async (bill: Document) => (await office.amounts(BILL, bill.id)).total;

    const first = await freight(909.09);
    expect(await says(first, BILL)).toBe('not_needed');
    expect(await bills.postBill(first)).toMatchObject(POSTED);
    expect(await totalOf(first)).toBe(1000);

    const second = await freight(910);
    expect(await says(second, BILL)).toBe('needed');
    const refused = await bills.postBill(second);
    expect(refused).toMatchObject(REFUSED);
    expect(refused.message).toMatch(/1,?001\.00.*1,?000\.00/s);

    expect(await approve(second, 'accountsManager', BILL)).toMatchObject(POSTED);
    expect(await says(second, BILL)).toBe('given');
    await second.to(909.5);
    expect(await bills.postBill(second)).toMatchObject(POSTED);
    expect([await totalOf(second), Number((await head(second, BILL)).approved_amount)]).toEqual([1000.45, 1001]);

    const another = await freight(910);
    expect(await approve(another, 'accountsManager', BILL)).toMatchObject(POSTED);
    await another.to(920);
    expect(await head(another, BILL)).toMatchObject({ approval: 'needed', approved_by: null, approved_amount: null });
    await another.to(909.5);
    expect(await bills.postBill(another)).toMatchObject(REFUSED);

    const order = await bills.bought({ lines: [{ item: 'DESK', quantity: 50, price: 100 }] });
    await bills.came(order.lines[0], 50);
    const [withGoods] = await bills.made(bills.bill(order));
    expect(await bills.addBillLine(withGoods, { category: office.idOf('Freight'), quantity: 1, price: 100 })).toMatchObject(POSTED);
    await bills.posted(withGoods);
    expect(await totalOf(withGoods)).toBe(5100);

    const rent = await office.draftPurchaseBill({ lines: [{ price: 2000 }, { quantity: -1, price: 1200 }] });
    await bills.posted(rent);
    expect(await totalOf(rent)).toBe(800);

    await bills.posted(await office.draftPurchaseBill({ kind: 'credit', lines: [{ price: 2000 }] }));
    expect(await bills.postBill(await office.draftPurchaseBill({ kind: 'opening', opening_amount: 8000, supplier_bill_number: 'OLD-1' }), 'accountsManager')).toMatchObject(POSTED);
  });

  it('EX-03-239 an approval, and another payment for the same order after it', async () => {
    await above({ payments: 10000 });
    const order = (quantity: number) => bills.bought({ lines: [{ item: 'DESK', quantity: 2 * quantity, price: 500 }] });
    const [a, b, c, d, e, f, g] = [await order(12), await order(5), await order(11), await order(8), await order(2), await order(11), await order(12)];
    const inAdvance = (...lines: [{ id: string }, number][]) => out.draftPayment({ amount: lines.reduce((sum, [, amount]) => sum + amount, 0), lines: lines.map(([{ id }, amount]) => ({ order: id, amount })) });
    const post = ({ id }: Document) => out.postPayment(id);
    /** What the approval keeps on the lines of the draft. */
    const kept = async ({ id }: Document) => (await office.rows(`${PAYMENT}_line`, { supplier_payment: id })).sort((x, y) => Number(x.line_number) - Number(y.line_number)).map(({ approved_above_order }) => approved_above_order ?? null);
    const refused = async (draft: Document, line: number, left: string, now: string, then: string) => {
      const answer = await post(draft);
      expect(answer).toMatchObject(REFUSED);
      expect(answer.message!.replace(/(?<=\d),(?=\d)/g, '')).toMatch(new RegExp(`^Line ${line}: ${left} USD is left to pay in advance on PO-\\d+ now, so the line is above it by ${now}\\. It was above it by ${then} when it was approved\\.`));
      expect(await says(draft)).toBe('needed');
    };

    const first = await inAdvance([a, 12000]);
    expect(await approve(first)).toMatchObject(POSTED);
    expect(await kept(first)).toEqual([0]);
    const second = await inAdvance([a, 9000]);
    expect(await post(second)).toMatchObject(POSTED);
    await refused(first, 1, '3000.00', '9000.00', '0.00');
    expect(await out.reversePayment(second.id)).toMatchObject(POSTED);
    expect(await post(first)).toMatchObject(POSTED);
    expect(await head(first)).toMatchObject({ approval: 'given', approved_amount: 12000 });

    const fifth = await inAdvance([b, 5500]);
    expect(await approve(fifth)).toMatchObject(POSTED);
    expect(await kept(fifth)).toEqual([500]);
    expect(await post(await inAdvance([b, 1000]))).toMatchObject(POSTED);
    await refused(fifth, 1, '4000.00', '1500.00', '500.00');
    expect(await approve(fifth)).toMatchObject(POSTED);
    expect(await kept(fifth)).toEqual([1500]);
    expect(await post(fifth)).toMatchObject(POSTED);

    const eighth = await inAdvance([c, 11000]);
    expect(await approve(eighth)).toMatchObject(POSTED);
    await bills.came(c.lines[0], 11);
    const half = await bills.billed(c);
    await refused(eighth, 1, '5500.00', '5500.00', '0.00');
    await change(`${PAYMENT}_line`, eighth.lines[0], { amount: 5500 });
    expect((await ask('accounts', 'POST', `${PAYMENT}_line`, { supplier_payment: eighth.id, payable: await out.itemOf(half.id), amount: 5500 })).ok).toBe(true);
    expect(await says(eighth)).toBe('given');
    expect(await post(eighth)).toMatchObject(POSTED);

    const tenth = await inAdvance([d, 4000], [e, 2500]);
    expect(await approve(tenth)).toMatchObject(POSTED);
    expect(await kept(tenth)).toEqual([0, 500]);
    await change(`${PAYMENT}_line`, tenth.lines[1], { amount: 2000 });
    await change(PAYMENT, tenth.id, { amount: 6000 });
    expect(await says(tenth)).toBe('not_needed');
    expect(await post(await inAdvance([d, 4300]))).toMatchObject(POSTED);
    await refused(tenth, 1, '3700.00', '300.00', '0.00');

    const twelfth = await inAdvance([f, 11000]);
    expect(await approve(twelfth)).toMatchObject(POSTED);
    expect(await office.press('erp_purchase_order', 'erp_close_purchase_order', f.id, 'purchasing')).toMatchObject(POSTED);
    await refused(twelfth, 1, '0.00', '11000.00', '0.00');

    const thirteenth = await inAdvance([g, 12000]);
    expect(await post(await inAdvance([g, 9000]))).toMatchObject(POSTED);
    const answer = await approve(thirteenth);
    expect(answer).toMatchObject(POSTED);
    expect(JSON.parse(JSON.stringify(answer.data).replace(/(?<=\d),(?=\d)/g, ''))).toEqual({
      document: thirteenth.number, amount: '12000.00 USD', left_over: '0.00 USD', orders: [{ line: 1, order: (await office.rows('erp_purchase_order', { id: g.id }))[0].order_number, amount: '12000.00 USD', left: '3000.00 USD', above: '9000.00 USD' }],
    });
    expect(await post(thirteenth)).toMatchObject(POSTED);
  });

  it('EX-03-243 what is left to pay in advance, and an approval over another', async () => {
    await above({ payments: 10000, bills: 50 });
    const order = (...prices: number[]) => bills.bought({ lines: prices.map((price) => ({ item: 'DESK', quantity: 1, price })) });
    const LINE = 'erp_purchase_order_line';
    const reopen = async ({ id }: Document) => expect(await office.press('erp_purchase_order', 'erp_reopen_purchase_order', id, 'purchasing')).toMatchObject(POSTED);
    const pays = async ({ id }: Document, amount: number) => { const draft = await out.draftPayment({ amount, lines: [{ order: id, amount }] }); return { draft, answer: await out.postPayment(draft.id) }; };
    const matched = async (deposit: Document, amount: number) => {
      await above({ bills: null });
      expect(await out.match([(await owed(amount)).id, deposit.id])).toMatchObject(POSTED);
      await above({ bills: 50 });
    };

    const h = await order(5000);
    const first = await pays(h, 3000);
    expect(first.answer).toMatchObject(POSTED);
    await matched(first.draft, 3000);
    expect((await pays(h, 5000)).answer).toMatchObject(POSTED);

    const k = await order(3000, 2000);
    await reopen(k);
    expect((await ask('purchasing', 'DELETE', `${LINE}/${k.lines[1]}`)).ok).toBe(true);
    const less = (await pays(k, 5000)).answer;
    expect(less).toMatchObject(REFUSED);
    expect(less.message).toMatch(/5,?000\.00 USD is more than the 3,?000\.00 that is left/);

    await above({ bills: null });
    const third = await paying(12000);
    const seventh = await paying(12000);
    await above({ bills: 50 });
    const lower = async ({ id, lines }: Document & { lines: string[] }, amount: number) => { await change(`${PAYMENT}_line`, lines[0], { amount }); await change(PAYMENT, id, { amount }); };
    expect([await approve(third), await approve(seventh)]).toMatchObject([POSTED, POSTED]);
    const before = await head(third);
    await lower(third, 11000);
    expect(await says(third)).toBe('given');
    expect(await approve(third)).toMatchObject(POSTED);
    const again = await head(third);
    expect([Number(again.approved_amount), again.approval]).toEqual([11000, 'given']);
    expect(String(again.approved_at) > String(before.approved_at)).toBe(true);
    await lower(third, 11500);
    expect(await head(third)).toMatchObject({ approval: 'needed', approved_by: null });

    const l = await order(5000);
    const fifth = await pays(l, 5000);
    expect(fifth.answer).toMatchObject(POSTED);
    await matched(fifth.draft, 10);
    const rest = (await pays(l, 10.01)).answer;
    expect(rest).toMatchObject(REFUSED);
    expect(rest.message).toMatch(/10\.01 USD is more than the 10\.00 that is left/);

    const m = await order(3000, 2000);
    await reopen(m);
    await change(LINE, m.lines[1], { price: 1000 }, 'purchasing');
    expect((await ask('purchasing', 'POST', LINE, { purchase_order: m.id, item: office.idOf('DESK'), quantity: 1, price: 4000 })).ok).toBe(true);
    expect((await pays(m, 5000)).answer).toMatchObject(POSTED);
    expect((await pays(m, 0.01)).answer).toMatchObject(REFUSED);

    await lower(seventh, 11000);
    await lower(seventh, 11500);
    expect(await head(seventh)).toMatchObject({ approval: 'given', approved_amount: 12000 });

    const tax = await office.rate(10);
    const goodsOf = await bills.bought({ lines: [{ item: 'DESK', quantity: 1, price: 99.99, tax }] });
    const bill = await office.draftPurchaseBill({ lines: [{ order_line: goodsOf.lines[0], quantity: 1, unit: 'H87' }, { price: 50.05, tax }] });
    expect(await says(bill, BILL)).toBe('needed');
    expect((await approve(bill, 'accountsManager', BILL)).data).toMatchObject({ amount: '55.05 USD' });
    const goodsLine = (await bills.billLines(bill)).find((line) => line.order_line)!;
    expect((await ask('accounts', 'DELETE', `${BILL}_line/${goodsLine.id}`)).ok).toBe(true);
    expect(await head(bill, BILL)).toMatchObject({ approval: 'needed', approved_by: null });
  });

  /** What the page of the draft reads: the payment, and its lines with the two numbers. */
  const page = async ({ id }: Document, by: Role = 'accountsManager') => {
    const read = (await ask(by, 'GET', `${PAYMENT}/${id}`)).data as { record: Record<string, unknown> };
    const lines = (await ask(by, 'GET', `${PAYMENT}_line?filter=${encodeURIComponent(JSON.stringify({ supplier_payment: id }))}&select=line_number,left_in_advance,above_order_now`)).data as { records: Record<string, unknown>[] };
    return { left_over: read.record.left_over_now ?? null, lines: lines.records.map(({ left_in_advance, above_order_now }) => [left_in_advance ?? null, above_order_now ?? null]) };
  };

  it('EX-03-248 what the draft says before it is approved', async () => {
    await above({ payments: 10000 });
    const order = async () => (await bills.bought({ lines: [{ item: 'DESK', quantity: 1, price: 12000 }] })).id;
    const drafted = async (id: string, amount = 12000) => out.draftPayment({ amount, lines: [{ order: id, amount }] });
    const posts = async (id: string, amount: number) => expect(await out.postPayment((await drafted(id, amount)).id)).toMatchObject(POSTED);
    const answers = async (draft: Document) => JSON.stringify((await approve(draft)).data).replace(/(?<=\d),(?=\d)/g, '');

    const n = await order();
    const draft = await drafted(n);
    expect(await says(draft)).toBe('needed');
    expect(await page(draft, 'accounts')).toEqual({ left_over: 0, lines: [[12000, 0]] });
    await posts(n, 9000);
    expect(await page(draft)).toEqual({ left_over: 0, lines: [[3000, 9000]] });
    expect(await answers(draft)).toMatch(/"amount":"12000.00 USD".*"left":"3000.00 USD","above":"9000.00 USD"/);

    const other = await order();
    const open = await drafted(other);
    expect(await page(open)).toEqual({ left_over: 0, lines: [[12000, 0]] });
    await posts(other, 9000);
    expect(await answers(open)).toMatch(/"left":"3000.00 USD","above":"9000.00 USD"/);

    await above({ payments: 100 });
    expect(await page(await out.draftPayment({ amount: 500 }))).toEqual({ left_over: 500, lines: [] });
  });

  it('EX-03-244 two ticked, and one of them refused', async () => {
    await above({ payments: 10000 });
    const bill = await owed(500);
    const credit = await bills.posted(await office.draftPurchaseBill({ kind: 'credit', lines: [{ price: 120 }] }));
    expect(await out.match([bill.id, credit.id])).toMatchObject(POSTED);
    const paid = await out.paid({ amount: 380, lines: [{ for: bill.id, amount: 380 }] });
    const open = async () => [await out.open(bill.id), await out.open(credit.id), await out.open(paid.id)];
    const [ofCredit, ofPayment] = (await out.settledOn(bill.id)).map(({ id }) => id as string);
    const [{ match_number }] = await office.rows('erp_payable_entry', { id: ofPayment });

    const refused = await out.undoTicked([ofCredit, ofPayment]);
    expect(refused).toMatchObject({ ok: false, status: 409, code: 'NONE_UNDONE' });
    expect(refused.message).toBe(`${match_number}: only the accounts manager undoes the match of money that was paid out, because the company has large payments approved.\nSo none of the ticked ones was undone.`);
    expect(await open()).toEqual([0, 0, 0]);
    expect(await out.undoTicked([ofCredit, ofPayment], 'accountsManager')).toMatchObject(POSTED);
    expect(await open()).toEqual([500, -120, -380]);

    expect(await out.match([bill.id, credit.id])).toMatchObject(POSTED);
    const again = (await out.settledOn(credit.id)).at(-1)!.match_number;
    const both = (await office.rows('erp_payable_entry', { match_number: again })).map(({ id }) => id as string);
    expect(both).toHaveLength(2);
    expect(await out.undoTicked(both)).toMatchObject(POSTED);
    expect(await open()).toEqual([500, -120, -380]);
    // Each that is refused is named, and the two entries of an Undo once.
    const undoings = (await office.rows('erp_payable_entry', { match_number: again })).filter(({ reverses }) => reverses).map(({ id }) => id as string);
    const [posted] = (await office.rows('erp_payable_entry', { source_record: bill.id })).filter(({ kind }) => kind === 'posted');
    const none = await out.undoTicked([both[0], ...undoings, posted.id]);
    expect(none.message!.split('\n').sort()).toEqual([
      `${again} has been undone already.`, `${again}: this entry undoes another one.`, `${posted.source_document_number} is neither a match nor a write-off, so there is nothing to undo.`, 'So none of the ticked ones was undone.',
    ].sort());
  });

  it('EX-03-237 who undoes the match of a payment', async () => {
    await above({ payments: 10000 });
    const NOT_THEIRS = { ok: false, status: 403, code: 'MONEY_FOR_MANAGER', message: expect.stringMatching(/^Only the accounts manager undoes the match of money that was paid out/) };
    /** The latest match of a document that nobody has undone. */
    const matchOf = async (desk: typeof out, document: string, kind = 'matched') => {
      const entries = await desk.settledOn(document);
      return entries.filter((entry) => entry.kind === kind && !entry.reverses && !entries.some(({ reverses }) => reverses === entry.id)).at(-1)!.id as string;
    };

    const bill = await owed(9000);
    const paid = await out.paid({ amount: 9000, lines: [{ for: bill.id, amount: 9000 }] });
    const both = async () => [await out.open(bill.id), await out.open(paid.id)];
    expect(await out.undo(await matchOf(out, bill.id))).toMatchObject(NOT_THEIRS);
    // From the entry of the payment it is the same match.
    expect(await out.undo(await matchOf(out, paid.id))).toMatchObject(NOT_THEIRS);
    expect(await both()).toEqual([0, 0]);
    expect(await out.undo(await matchOf(out, bill.id), 'accountsManager')).toMatchObject(POSTED);
    expect(await both()).toEqual([9000, -9000]);
    expect(await out.match([bill.id, paid.id])).toMatchObject(POSTED);
    expect(await out.undo(await matchOf(out, bill.id))).toMatchObject(NOT_THEIRS);
    expect(await both()).toEqual([0, 0]);

    const credit = await back.owes({ amount: -9000 });
    await back.paid({ kind: 'paid_back', amount: 9000, lines: [{ for: credit, amount: 9000 }] });
    expect(await back.undo(await matchOf(back, credit))).toMatchObject(NOT_THEIRS);
    expect(await back.open(credit)).toBe(0);

    const sold = await back.owes({ amount: 9000 });
    const received = await back.paid({ amount: 9000, lines: [{ for: sold, amount: 9000 }] });
    expect(await back.undo(await matchOf(back, sold))).toMatchObject(POSTED);
    expect([await back.open(sold), await back.open(received.id)]).toEqual([9000, -9000]);

    // The desks of the test company stand for the chairs of the example.
    const { bill: withDeposit, deposit } = await inAdvance();
    expect([await out.open(withDeposit.id), await out.open(deposit.id)]).toEqual([0, 0]);
    expect(await out.undo(await matchOf(out, withDeposit.id))).toMatchObject(NOT_THEIRS);
    expect(await out.open(withDeposit.id)).toBe(0);

    const short = await owed(1000);
    await out.paid({ amount: 995, lines: [{ for: short.id, amount: 995, written_off: 5, write_off_reason: 'bank_charge' }] });
    expect(await out.undo(await matchOf(out, short.id, 'written_off'))).toMatchObject(POSTED);
    expect(await out.open(short.id)).toBe(5);

    const larger = await owed(500);
    const theirs = await bills.posted(await office.draftPurchaseBill({ kind: 'credit', lines: [{ price: 120 }] }));
    const less = await out.paid({ amount: 380, lines: [{ for: larger.id, amount: 500 }, { for: theirs.id, amount: 120 }] });
    expect([await out.open(larger.id), await out.open(theirs.id), await out.open(less.id)]).toEqual([0, 0, 0]);
    expect(await out.undo(await matchOf(out, theirs.id))).toMatchObject(POSTED);
    expect([await out.open(larger.id), await out.open(theirs.id)]).toEqual([120, -120]);
    expect(await out.undo(await matchOf(out, less.id))).toMatchObject(NOT_THEIRS);

    await above({ payments: null });
    expect(await out.undo(await matchOf(out, bill.id))).toMatchObject(POSTED);
    expect(await both()).toEqual([9000, -9000]);
    await above({ payments: 0 });
    expect(await back.undo(await matchOf(back, credit))).toMatchObject(NOT_THEIRS);
  });

  /** An order over 649.00 that is paid in advance, received and billed. */
  const inAdvance = async (values: Record<string, unknown> = {}) => {
    const order = await bills.bought({ lines: [{ item: 'DESK', quantity: 10, price: 59, tax: await office.rate(10, `10 percent ${++rates}`) }] });
    const deposit = await out.paid({ amount: 649, lines: [{ order: order.id, amount: 649 }] });
    await bills.came(order.lines[0], 10);
    const [bill] = await bills.made(bills.bill(order));
    if (Object.keys(values).length) await change(BILL, bill.id, values);
    await bills.posted(bill);
    return { bill, deposit };
  };
  let rates = 0;

  it('EX-03-238 who writes off money that a payment took out', async () => {
    await above({ payments: 10000 });
    const NOT_THEIRS = { ok: false, status: 403, code: 'MONEY_FOR_MANAGER', message: expect.stringMatching(/^Only the accounts manager writes off money that was paid out/) };
    const { bill, deposit } = await inAdvance({ use_deposits: false });
    await out.paid({ amount: 649, lines: [{ for: bill.id, amount: 649 }] });
    expect([await out.open(bill.id), await out.open(deposit.id)]).toEqual([0, -649]);
    expect(await out.writeOff([deposit.id], 'bank_charge')).toMatchObject(NOT_THEIRS);
    // Another reason would not help, so this is what is said with it too.
    expect(await out.writeOff([deposit.id], 'small_difference')).toMatchObject(NOT_THEIRS);
    expect(await out.open(deposit.id)).toBe(-649);

    const next = await owed(700);
    expect(await out.writeOff([next.id, deposit.id], 'bank_charge')).toMatchObject(NOT_THEIRS);
    expect([await out.open(next.id), await out.open(deposit.id)]).toEqual([700, -649]);
    const uses = await out.draftPayment({ amount: 100, lines: [{ for: next.id, amount: 700 }, { for: deposit.id, amount: 600, written_off: 49, write_off_reason: 'bank_charge' }] });
    expect(await out.postPayment(uses.id)).toMatchObject(NOT_THEIRS);
    expect([await out.open(next.id), await out.open(deposit.id)]).toEqual([700, -649]);

    expect(await out.writeOff([deposit.id], 'bank_charge', 'accountsManager')).toMatchObject(POSTED);
    expect(await out.open(deposit.id)).toBe(0);
    expect(await out.undo((await out.settledOn(deposit.id)).find(({ kind }) => kind === 'written_off')!.id as string)).toMatchObject(POSTED);
    expect(await out.open(deposit.id)).toBe(-649);

    const returned = await out.draftPayment({ kind: 'received_back', amount: 634, lines: [{ for: deposit.id, amount: 634, written_off: 15, write_off_reason: 'bank_charge' }] });
    expect(await out.postPayment(returned.id)).toMatchObject(NOT_THEIRS);
    expect(await out.open(deposit.id)).toBe(-649);
    expect(await out.postPayment(returned.id, 'accountsManager')).toMatchObject(POSTED);
    expect([await out.open(deposit.id), await out.open(returned.id)]).toEqual([0, 0]);

    const short = await owed(1000);
    await out.paid({ amount: 995, lines: [{ for: short.id, amount: 995, written_off: 5, write_off_reason: 'bank_charge' }] });
    expect(await out.open(short.id)).toBe(0);

    const loose = await out.draftPayment({ amount: 500 });
    expect(await approve(loose)).toMatchObject(POSTED);
    expect(await out.postPayment(loose.id)).toMatchObject(POSTED);
    expect(await out.writeOff([loose.id], 'bank_charge')).toMatchObject(NOT_THEIRS);
    expect(await out.open(loose.id)).toBe(-500);

    const credit = await back.owes({ amount: -100 });
    const paidBack = await back.draftPayment({ kind: 'paid_back', amount: 105, lines: [{ for: credit, amount: 100 }] });
    expect(await approve(paidBack, 'accountsManager', 'erp_customer_payment')).toMatchObject(POSTED);
    expect(await back.postPayment(paidBack.id)).toMatchObject(POSTED);
    expect([await back.open(credit), await back.open(paidBack.id)]).toEqual([0, 5]);
    expect(await back.writeOff([paidBack.id], 'bank_charge')).toMatchObject(NOT_THEIRS);

    const sold = await back.owes({ amount: 100 });
    const received = await back.paid({ amount: 105, lines: [{ for: sold, amount: 100 }] });
    expect(await back.writeOff([received.id], 'bank_charge')).toMatchObject(POSTED);
    expect(await back.open(received.id)).toBe(0);

    await above({ payments: 0 });
    expect(await out.writeOff([loose.id], 'bank_charge')).toMatchObject(NOT_THEIRS);
    await above({ payments: null });
    expect(await out.writeOff([loose.id], 'bank_charge')).toMatchObject(POSTED);
    expect(await out.open(loose.id)).toBe(0);
  });

  it('a bill and a credit without money are for Accounts to undo, and money that a supplier paid back too', async () => {
    await above({ payments: 0 });
    const [bill, credit] = [await owed(400), await bills.posted(await office.draftPurchaseBill({ kind: 'credit', lines: [{ price: 400 }] }))];
    expect(await out.match([bill.id, credit.id])).toMatchObject(POSTED);
    const undo = async (document: string) => out.undo((await out.settledOn(document)).at(-1)!.id as string);
    expect(await undo(bill.id)).toMatchObject(POSTED);
    const money = await out.paid({ kind: 'received_back', amount: 400, lines: [{ for: credit.id, amount: 400 }] });
    expect(await undo(credit.id)).toMatchObject(POSTED);
    expect([await out.open(bill.id), await out.open(credit.id), await out.open(money.id)]).toEqual([400, -400, 400]);
  });

  describe('EX-03-234 what an approval is for', () => {
    beforeEach(() => above({ payments: 10000 }));
    const large = (by?: Role) => paying(12000, {}, by);
    const LINE = `${PAYMENT}_line`;

    it('rows 1 to 8, but for Copy, which payments do not have', async () => {
      const draft = await large('accountsManager');
      expect(await approve(draft, 'accounts')).toMatchObject({ ok: false, status: 403 });
      expect(await head(draft)).toMatchObject({ approval: 'needed', approved_by: null });
      expect(await approve(draft)).toMatchObject(POSTED);
      const approved = await head(draft);
      expect([approved.approval, Number(approved.approved_amount), approved.approved_by, approved.approved_at != null]).toEqual(['given', 12000, await manager(), true]);

      // Another payment like it needs one of its own.
      expect(await says(await large())).toBe('needed');

      await change(PAYMENT, draft.id, { amount: 11000 });
      await change(LINE, draft.lines[0], { amount: 11000 });
      expect(await says(draft)).toBe('given');
      await change(PAYMENT, draft.id, { amount: 12000.01 });
      expect(await head(draft)).toMatchObject({ approval: 'needed', approved_by: null, approved_at: null, approved_amount: null });
      await change(PAYMENT, draft.id, { amount: 12000 });
      expect(await says(draft)).toBe('needed');

      await change(LINE, draft.lines[0], { amount: 12000 });
      expect(await approve(draft)).toMatchObject(POSTED);
      const order = await bills.bought({ lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
      await change(LINE, draft.lines[0], { amount: 11500 });
      expect(await ask('accounts', 'POST', LINE, { supplier_payment: draft.id, order: order.id, amount: 500 })).toMatchObject(POSTED);
      expect(await head(draft)).toMatchObject({ approval: 'needed', approved_by: null });

      expect(await approve(draft)).toMatchObject(POSTED);
      expect(await takeBack(draft)).toMatchObject(POSTED);
      expect(await out.postPayment(draft.id)).toMatchObject(REFUSED);

      expect(await approve(draft)).toMatchObject(POSTED);
      expect(await out.postPayment(draft.id)).toMatchObject(POSTED);
      expect(await head(draft)).toMatchObject({ status: 'posted', approval: 'given', approved_by: await manager() });
      // Posted, it keeps the approval.
      expect(await takeBack(draft)).toMatchObject({ ok: false, code: 'ALREADY_POSTED' });
      // Reversing needs none.
      expect(await out.reversePayment(draft.id)).toMatchObject(POSTED);
    });

    it('row 9: none is needed', async () => {
      const draft = await paying(100);
      expect(await approve(draft)).toMatchObject({ ok: false, status: 409, code: 'NO_APPROVAL_NEEDED' });
      expect(await head(draft)).toMatchObject({ approval: 'not_needed', approved_by: null, approved_at: null, approved_amount: null });
    });

    it('rows 10 and 11: more is left over than when it was approved', async () => {
      const draft = await large();
      expect(await approve(draft)).toMatchObject(POSTED);
      await change(LINE, draft.lines[0], { amount: 11000 });
      expect(await says(draft)).toBe('needed');
      const refused = await out.postPayment(draft.id);
      expect(refused).toMatchObject(REFUSED);
      expect(refused.message).toMatch(/1,?000\.00.*0\.00 left over/s);
      await change(PAYMENT, draft.id, { amount: 11000 });
      expect(await head(draft)).toMatchObject({ approval: 'given', approved_at: expect.anything() });
      expect(await out.postPayment(draft.id)).toMatchObject(POSTED);
    });

    it('row 12: a credit that is used leaves something over', async () => {
      const [bill, credit] = [await owed(100), await bills.posted(await office.draftPurchaseBill({ kind: 'credit', lines: [{ price: 50 }] }))];
      const draft = await out.draftPayment({ amount: 100, lines: [{ for: bill.id, amount: 100 }, { for: credit.id, amount: 50 }] });
      expect(await says(draft)).toBe('needed');
      const refused = await out.postPayment(draft.id);
      expect(refused).toMatchObject(REFUSED);
      expect(refused.message).toMatch(/50\.00 USD over/);
    });
  });

  describe('Rule 95', () => {
    it('a company that asks for no approval sees nothing of it', async () => {
      const [draft, bill] = [await out.draftPayment({ amount: 1e6 }), await office.draftPurchaseBill({ lines: [{ price: 1e6 }] })];
      expect([await says(draft), await says(bill, BILL)]).toEqual([null, null]);
      expect(await approve(draft)).toMatchObject({ ok: false, code: 'NO_APPROVAL_NEEDED' });
      expect(await out.postPayment(draft.id)).toMatchObject(POSTED);
      await bills.posted(bill);
      expect([await says(draft), await says(bill, BILL)]).toEqual([null, null]);
    });

    it('zero means that everything of the kind needs one, and nothing that comes in', async () => {
      await above({ payments: 0, bills: 0 });
      const [draft, bill] = [await out.draftPayment({ amount: 0.01, lines: [] }), await office.draftPurchaseBill({ lines: [{ price: 0.01 }] })];
      expect([await says(draft), await says(bill, BILL)]).toEqual(['needed', 'needed']);
      await bills.withPaper(bill);
      expect([await out.postPayment(draft.id), await bills.postBill(bill)]).toMatchObject([REFUSED, REFUSED]);
      expect(await out.postPayment((await out.draftPayment({ kind: 'received_back', amount: 9e5 })).id)).toMatchObject(POSTED);
    });

    it('Post uses Settings as they are then, and a refused draft says from then on that it needs one', async () => {
      const draft = await paying(500);
      expect(await says(draft)).toBe(null);
      await above({ payments: 400 });
      expect(await out.postPayment(draft.id)).toMatchObject(REFUSED);
      expect(await head(draft)).toMatchObject({ status: 'draft', approval: 'needed' });
      await above({ payments: 500 });
      expect(await out.postPayment(draft.id)).toMatchObject(POSTED);
      expect(await says(draft)).toBe('not_needed');
    });

    it('another supplier or kind takes the approval off, and another note does not', async () => {
      await above({ payments: 100 });
      const drafts = [await out.draftPayment({ amount: 500 }), await out.draftPayment({ amount: 500 })];
      for (const draft of drafts) expect(await approve(draft)).toMatchObject(POSTED);
      for (const draft of drafts) await change(PAYMENT, draft.id, { note: 'By Friday', amount: 499 });
      expect(await Promise.all(drafts.map((draft) => says(draft)))).toEqual(['given', 'given']);
      await change(PAYMENT, drafts[0].id, { supplier: office.idOf('PAINTCO') });
      expect(await head(drafts[0])).toMatchObject({ approval: 'needed', approved_by: null, approved_left_over: null });
      await change(PAYMENT, drafts[1].id, { kind: 'received_back' });
      expect(await head(drafts[1])).toMatchObject({ approval: 'not_needed', approved_by: null });
      await change(PAYMENT, drafts[1].id, { kind: 'paid' });
      expect(await says(drafts[1])).toBe('needed');
    });

    it('a line that names an order takes it off with a higher amount only', async () => {
      await above({ payments: 100 });
      const order = await bills.bought({ lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
      const draft = await out.draftPayment({ amount: 600, lines: [{ order: order.id, amount: 600 }] });
      expect(await approve(draft)).toMatchObject(POSTED);
      await change(PAYMENT, draft.id, { amount: 500 });
      await change(`${PAYMENT}_line`, draft.lines[0], { amount: 500 });
      expect(await says(draft)).toBe('given');
      await change(`${PAYMENT}_line`, draft.lines[0], { amount: 500.01 });
      expect(await head(draft)).toMatchObject({ approval: 'needed', approved_by: null });
    });

    it('another order on the same line takes it off, for the same amount too', async () => {
      await above({ payments: 100 });
      const order = () => bills.bought({ lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
      const [first, second] = [await order(), await order()];
      const draft = await out.draftPayment({ amount: 600, lines: [{ order: first.id, amount: 600 }] });
      expect(await approve(draft)).toMatchObject(POSTED);
      await change(`${PAYMENT}_line`, draft.lines[0], { order: second.id });
      expect(await head(draft)).toMatchObject({ approval: 'needed', approved_by: null, approved_amount: null });
    });

    it('goods that are billed before they come are not to pay in advance as well', async () => {
      const order = await bills.bought({ lines: [{ item: 'DESK', quantity: 10, price: 59, tax: await office.rate(10) }] });
      await bills.came(order.lines[0], 2);
      const [bill] = await bills.made(bills.bill(order));
      const [line] = await bills.billLines(bill);
      expect(await bills.editBillLine(line.id, { quantity: 5 })).toMatchObject(POSTED);
      await bills.posted(bill);
      await above({ payments: 10000 });
      const pays = async (amount: number) => out.postPayment((await out.draftPayment({ amount, lines: [{ order: order.id, amount }] })).id);
      expect(await pays(324.51)).toMatchObject(REFUSED);
      expect(await pays(324.5)).toMatchObject(POSTED);
    });

    it('a deleted line changes what the draft says', async () => {
      await above({ payments: 1000, bills: 1000 });
      const draft = await paying(100);
      expect(await says(draft)).toBe('not_needed');
      expect(await ask('accounts', 'DELETE', `${PAYMENT}_line/${draft.lines[0]}`)).toMatchObject(POSTED);
      expect(await says(draft)).toBe('needed');
      const bill = await office.draftPurchaseBill({ lines: [{ price: 700 }, { price: 700 }] });
      expect(await says(bill, BILL)).toBe('needed');
      expect(await ask('accounts', 'DELETE', `${BILL}_line/${bill.lines[1]}`)).toMatchObject(POSTED);
      expect(await says(bill, BILL)).toBe('not_needed');
      const credit = await back.owes({ amount: -100 });
      const back_to = await back.draftPayment({ kind: 'paid_back', amount: 100, lines: [{ for: credit, amount: 100 }] });
      expect(await says(back_to, 'erp_customer_payment')).toBe('not_needed');
      expect(await ask('accounts', 'DELETE', `erp_customer_payment_line/${back_to.lines[0]}`)).toMatchObject(POSTED);
      expect(await says(back_to, 'erp_customer_payment')).toBe('needed');
      // And with all of it gone nothing is in the way.
      expect(await ask('accounts', 'DELETE', `${BILL}/${bill.id}`)).toMatchObject(POSTED);
    });

    it('lines that come at once, the last of them for goods', async () => {
      await above({ bills: 1000 });
      const order = await bills.bought({ lines: [{ item: 'DESK', quantity: 5, price: 100 }] });
      await bills.came(order.lines[0], 5);
      const [bill] = await bills.made(bills.bill(order));
      expect(await says(bill, BILL)).toBe('not_needed');
      const [goodsLine] = await bills.billLines(bill);
      await change(`${BILL}_line`, goodsLine.id, { quantity: 2 });
      const freight = { purchase_bill: bill.id, category: office.idOf('Freight'), quantity: 1, price: 600 };
      const more = { purchase_bill: bill.id, order_line: order.lines[0], quantity: 3, price: 100 };
      const operations = [freight, freight, more].map((data) => ({ object: `${BILL}_line`, action: 'create', data }));
      expect(await office.call('accounts', 'POST', '/batch', { operations, atomic: true })).toMatchObject({ ok: true });
      expect(await bills.billLines(bill)).toHaveLength(4);
      expect(await says(bill, BILL)).toBe('needed');
    });

    it('Pay and Propose say it on what they made', async () => {
      const bill = await owed(1500);
      await above({ payments: 1000 });
      const answer = await bills.pay([await out.itemOf(bill.id)]);
      expect(answer).toMatchObject(POSTED);
      const [made] = await office.rows(PAYMENT);
      expect(made.approval).toBe('needed');
      expect(await ask('accounts', 'DELETE', `${PAYMENT}/${made.id}`)).toMatchObject(POSTED);
      const small = await out.draftPayment({ amount: 900 });
      expect(await says(small)).toBe('needed');
      expect(await out.propose(small.id)).toMatchObject(POSTED);
      expect(await says(small)).toBe('not_needed');
    });

    it('goods with the same tax rate that a person adds can move a cent of the tax', async () => {
      await above({ bills: 50 });
      const tax = await office.rate(10);
      const order = await bills.bought({ lines: [{ item: 'DESK', quantity: 1, price: 0.04, tax }] });
      const bill = await office.draftPurchaseBill({ lines: [{ price: 50.01, tax }] });
      expect((await approve(bill, 'accountsManager', BILL)).data).toMatchObject({ amount: '55.01 USD' });
      expect(await bills.addBillLine(bill, { order_line: order.lines[0], quantity: 1, unit: 'H87' })).toMatchObject(POSTED);
      expect(await head(bill, BILL)).toMatchObject({ approval: 'needed', approved_by: null });
      expect((await approve(bill, 'accountsManager', BILL)).data).toMatchObject({ amount: '55.02 USD' });
      await bills.withPaper(bill);
      expect(await bills.postBill(bill)).toMatchObject(POSTED);
    });

    it('tax that is typed over counts', async () => {
      const tax = await office.rate(10);
      await above({ bills: 1000 });
      const bill = await office.draftPurchaseBill({ lines: [{ price: 909.09, tax }] });
      expect(await says(bill, BILL)).toBe('not_needed');
      expect(await bills.typeTax(bill, 90.92)).toMatchObject(POSTED);
      expect(await says(bill, BILL)).toBe('needed');
      await bills.withPaper(bill);
      expect(await bills.postBill(bill)).toMatchObject(REFUSED);
    });

    it('Accept Difference and Approve do not take each other away', async () => {
      await above({ bills: 1000 });
      const order = await bills.bought({ lines: [{ item: 'DESK', quantity: 1, price: 100 }] });
      await bills.came(order.lines[0], 1);
      const bill = await office.draftPurchaseBill({ lines: [{ order_line: order.lines[0], quantity: 1, unit: 'H87', price: 120 }, { price: 1500 }] });
      await bills.withPaper(bill);
      expect(await approve(bill, 'accountsManager', BILL)).toMatchObject(POSTED);
      expect(await bills.accept(bill)).toMatchObject(POSTED);
      expect(await says(bill, BILL)).toBe('given');
      expect(await bills.postBill(bill)).toMatchObject(POSTED);
    });

    it('another currency on a payment without lines, and another customer, take the approval off', async () => {
      await office.exchange('EUR', 0.92, '2020-01-01');
      await above({ payments: 100 });
      const TAKEN = { approval: 'needed', approved_by: null, approved_at: null, approved_amount: null, approved_left_over: null };
      const dollars = await out.draftPayment({ amount: 500 });
      expect(await approve(dollars)).toMatchObject(POSTED);
      await change(PAYMENT, dollars.id, { currency: 'EUR', account_amount: 500 });
      expect(await head(dollars)).toMatchObject(TAKEN);

      const object = 'erp_customer_payment';
      const back_to = await back.draftPayment({ kind: 'paid_back', amount: 500 });
      expect(await approve(back_to, 'accountsManager', object)).toMatchObject(POSTED);
      await change(object, back_to.id, { customer: office.idOf('SOUTH') });
      expect(await head(back_to, object)).toMatchObject(TAKEN);
    });

    it('the rate is that of the date of the payment', async () => {
      await office.exchange('EUR', 0.5, '2020-01-01');
      await office.exchange('EUR', 2, day(-1));
      await above({ payments: 1000 });
      const [earlier, today] = [await out.draftPayment({ amount: 600, currency: 'EUR', account_amount: 600, date: day(-5) }), await out.draftPayment({ amount: 600, currency: 'EUR', account_amount: 600 })];
      for (const [draft, reasons] of [[earlier, /1,?200\.00 USD/], [today, /^(?!.*300\.00)/s]] as const) expect(await out.postPayment(draft.id)).toMatchObject({ ...REFUSED, message: expect.stringMatching(reasons) });
    });

    it('what is written off is not paid, so it does not count', async () => {
      await above({ payments: 995 });
      const bill = await owed(1000);
      const draft = await out.draftPayment({ amount: 995, lines: [{ for: bill.id, amount: 995, written_off: 5, write_off_reason: 'bank_charge' }] });
      expect(await says(draft)).toBe('not_needed');
      expect(await out.postPayment(draft.id)).toMatchObject(POSTED);
    });

    it('with zero, also less than a cent of the company needs one', async () => {
      await office.exchange('KRW', 1400, '2020-01-01');
      await above({ payments: 0 });
      const draft = await paying(1, { currency: 'KRW', account_amount: 0.01 });
      expect(await says(draft)).toBe('needed');
      expect(await out.postPayment(draft.id)).toMatchObject({ ...REFUSED, message: expect.stringMatching(/^Every payment that takes money out needs an approval, whatever its amount\./) });
    });

    it('goods without an order are goods too', async () => {
      await above({ bills: 100 });
      const movement = await office.receive('MAIN', [{ item: 'DESK', quantity: 2, unit_cost: 90 }], { supplier: office.idOf('MILL') });
      const [bill] = await bills.made(bills.billGoods(movement));
      expect(await bills.addBillLine(bill, { category: office.idOf('Freight'), quantity: 1, price: 100 })).toMatchObject(POSTED);
      expect(await says(bill, BILL)).toBe('not_needed');
      await bills.posted(bill);
    });

    it('a line that is billed far beyond its order leaves nothing, and takes nothing from the next one', async () => {
      const order = await bills.bought({ lines: [{ item: 'DESK', quantity: 10, price: 100 }, { item: 'OIL', quantity: 5, price: 100 }] });
      await bills.came(order.lines[0], 4);
      const [bill] = await bills.made(bills.bill(order));
      const [line] = await bills.billLines(bill);
      expect(await bills.editBillLine(line.id, { quantity: 30 })).toMatchObject(POSTED);
      await bills.withPaper(bill);
      expect(await bills.accept(bill)).toMatchObject(POSTED);
      expect(await bills.postBill(bill)).toMatchObject(POSTED);
      await above({ payments: 10000 });
      const pays = async (amount: number) => out.postPayment((await out.draftPayment({ amount, lines: [{ order: order.id, amount }] })).id);
      expect(await pays(500.01)).toMatchObject(REFUSED);
      expect(await pays(500)).toMatchObject(POSTED);
    });

    it('Post compares with what was approved, also where no hook saw the change', async () => {
      await above({ payments: 100 });
      const bill = await owed(900);
      const draft = await out.draftPayment({ amount: 500, lines: [{ for: bill.id, amount: 500 }] });
      expect(await approve(draft)).toMatchObject(POSTED);
      // As a program of the installation writes, past the hooks that take the approval off.
      await office.write(PAYMENT, { id: draft.id, amount: 900 });
      await office.write(`${PAYMENT}_line`, { id: draft.lines[0], amount: 900 });
      expect(await head(draft)).toMatchObject({ approval: 'given', approved_amount: 500 });
      const refused = await out.postPayment(draft.id);
      expect(refused).toMatchObject(REFUSED);
      expect(refused.message).toMatch(/900\.00.*500\.00/s);
    });

    it('nobody writes an approval but with the buttons', async () => {
      await above({ payments: 100 });
      const draft = await out.draftPayment({ amount: 500 });
      for (const by of ['accounts', 'accountsManager'] as const) await ask(by, 'PATCH', `${PAYMENT}/${draft.id}`, { approval: 'given', approved_amount: 500, approved_left_over: 500, approved_at: new Date().toISOString() });
      expect(await head(draft)).toMatchObject({ approval: 'needed', approved_amount: null });
      const own = await out.draftPayment({ amount: 500, approval: 'not_needed', approved_amount: 500 });
      expect(await head(own)).toMatchObject({ approval: 'needed', approved_amount: null });

      const order = await bills.bought({ lines: [{ item: 'DESK', quantity: 1, price: 100 }] });
      const line = async (id: string) => (await office.rows(`${PAYMENT}_line`, { id }))[0].approved_above_order ?? null;
      const advance = await out.draftPayment({ amount: 500, lines: [{ order: order.id, amount: 500 }] });
      for (const by of ['accounts', 'accountsManager'] as const) await ask(by, 'PATCH', `${PAYMENT}_line/${advance.lines[0]}`, { approved_above_order: 400 });
      await ask('accountsManager', 'POST', `${PAYMENT}_line/import`, { format: 'json', writeMode: 'update', matchFields: ['id'], rows: [{ id: advance.lines[0], approved_above_order: 400 }] });
      expect(await line(advance.lines[0])).toBeNull();
      const added = await ask('accounts', 'POST', `${PAYMENT}_line`, { supplier_payment: draft.id, order: order.id, amount: 300, approved_above_order: 400 });
      expect((await office.rows(`${PAYMENT}_line`, { supplier_payment: draft.id })).map((one) => one.approved_above_order ?? null), added.message).toEqual(added.ok ? [null] : []);
    });

    it('Approve answers what is left over, and of a bill what its lines without goods come to with tax', async () => {
      await above({ payments: 100, bills: 100 });
      const paidBack = await back.draftPayment({ kind: 'paid_back', amount: 500 });
      expect((await approve(paidBack, 'accountsManager', 'erp_customer_payment')).data).toEqual({ document: paidBack.number, amount: '500.00 USD', left_over: '500.00 USD' });
      const bill = await office.draftPurchaseBill({ lines: [{ price: 200, tax: await office.rate(10) }] });
      expect((await approve(bill, 'accountsManager', BILL)).data).toMatchObject({ amount: '220.00 USD' });
    });

    describe('approves what was read (rule 95)', () => {
      const press = ({ id }: Document, params: Record<string, unknown>, object = PAYMENT) => office.press(object, `erp_approve_${object.slice(4)}`, id, 'accountsManager', params);
      const untouched = { approved_by: null, approved_at: null, approved_amount: null };
      const CHANGED = { ok: false, status: 409, code: 'CHANGED_SINCE_READ' };

      it('EX-03-277: a payment that changed after the page was read', async () => {
        await above({ payments: 1000 });
        const draft = await out.draftPayment({ amount: 1500 });
        const page = await office.asRead(PAYMENT, draft.id);
        await change(PAYMENT, draft.id, { amount: 1900 });
        const refused = await press(draft, page);
        expect(refused).toMatchObject(CHANGED);
        expect(refused.message).toContain(draft.number);
        expect(await head(draft)).toMatchObject({ ...untouched, approval: 'needed' });
        expect(await press(draft, await office.asRead(PAYMENT, draft.id))).toMatchObject({ ok: true, data: { amount: '1900.00 USD' } });
        expect(Number((await head(draft)).approved_amount)).toBe(1900);
      });

      it('a press that does not name what was read is refused, and says where to press', async () => {
        await above({ payments: 100 });
        const draft = await out.draftPayment({ amount: 500 });
        for (const params of [{}, { updated_at: null }, { updated_at: '' }]) expect(await press(draft, params)).toMatchObject({ ...CHANGED, message: expect.stringContaining('Open its page') });
        expect((await press(draft, { updated_at: 'yesterday' })).ok).toBe(false);
        expect(await press(draft, { updated_at: new Date(Date.now() + 60_000).toISOString() })).toMatchObject(CHANGED);
        expect(await head(draft)).toMatchObject(untouched);
      });

      it('a line that is added, changed or deleted counts as a change of the draft, and so does any other field of it', async () => {
        await above({ payments: 100 });
        const [one, two] = [(await owed(300)).id, (await owed(200)).id];
        const draft = await out.draftPayment({ amount: 500, lines: [{ for: one, amount: 300 }] });
        const after = async (does: () => Promise<unknown>) => {
          const page = await office.asRead(PAYMENT, draft.id);
          await does();
          expect(await press(draft, page)).toMatchObject(CHANGED);
          expect(await approve(draft)).toMatchObject({ ok: true });
        };
        const [payable] = await office.rows('erp_payable', { source_record: two });
        await after(async () => expect(await ask('accounts', 'POST', `${PAYMENT}_line`, { supplier_payment: draft.id, payable: payable.id, amount: 200 })).toMatchObject({ ok: true }));
        await after(() => change(`${PAYMENT}_line`, draft.lines[0], { amount: 250 }));
        await after(async () => expect(await ask('accounts', 'DELETE', `${PAYMENT}_line/${draft.lines[0]}`)).toMatchObject({ ok: true }));
        await after(() => change(PAYMENT, draft.id, { note: 'By cheque' }));
      });

      it('it holds for money that goes back to a customer and for a bill, a tax that is typed over too', async () => {
        await above({ payments: 100, bills: 100 });
        const paidBack = await back.draftPayment({ kind: 'paid_back', amount: 500 });
        const bill = await office.draftPurchaseBill({ lines: [{ price: 200, tax: await office.rate(10) }] });
        const pages = [await office.asRead('erp_customer_payment', paidBack.id), await office.asRead(BILL, bill.id)];
        await change('erp_customer_payment', paidBack.id, { amount: 600 });
        expect(await bills.typeTax(bill, 21)).toMatchObject({ ok: true });
        expect(await press(paidBack, pages[0], 'erp_customer_payment')).toMatchObject(CHANGED);
        expect(await press(bill, pages[1], BILL)).toMatchObject(CHANGED);
        expect(await approve(paidBack, 'accountsManager', 'erp_customer_payment')).toMatchObject({ ok: true });
        expect(await approve(bill, 'accountsManager', BILL)).toMatchObject({ ok: true });
      });
    });

    it('the page says what is to be approved only of a draft that needs it as things are now, and nothing of it is stored', async () => {
      const shown = async ({ id }: Document, by: Role = 'accountsManager') => ((await ask(by, 'GET', `${PAYMENT}/${id}`)).data as { record: Record<string, unknown> }).record.left_over_now ?? null;
      const draft = await out.draftPayment({ amount: 500 });
      expect(await shown(draft)).toBeNull();
      await above({ payments: 100 });
      expect(await shown(draft)).toBe(500);
      expect(await shown(draft, 'purchasing')).toBe(500);
      // As the page reads it after a save.
      const { data } = await ask('accountsManager', 'GET', `${PAYMENT}?top=1&filter=${encodeURIComponent(JSON.stringify(['id', '=', draft.id]))}`);
      expect((data as { records: unknown[] }).records).toMatchObject([{ left_over_now: 500 }]);
      await ask('accountsManager', 'PATCH', `${PAYMENT}/${draft.id}`, { left_over_now: 1, amount: 400 });
      expect(await shown(draft)).toBe(400);
      expect(await approve(draft)).toMatchObject(POSTED);
      expect(await out.postPayment(draft.id)).toMatchObject(POSTED);
      expect(await shown(draft)).toBeNull();
      await above({ payments: 1000 });
      expect(await shown(await paying(500))).toBeNull();
    });

    it('the page shows them too when the draft has an approval, and when it says that it needs none', async () => {
      const id = (await bills.bought({ lines: [{ item: 'DESK', quantity: 1, price: 500 }] })).id;
      await above({ payments: 1000 });
      const draft = await out.draftPayment({ amount: 500, lines: [{ order: id, amount: 500 }] });
      expect([await says(draft), await page(draft)]).toEqual(['not_needed', { left_over: null, lines: [[null, null]] }]);
      expect(await out.postPayment((await out.draftPayment({ amount: 300, lines: [{ order: id, amount: 300 }] })).id)).toMatchObject(POSTED);
      const shown = { left_over: 0, lines: [[200, 300]] };
      expect([await says(draft), await page(draft)]).toEqual(['not_needed', shown]);
      expect(await approve(draft)).toMatchObject(POSTED);
      expect([await says(draft), await page(draft)]).toEqual(['given', shown]);
    });

    it('who does not see purchase prices reads what is left over, and nothing of the orders', async () => {
      const holding = async (permission_set: string) => {
        const email = `${permission_set}@example.com`;
        (office.tokens as Record<string, unknown>)[email] = await office.stack.signUp(email);
        const [{ id: user_id }] = await office.rows('sys_user', { email });
        await office.stack.seed('sys_user_permission_set', [{ user_id, permission_set }]);
        return email as Role;
      };
      const reader = await holding(own.name);
      await above({ payments: 100 });
      const id = (await bills.bought({ lines: [{ item: 'DESK', quantity: 1, price: 100 }] })).id;
      const draft = await out.draftPayment({ amount: 500, lines: [{ order: id, amount: 300 }] });
      expect(await approve(draft)).toMatchObject(POSTED);
      expect(await page(draft)).toEqual({ left_over: 200, lines: [[100, 200]] });
      expect(await page(draft, reader)).toEqual({ left_over: 200, lines: [[null, null]] });
      const read = async (by: Role) => ((await ask(by, 'GET', `${PAYMENT}_line?filter=${encodeURIComponent(JSON.stringify({ supplier_payment: draft.id }))}&limit=500`)).data as { records: Record<string, unknown>[] }).records[0];
      expect(await read('accountsManager')).toMatchObject({ approved_above_order: 200 });
      for (const line of [await read(reader), ((await ask(reader, 'GET', `${PAYMENT}_line/${draft.lines[0]}`)).data as { record: Record<string, unknown> }).record])
        expect([Number(line.amount), ...['approved_above_order', 'left_in_advance', 'above_order_now'].map((field) => line[field] ?? null)]).toEqual([300, null, null, null]);
      // The buttons read these fields themselves, and are there all the same.
      const [poster, approver] = [await holding(ownAccounts.name), await holding(ownManager.name)];
      expect(await out.postPayment(draft.id, poster)).toMatchObject(POSTED);

      // What Post refuses, and what Approve answers, say no amount of the order either.
      const other = await bills.bought({ lines: [{ item: 'DESK', quantity: 1, price: 730 }] });
      const pays = (amount: number) => out.draftPayment({ amount, lines: [{ order: other.id, amount }] });
      const number = (await office.rows('erp_purchase_order', { id: other.id }))[0].order_number;
      const [large, small] = [await pays(800), await pays(50)];
      const refused = async (by: Role) => {
        const answer = await out.postPayment(large.id, by);
        expect(answer).toMatchObject(REFUSED);
        return answer.message!.split('\n').filter((line) => /PO-/.test(line));
      };
      expect(await refused(poster)).toEqual([`Line 1: 800.00 USD is more than is left to pay in advance on ${number}.`]);
      expect(await refused('accounts')).toEqual([`Line 1: 800.00 USD is more than the 730.00 that is left to pay in advance on ${number}.`]);
      expect((await approve(large, approver)).data).toEqual({ document: (await head(large)).payment_number, amount: '800.00 USD', left_over: '0.00 USD' });
      expect((await approve(large)).data).toMatchObject({ orders: [{ line: 1, left: '730.00 USD', above: '70.00 USD' }] });
      // Expected Cost comes with Accounts; its amount comes with See Costs.
      const expected = async (by: Role) => ((await ask(by, 'GET', 'erp_purchase_order_cost?limit=500')).data as { records: Record<string, unknown>[] }).records.map(({ amount }) => amount ?? null);
      for (const by of [poster, approver]) expect(new Set(await expected(by))).toEqual(new Set([null]));
      expect(await expected('accounts')).toContain(730);
      expect(await out.postPayment(small.id)).toMatchObject(POSTED);
      expect(await refused(poster)).toEqual([`Line 1 is further above what is left to pay in advance on ${number} than when it was approved.`]);
      expect((await refused('accounts'))[0]).toContain('680.00 USD is left to pay in advance');
    });

    it('an approval from before the update keeps nothing on its lines, and that counts as zero', async () => {
      await above({ payments: 100 });
      const id = (await bills.bought({ lines: [{ item: 'DESK', quantity: 1, price: 500 }] })).id;
      const approved = async (amount: number) => {
        const draft = await out.draftPayment({ amount, lines: [{ order: id, amount }] });
        expect(await approve(draft)).toMatchObject(POSTED);
        await office.write(`${PAYMENT}_line`, { id: draft.lines[0], approved_above_order: null });
        return draft;
      };
      const [more, within] = [await approved(501), await approved(500)];
      expect(await out.postPayment(more.id)).toMatchObject(REFUSED);
      expect(await out.postPayment(within.id)).toMatchObject(POSTED);
    });

    it('a payment back to a customer shows what is left over', async () => {
      await above({ payments: 100 });
      const CUSTOMER = 'erp_customer_payment';
      const shown = async ({ id }: Document) => ((await ask('accountsManager', 'GET', `${CUSTOMER}/${id}`)).data as { record: Record<string, unknown> }).record.left_over_now ?? null;
      expect(await shown(await back.draftPayment({ kind: 'paid_back', amount: 500 }))).toBe(500);
      expect(await shown(await back.draftPayment({ amount: 500 }))).toBeNull();
    });

    it('what an approval keeps on a line goes with the approval', async () => {
      await above({ payments: 100 });
      const order = await bills.bought({ lines: [{ item: 'DESK', quantity: 1, price: 100 }] });
      const draft = await out.draftPayment({ amount: 500, lines: [{ order: order.id, amount: 500 }] });
      const line = async () => (await office.rows(`${PAYMENT}_line`, { id: draft.lines[0] }))[0].approved_above_order ?? null;
      expect(await approve(draft)).toMatchObject(POSTED);
      expect(await line()).toBe(400);
      expect(await takeBack(draft)).toMatchObject(POSTED);
      expect(await line()).toBeNull();
      expect(await approve(draft)).toMatchObject(POSTED);
      await change(PAYMENT, draft.id, { amount: 501 });
      expect([await says(draft), await line()]).toEqual(['needed', null]);
    });

    it('a new approval is for what the draft says now, also when the line was further above its order before', async () => {
      await above({ payments: 100 });
      const order = (await bills.bought({ lines: [{ item: 'DESK', quantity: 1, price: 1000 }] })).id;
      const pays = async (amount: number) => { const draft = await out.draftPayment({ amount, lines: [{ order, amount }] }); expect(await approve(draft)).toMatchObject(POSTED); return draft; };
      const other = await pays(500);
      expect(await out.postPayment(other.id)).toMatchObject(POSTED);
      const draft = await pays(1000);
      const kept = async () => Number((await office.rows(`${PAYMENT}_line`, { id: draft.lines[0] }))[0].approved_above_order);
      expect(await kept()).toBe(500);
      expect(await out.reversePayment(other.id)).toMatchObject(POSTED);
      expect(await approve(draft)).toMatchObject(POSTED);
      expect(await kept()).toBe(0);
      expect(await out.postPayment((await pays(400)).id)).toMatchObject(POSTED);
      expect(await out.postPayment(draft.id)).toMatchObject(REFUSED);
    });

    it('there is nothing to take back from what nobody approved', async () => {
      await above({ payments: 100 });
      expect(await takeBack(await out.draftPayment({ amount: 500 }))).toMatchObject({ ok: false, status: 409, code: 'NOT_APPROVED' });
    });

    it('what is left to pay in advance: goods that a reversed receipt brought, less a discount, and nothing for a line without a price', async () => {
      await above({ payments: 10000 });
      const order = await bills.bought({ lines: [{ item: 'DESK', quantity: 10, price: 100, discount: 5 }, { item: 'OIL', quantity: 7, price: null }] });
      const received = await bills.came(order.lines[0], 10);
      const pays = async (amount: number) => out.postPayment((await out.draftPayment({ amount, lines: [{ order: order.id, amount }] })).id);
      expect(await pays(950.01)).toMatchObject(REFUSED);
      await goods(office).reversed('purchase', received);
      expect(await pays(950.01)).toMatchObject(REFUSED);
      expect(await pays(950)).toMatchObject(POSTED);
    });

    it.each([[30.455, 'EX-03-252: the total of the order, in advance'], [30.457, 'EX-03-252, the other case: a roll whose length is rounded up']])('a roll of %f m: %s', async (metres) => {
      const code = `CABLE-${metres}`;
      const cable = await office.create('masterData', 'erp_item', { code, name: 'Cable', base_unit: 'MTR', decimals: 2 });
      office.know(code, cable.id);
      await office.create('masterData', 'erp_item_unit', { item: cable.id, unit: 'XRO', base_units_per_unit: metres });
      await above({ payments: 10000 });
      const ordered = () => bills.bought({ lines: [{ item: code, quantity: 0.8, unit: 'XRO', price: 1000 }] });
      const pays = async (order: { id: string }, amount: number) => out.postPayment((await out.draftPayment({ amount, lines: [{ order: order.id, amount }] })).id);
      const [first, second] = [await ordered(), await ordered()];
      const refused = await pays(first, 800.01);
      expect(refused).toMatchObject(REFUSED);
      expect(refused.message).toMatch(/800\.01.*800\.00.*left to pay in advance on PO-/s);
      expect(await pays(first, 800)).toMatchObject(POSTED);
      expect(await pays(first, 0.01)).toMatchObject(REFUSED);
      if (metres !== 30.455) return;
      await goods(office).received({ with: 'MILL', lines: [{ for: second.lines[0], quantity: 12.18, unit: 'MTR' }] });
      const [bill] = await bills.made(bills.bill(second));
      await bills.posted(bill);
      expect((await office.rows(BILL, { id: bill.id }))[0].total).toBe(399.93);
      expect(await pays(second, 400.01)).toMatchObject(REFUSED);
      expect(await pays(second, 400)).toMatchObject(POSTED);
    });

    it('a line that was added to a reopened order in another unit adds nothing until the order is confirmed again', async () => {
      await office.create('masterData', 'erp_item_unit', { item: office.idOf('DESK'), unit: 'XBX', base_units_per_unit: 4 });
      await above({ payments: 10000 });
      const order = await bills.bought({ lines: [{ item: 'DESK', quantity: 2, price: 10 }] });
      const pays = (amount: number) => out.draftPayment({ amount, lines: [{ order: order.id, amount }] });
      const [before, high] = [await pays(20), await pays(30)];
      expect(await office.press('erp_purchase_order', 'erp_reopen_purchase_order', order.id, 'purchasing')).toMatchObject(POSTED);
      await office.create('purchasing', 'erp_purchase_order_line', { purchase_order: order.id, item: office.idOf('DESK'), warehouse: office.idOf('MAIN'), quantity: 2, unit: 'XBX', price: 4 });
      await change('erp_purchase_order_line', order.lines[0], { unit: 'XBX', quantity: 5, price: 40 }, 'purchasing');

      const kept = async (draft: Awaited<ReturnType<typeof pays>>) => Number((await office.rows(`${PAYMENT}_line`, { id: draft.lines[0] }))[0].approved_above_order);
      // Saved now, and a draft that was there before.
      for (const [draft, more] of [[await pays(20), 0], [await pays(30), 10], [before, 0], [high, 10]] as const) {
        const { data } = await ask('accountsManager', 'GET', `${PAYMENT}_line?filter=${encodeURIComponent(JSON.stringify({ supplier_payment: draft.id }))}&select=line_number,left_in_advance,above_order_now`) as { data: { records: Record<string, unknown>[] } };
        expect(data.records.map(({ left_in_advance, above_order_now }) => [left_in_advance, above_order_now])).toEqual([more ? [20, more] : [null, null]]); // nothing is said on a draft that needs no approval
        expect(await approve(draft)).toMatchObject(more ? POSTED : { ok: false, status: 409 });
        expect(await kept(draft)).toBe(more);
      }
      expect(await office.press('erp_purchase_order', 'erp_confirm_purchase_order', order.id, 'purchasing')).toMatchObject(POSTED);
      // 5 boxes at 40.00 and 2 at 4.00.
      expect(await out.postPayment((await pays(208)).id)).toMatchObject(POSTED);
      expect(await out.postPayment((await pays(0.01)).id)).toMatchObject(REFUSED);
    });

    describe('an order that was confirmed before HotERP kept what was confirmed', () => {
      const LINE = 'erp_purchase_order_line';
      let made = 0;
      /** 0.8 roll of 30.457 m, which is 24.37 m and not 24.3656. */
      const old = async (price = 1000) => {
        const code = `HOSE-${++made}`;
        const hose = await office.create('masterData', 'erp_item', { code, name: 'Hose', base_unit: 'MTR', decimals: 2 });
        office.know(code, hose.id);
        for (const [unit, base_units_per_unit] of [['XRO', 30.457], ['XBX', 4]]) await office.create('masterData', 'erp_item_unit', { item: hose.id, unit, base_units_per_unit });
        await above({ payments: 10000 });
        const order = await bills.bought({ lines: [{ item: code, quantity: 0.8, unit: 'XRO', price }] });
        await office.write(LINE, { id: order.lines[0], confirmed_quantity: null, confirmed_unit: null, confirmed_price: null, confirmed_discount: null, confirmed_tax_rate: null });
        return order;
      };
      const pays = async (order: { id: string }, amount: number) => out.postPayment((await out.draftPayment({ amount, lines: [{ order: order.id, amount }] })).id);
      const press = async (order: { id: string }, action: string) => expect(await office.press('erp_purchase_order', `erp_${action}_purchase_order`, order.id, 'purchasing')).toMatchObject(POSTED);

      it('leaves its whole total, and no cent more', async () => {
        const order = await old();
        expect(await pays(order, 800.01)).toMatchObject(REFUSED);
        expect(await pays(order, 800)).toMatchObject(POSTED);
      });

      it.each<[string, Record<string, unknown>, number]>([
        ['nothing is changed', {}, 400], ['the quantity is a cent now', { quantity: 0.00001 }, 0.01], ['the quantity is higher', { quantity: 3 }, 1500], ['the price is another', { price: 900 }, 720],
        ['the discount is another', { discount: 50 }, 200], ['the unit is another', { unit: 'XBX', quantity: 1, price: 40 }, 40],
      ])('leaves nothing once it is reopened, until it is confirmed again: %s', async (_, values, total) => {
        const order = await old(500);
        await press(order, 'reopen');
        if (Object.keys(values).length) await change(LINE, order.lines[0], values, 'purchasing');
        expect(await pays(order, 0.01)).toMatchObject(REFUSED);
        if (values.quantity === 0.00001) return; // rounds to nothing in the base unit, so it is not confirmed
        await press(order, 'confirm');
        expect(await pays(order, total + 0.01)).toMatchObject(REFUSED);
        expect(await pays(order, total)).toMatchObject(POSTED);
      });
    });

    it('the share of a line is rounded, half a cent up', async () => {
      await above({ payments: 10000 });
      const order = await bills.bought({ lines: [{ item: 'DESK', quantity: 2, price: 5.005 }] });
      await bills.came(order.lines[0], 1);
      await bills.billed(order);
      const pays = async (amount: number) => out.postPayment((await out.draftPayment({ amount, lines: [{ order: order.id, amount }] })).id);
      expect(await pays(5.02)).toMatchObject(REFUSED);
      expect(await pays(5.01)).toMatchObject(POSTED);
    });

    it('a deposit that is paid back can be paid once more, and a closed order leaves what came', async () => {
      await above({ payments: 10000 });
      const order = await bills.bought({ lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
      const pays = async (amount: number) => { const draft = await out.draftPayment({ amount, lines: [{ order: order.id, amount }] }); return { draft, answer: await out.postPayment(draft.id) }; };
      const first = await pays(1000);
      expect([first.answer, (await pays(1)).answer]).toMatchObject([POSTED, REFUSED]);
      expect(await out.reversePayment(first.draft.id)).toMatchObject(POSTED);
      await bills.came(order.lines[0], 3);
      expect(await office.press('erp_purchase_order', 'erp_close_purchase_order', order.id, 'purchasing')).toMatchObject(POSTED);
      expect([(await pays(300.01)).answer, (await pays(300)).answer]).toMatchObject([REFUSED, POSTED]);
    });
  });
});
