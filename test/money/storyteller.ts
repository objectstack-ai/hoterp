import { expect } from 'vitest';
import { BillSalesOrders } from '../../src/actions/bill-customers.action';
import { CreditSalesOrders } from '../../src/actions/credit-customers.action';
import { ChangeSalesBillDueDate, PostSalesBill, ReverseSalesBill } from '../../src/actions/sales-bills.action';
import { refusedWith, type Acts, type Stage, type Trade } from '../movements/storyteller';
import type { Model } from '../oracle/model';
import type { MoneyKind, MoneyStep, MoneyWho } from '../oracle/money-story';
import { NOT_THEIRS, orderIdOf, orderLine, ordersTold, saveLines, trade } from '../orders/storyteller';
import { MONEY_RECORDS } from './accounts-office';
import { paying } from './payment-steps';

type Goods = Parameters<Model['money']['billed']>[0];

/** The bills of the story that is told now, by the name it gives them. */
const bills = new Map<string, string>();
/** Drafts that *Bill* or *Credit* has just made, until `nameDrafts` finds which is which. */
let unnamed: { as: string; ids: string[] } | undefined;

/** Payments, and what is open. */
const payments: Parameters<typeof paying>[3] = new Map();
let till: { room: Stage['room']; pays: ReturnType<typeof paying> } | undefined;
const tillOf = (room: Stage['room']) => {
  if (till?.room !== room) till = { room, pays: paying(room, () => [...bills].map(([name, id]) => [name, { id }]), ordersTold, payments) };
  return till.pays;
};

const AS: Record<MoneyWho, 'clerk' | 'sales' | 'purchasing' | 'accounts' | 'accountsManager'> = {
  clerk: 'clerk', sales: 'sales', purchasing: 'purchasing', accounts: 'accounts', 'accounts manager': 'accountsManager',
};
const BILL = 'erp_sales_bill';
const codes = (action: { refusals?: object }) => [...Object.keys(action.refusals!), ...NOT_THEIRS];
const press = (action: string, name: string, by: MoneyWho, params: Record<string, unknown>, { room }: Stage) => room.call(AS[by], 'POST', `/actions/${BILL}/${action}/${bills.get(name)}`, { params });
const goodsLine = async (stage: Stage, goods: Goods): Promise<string> =>
  'order' in goods
    ? orderLine(stage, goods)
    : (await stage.room.rows('erp_stock_movement_line', { stock_movement: stage.documents.get(goods.movement)!.id })).find(({ line_number }) => line_number === goods.line)!.id;

const billLine = async (room: Stage['room'], { bill, line }: { bill: string; line: number }): Promise<string> =>
  (await room.rows(`${BILL}_line`, { sales_bill: bills.get(bill) })).find(({ line_number }) => line_number === line)!.id;

/** Bills and credits to customers as the steps of a random story. */
export const billActs: Acts = {
  async bill({ what, as, by }, stage) {
    // A story ticks orders, movements, or lines of one of them, and the app has a list for each.
    const [first] = what;
    const [object, action] = typeof first === 'string'
      ? stage.documents.has(first) ? ['erp_stock_movement', 'erp_bill_sold_goods'] : ['erp_sales_order', 'erp_bill_sales_orders']
      : 'movement' in first ? ['erp_stock_movement_line', 'erp_bill_sold_lines'] : ['erp_sales_order_line', 'erp_bill_sales_lines'];
    const ids = await Promise.all(what.map((one) => (typeof one !== 'string' ? goodsLine(stage, one) : stage.documents.get(one)?.id ?? orderIdOf(one))));
    const pressed = (some: string[]) => stage.room.call(AS[by], 'POST', `/actions/${object}/${action}`, { params: { _selectedIds: some } });
    const answer = await pressed(ids);
    // The second calculation answers that it made nothing, and does not refuse it.
    if (answer.code === 'NOTHING_TO_BILL') return { ok: true };
    if (answer.ok) unnamed = { as, ids: answer.data.drafts.map(({ id }: { id: string }) => id) };
    return refusedWith(answer, codes(BillSalesOrders));
  },
  async credit({ orders, as, by }, stage) {
    const ids = await Promise.all(orders.map((order) => orderIdOf(order)));
    const answer = await stage.room.call(AS[by], 'POST', '/actions/erp_sales_order/erp_credit_sales_orders', { params: { _selectedIds: ids } });
    if (answer.code === 'NOTHING_TO_CREDIT') return { ok: true };
    if (answer.ok) unnamed = { as, ids: answer.data.drafts.map(({ id }: { id: string }) => id) };
    return refusedWith(answer, codes(CreditSalesOrders));
  },
  async 'save money bill'({ bill, by }, stage) {
    const { room, unitOf } = stage;
    const old = bills.get(bill.id);
    const named = (code: string | null | undefined) => code && room.idOf(code);
    const lines = await Promise.all((bill.lines ?? []).map(async ({ line, goods, category, quantity, unit, price, discount, taxRate, amount, credits }) => ({
      line,
      values: {
        ...(goods ? { [('order' in goods ? 'order' : 'movement') + '_line']: await goodsLine(stage, goods) } : {}), ...(category ? { category: room.idOf(category) } : {}),
        // A credit without a quantity is *price only*. In the app that has a quantity and a price too, and one of its amount comes to the same.
        ...(credits ? { credited_line: await billLine(room, credits), price_only: quantity === undefined, ...(quantity === undefined ? { quantity: 1 } : {}) } : {}),
        ...(quantity === undefined ? {} : { quantity: Number(quantity) }), ...(unit ? { unit: unitOf(unit) } : {}), ...(price === undefined ? {} : { price: Number(price) }),
        // What it was settled for elsewhere, and what is given back of a price. In the app that is entered as a price, and a story settles only gifts.
        ...(amount === undefined ? {} : { price: Number(amount) }), ...(discount === undefined ? {} : { discount: Number(discount) }), ...(taxRate === undefined ? {} : { tax_rate: named(taxRate) }),
      },
    })));
    const head = {
      kind: bill.kind.replace(' ', '_'), customer: room.idOf(bill.partner), bill_date: bill.date, ...(bill.currency ? { currency: bill.currency } : {}),
      ...(bill.terms === undefined ? {} : { payment_terms: named(bill.terms) }), ...(bill.due ? { due_date: bill.due } : {}), ...(bill.useDeposits === undefined ? {} : { use_deposits: bill.useDeposits }),
      ...(bill.amount === undefined ? {} : { opening_amount: Number(bill.amount), ...(bill.reference === undefined ? {} : { reference: bill.reference }) }), ...(bill.kind === 'settled outside' ? { note: 'Billed in the old system.' } : {}),
    };
    if (old) {
      const saved = await saveLines(stage, AS[by], `${BILL}_line`, 'sales_bill', old, head, lines);
      // The app takes a due date that stays the same, beside another bill date, for the one that it worked out itself. A story means it as entered.
      return saved.ok && bill.due ? room.call(AS[by], 'PATCH', `/data/${BILL}/${old}`, { due_date: bill.due }) : saved;
    }
    const made = await room.call(AS[by], 'POST', `/data/${BILL}`, head);
    if (!made.ok) return made;
    const id = (made.data.record ?? made.data).id as string;
    const saved = await saveLines(stage, AS[by], `${BILL}_line`, 'sales_bill', id, null, lines);
    if (saved.ok) bills.set(bill.id, id);
    else expect(await room.call(AS[by], 'DELETE', `/data/${BILL}/${id}`)).toMatchObject({ ok: true });
    return saved;
  },
  // A rate of a day that is there already is typed over.
  async 'save exchange rate'({ rate: { currency, from, buys }, by }, { room }) {
    const there = (await room.rows('sys_exchange_rate', { currency })).find(({ effective_date }) => day(effective_date) === from);
    return there
      ? room.call(AS[by as MoneyWho], 'PATCH', `/data/sys_exchange_rate/${there.id}`, { rate: Number(buys) })
      : room.call(AS[by as MoneyWho], 'POST', '/data/sys_exchange_rate', { currency, rate: Number(buys), effective_date: from });
  },
  'delete money bill': async ({ bill, by }, { room }) => {
    const answer = await room.call(AS[by], 'DELETE', `/data/${BILL}/${bills.get(bill)}`);
    if (answer.ok) bills.delete(bill);
    return answer;
  },
  'post money bill': async ({ bill, by }, stage) => refusedWith(await press('erp_post_sales_bill', bill, by, {}, stage), codes(PostSalesBill)),
  async 'reverse money bill'({ bill, as, date, by }, stage) {
    const answer = await press('erp_reverse_sales_bill', bill, by, { bill_date: date }, stage);
    if (answer.ok) bills.set(as, answer.data.id);
    return refusedWith(answer, codes(ReverseSalesBill));
  },
  'change due': async ({ bill, due, by }, stage) => refusedWith(await press('erp_change_sales_bill_due_date', bill, by, { due_date: due }, stage), codes(ChangeSalesBillDueDate)),
};

/** Payments of customers, and what is matched, written off and undone of what is open. */
const pay = async (step: MoneyStep, { room }: Stage) => (await tillOf(room).act(step))!;
export const paymentActs: Acts = {
  'save payment': pay, 'delete payment': pay, 'post payment': pay, 'reverse payment': pay, undo: pay,
  async match(step, stage) {
    // Items of the same day are matched in the order of their numbers, and a story has other ones.
    const engine = stage.room.stack.kernel.getService<any>('objectql');
    for (const [name, id] of [...bills, ...[...payments].map(([name, { id }]) => [name, id])])
      await engine.update('erp_receivable', { source_document_number: name }, { where: { source_record: id }, multi: true, context: { isSystem: true } });
    return pay(step, stage);
  },
  async 'write off'(step, stage) {
    // An amount is typed for one item only (rule 64).
    if (step.items.length > 1) for (const one of step.items) delete one.amount;
    return pay(step, stage);
  },
};

/** Tax rates, terms and categories do not change in a story, so each company has them once. */
const furnished = new WeakSet<Stage['room']['company']>();
const prepare: Trade['prepare'] = async (room, places, unitOf) => {
  bills.clear();
  payments.clear();
  till = undefined;
  unnamed = undefined;
  const { rates, office, market } = places;
  if (!furnished.has(room.company)) {
    furnished.add(room.company);
    const localization = await room.stack.raw('/api/settings/localization', {
      method: 'PUT', headers: { authorization: `Bearer ${await room.stack.signIn()}`, 'content-type': 'application/json' }, body: JSON.stringify({ currency: 'USD' }),
    });
    expect(localization.ok).toBe(true);
    const make = async (object: string, code: string, values: Record<string, unknown>) => room.know(code, (await room.create('accountsManager', object, { name: code, ...values })).id);
    for (const { code, percent, isCost = false } of rates!.tax) await make('erp_tax_rate', code, { percentage: Number(percent), counts_as_cost: isCost });
    for (const { code, days, fromMonthEnd = false } of office!.terms) await make('erp_payment_terms', code, { days, from_end_of_month: fromMonthEnd });
    for (const { code, kind, currency } of office!.accounts) await make('erp_money_account', code, { kind, currency });
    for (const { code } of office!.categories) await make('erp_bill_category', code, {});
  }
  await trade().prepare(room, places, unitOf);
  const engine = room.stack.kernel.getService<any>('objectql');
  // The story before may have corrected one.
  await engine.delete('sys_exchange_rate', { where: { id: { $ne: '' } }, multi: true, context: { isSystem: true } });
  for (const { currency, from, buys } of rates!.exchange) await room.create('accountsManager', 'sys_exchange_rate', { currency, rate: Number(buys), effective_date: from });
  const named = (code: string | undefined) => (code === undefined ? null : room.idOf(code));
  for (const [object, partners] of [['erp_customer', market!.customers], ['erp_supplier', market!.suppliers]] as const)
    for (const { code } of partners)
      await engine.update(object, { id: room.idOf(code), payment_terms: named(office!.termsOf[code]), tax_rate: named(office!.taxRateOf[code]) }, { context: { isSystem: true } });
  for (const { code, taxRate } of places.items) await engine.update('erp_item', { id: room.idOf(code), tax_rate: named(taxRate) }, { context: { isSystem: true } });
};

/** The design leaves open in which order the drafts of one press are made, so each gets the name of the one that has the same goods. */
const nameDrafts = async (stage: Stage, model: Model) => {
  if (!unnamed) return;
  const { as, ids } = unnamed;
  unnamed = undefined;
  const lines = (await stage.room.rows(`${BILL}_line`)).filter(({ sales_bill }) => ids.includes(sales_bill));
  const names = model.money.bills().filter((name) => name.startsWith(`${as}-`));
  for (const name of names) {
    const wanted = await goodsLine(stage, model.money.showBill(name).lines[0].goods!);
    bills.set(name, lines.find((line) => (line.order_line ?? line.movement_line) === wanted)?.sales_bill);
  }
  expect(names.map((name) => bills.get(name)).sort(), `the drafts ${as}`).toEqual(ids.sort());
};

const day = (value: unknown) => (value == null ? null : String(value).slice(0, 10));
const number = (value: unknown) => (value == null ? null : Number(value));
const sorted = <Row>(rows: Row[], key: (row: Row) => unknown) => [...rows].sort((a, b) => (JSON.stringify(key(a)) < JSON.stringify(key(b)) ? -1 : 1));

/** Every bill to a customer, every open item with its entries, and what each goods line has billed and to bill. */
const same: Trade['same'] = async (stage, model) => {
  await trade().same(stage, model);
  await nameDrafts(stage, model);
  const { room, unitOf } = stage;
  const { money } = model;
  const nameOf = new Map([...bills].map(([name, id]) => [id, name]));
  const names = money.bills().filter((name) => money.showBill(name).side === 'sales');
  expect((await room.rows(BILL)).map(({ id }) => nameOf.get(id)).sort()).toEqual([...names].sort());
  const goods: { line: string; name: Goods; object: string }[] = [];
  for (const order of model.orders())
    if (model.order(order).kind === 'sales')
      for (const { line } of model.order(order).lines) goods.push({ line: await orderLine(stage, { order, line }), name: { order, line }, object: 'erp_sales_order_line' });
  for (const movement of model.movements()) {
    const id = stage.documents.get(movement)?.id;
    // Of movements without an order only a sale is to bill.
    if (id && model.movement(movement).type === 'issue' && model.movement(movement).reason === 'sale' && model.movement(movement).status !== 'draft')
      for (const row of await room.rows('erp_stock_movement_line', { stock_movement: id })) goods.push({ line: row.id, name: { movement, line: row.line_number }, object: 'erp_stock_movement_line' });
  }
  const goodsOf = new Map(goods.map(({ line, name }) => [line, JSON.stringify(name)]));

  const inApp = [];
  const inModel = [];
  // The second calculation works amounts out when a bill is posted, so those of a draft are not compared, and nor is the price of a line whose amount was entered.
  for (const name of names) {
    const [bill] = await room.rows(BILL, { id: bills.get(name) });
    const posted = bill.status !== 'draft';
    const { kind, status, partner, date, currency, terms, due, reverses, net, total, company, taxes, lines } = money.showBill(name);
    // The same holds for what a credit names: the second calculation keeps no price of it, and no quantity of what is *price only*.
    const typed = new Set(lines.filter((line) => line.typed !== null || line.credits).map(({ line }) => line));
    const priceOnly = new Set(lines.filter((line) => line.credits && line.quantity === null).map(({ line }) => line));
    const creditedBy = new Map(await Promise.all(lines.filter((line) => line.credits).map(async (line) => [line.line, await billLine(room, line.credits!)] as const)));
    inApp.push({
      name, kind: bill.kind.replace('_', ' '), status: bill.status, partner: room.codeOf(bill.customer), date: day(bill.bill_date), currency: bill.currency, terms: room.codeOf(bill.payment_terms), due: day(bill.due_date),
      reverses: bill.reverses ? nameOf.get(bill.reverses) : null, ...(posted ? { net: Number(bill.net), total: Number(bill.total), company: number(bill.company_amount) } : {}),
      taxes: posted && sorted((await room.rows(`${BILL}_tax`, { sales_bill: bill.id })).map(({ tax_rate, percentage, taxed_amount, tax }) => ({ rate: room.codeOf(tax_rate), percent: Number(percentage), taxed: Number(taxed_amount), tax: Number(tax) })), ({ rate }) => rate),
      lines: sorted((await room.rows(`${BILL}_line`, { sales_bill: bill.id })).map((line) => ({
        line: line.line_number, goods: goodsOf.get(line.order_line ?? line.movement_line) ?? null, category: room.codeOf(line.category), item: room.codeOf(line.item),
        quantity: line.price_only ? null : number(line.quantity), unit: line.unit ?? null, credits: line.credited_line ?? null, ...(posted && bill.kind === 'credit' ? { tax: number(line.tax) } : {}), ...(typed.has(line.line_number) ? {} : { price: number(line.price), discount: Number(line.discount ?? 0) }), taxRate: room.codeOf(line.tax_rate), ...(posted ? { amount: number(line.amount), company: number(line.company_amount) } : {}),
      })), ({ line }) => line),
    });
    inModel.push({
      name, kind, status, partner, date, currency, terms, due, reverses, ...(posted ? { net: Number(net), total: Number(total), company: Number(company) } : {}),
      taxes: posted && sorted(taxes.map(({ rate, percent, taxed, tax }) => ({ rate, percent: Number(percent), taxed: Number(taxed), tax: Number(tax) })), ({ rate }) => rate),
      lines: sorted(lines.map((line) => ({
        line: line.line, goods: line.goods && JSON.stringify(line.goods), category: line.category, item: line.item, quantity: priceOnly.has(line.line) ? null : number(line.quantity), unit: line.unit && unitOf(line.unit),
        credits: creditedBy.get(line.line) ?? null, ...(posted && kind === 'credit' ? { tax: number(line.tax) } : {}),
        ...(typed.has(line.line) ? {} : { price: number(line.price), discount: Number(line.discount) }), taxRate: line.taxRate, ...(posted ? { amount: number(line.amount), company: number(line.company) } : {}),
      })), ({ line }) => line),
    });
  }
  expect(inApp).toEqual(inModel);

  await tillOf(room).same(model, ['sales']);

  const billed = [];
  for (const { line, object } of goods) {
    const [row] = await room.rows(object, { id: line });
    billed.push({ goods: goodsOf.get(line), billed: Number(row.billed_quantity ?? 0), to_bill: Number(row.to_bill_quantity ?? 0), to_credit: Number(row.to_credit_quantity ?? 0) });
  }
  expect(billed).toEqual(goods.map(({ name }) => ({ goods: JSON.stringify(name), billed: Number(money.billed(name)), to_bill: Number(money.toBill(name)), to_credit: 'order' in name ? Number(money.toCredit(name)) : 0 })));
};

/** For `tellStories`: a story of stage 2 with bills to customers and what is brought over. What the later cards of stage 3 build is left out, unless `more` says otherwise. */
export const billsToCustomers = (more: Partial<Record<MoneyKind, boolean>> = {}): Trade => ({
  ...trade(),
  money: { "suppliers' bills": false, credits: false, payments: false, matching: false, 'credit limits': false, 'closed accounts': false, exports: false, ...more },
  empty: async (room) => {
    const engine = room.stack.kernel.getService<any>('objectql');
    for (const object of MONEY_RECORDS) await engine.delete(object, { where: { id: { $ne: '' } }, multi: true, context: { isSystem: true } });
  },
  prepare,
  same,
  // Suppliers' opening items and credits are posted by a card of their own.
  skip: (step, stage, model) => {
    const open = (item: string) => model.money.items('sales').some(({ id }) => id === item);
    if (step.do === 'save money bill') return step.bill.side === 'purchase';
    // A payment may name what is not open here, because something before it was left out.
    if (step.do === 'save payment') return ['paid', 'received back'].includes(step.payment.kind) || (step.payment.lines ?? []).some(({ item }) => item !== undefined && !open(item));
    if ('payment' in step && !payments.has(step.payment)) return true;
    if (step.do === 'match' || step.do === 'write off') return step.items.some((one) => !open(typeof one === 'string' ? one : one.item));
    if (step.do === 'undo') return !model.money.matches().some(({ number }) => number === step.match);
    if (step.do === 'credit') return model.order(step.orders[0]).kind === 'purchase';
    return 'bill' in step && typeof step.bill === 'string' && !model.money.bills().includes(step.bill) && !bills.has(step.bill);
  },
});
