import { expect } from 'vitest';
import { BillSalesOrders } from '../../src/actions/bill-customers.action';
import { CreditSalesOrders } from '../../src/actions/credit-customers.action';
import { ChangeSalesBillDueDate, PostSalesBill, ReverseSalesBill } from '../../src/actions/sales-bills.action';
import { AcceptDifference, PostPurchaseBill, ReversePurchaseBill } from '../../src/actions/supplier-bills.action';
import { refusedWith, type Acts, type Stage, type Trade } from '../movements/storyteller';
import type { Answer } from '../kit/app';
import type { Model } from '../oracle/model';
import type { MoneyStep, MoneyWho } from '../oracle/money-story';
import { NOT_THEIRS, orderIdOf, orderOf, orderLine, ordersTold, saveLines, trade } from '../orders/storyteller';
import { MONEY_RECORDS } from './accounts-office';
import { paying } from './payment-steps';

type Goods = Parameters<Model['money']['billed']>[0];
type Side = 'sales' | 'purchase';
const SIDES = {
  sales: { bill: 'erp_sales_bill', field: 'sales_bill', party: 'customer', item: 'erp_receivable', orderLine: 'erp_sales_order_line', type: 'issue', reason: 'sale', goods: 'sold' },
  purchase: { bill: 'erp_purchase_bill', field: 'purchase_bill', party: 'supplier', item: 'erp_payable', orderLine: 'erp_purchase_order_line', type: 'receipt', reason: 'purchase', goods: 'bought' },
} as const;

/** The bills of the story that is told now, by the name it gives them. */
const bills = new Map<string, { id: string; side: Side }>();
/** The name that the story gives a bill, by its id. */
export const namesOfBills = () => new Map([...bills].map(([name, { id }]) => [id, name]));
/** Drafts that *Bill* or *Credit* has just made, until `nameDrafts` finds which is which. */
let unnamed: { as: string; side: Side; ids: string[] } | undefined;

/** Payments, and what is open. */
const payments: Parameters<typeof paying>[3] = new Map();
let till: { room: Stage['room']; pays: ReturnType<typeof paying> } | undefined;
const tillOf = (room: Stage['room']) => {
  if (till?.room !== room) till = { room, pays: paying(room, () => bills, ordersTold, payments) };
  return till.pays;
};

const AS: Record<MoneyWho, 'clerk' | 'sales' | 'purchasing' | 'accounts' | 'accountsManager'> = {
  clerk: 'clerk', sales: 'sales', purchasing: 'purchasing', accounts: 'accounts', 'accounts manager': 'accountsManager',
};
const codes = (action: { refusals?: object }) => [...Object.keys(action.refusals!), ...NOT_THEIRS];
const press = (action: (side: Side) => string, name: string, by: MoneyWho, params: Record<string, unknown>, { room }: Stage) => {
  const { id, side } = bills.get(name)!;
  return room.call(AS[by], 'POST', `/actions/${SIDES[side].bill}/${action(side)}/${id}`, { params });
};
const goodsLine = async (stage: Stage, goods: Goods): Promise<string> =>
  'order' in goods
    ? orderLine(stage, goods)
    : (await stage.room.rows('erp_stock_movement_line', { stock_movement: stage.documents.get(goods.movement)!.id })).find(({ line_number }) => line_number === goods.line)!.id;

/**
 * A story saves a whole bill anew, and what it does not say was not typed over. In the app a typed tax stays while it is on the same amount, so it is typed back to what it comes to.
 */
const typeTaxes = async (id: string, typed: Record<string, unknown>, by: MoneyWho, { room }: Stage): Promise<Answer | undefined> => {
  const [{ currency, kind }] = await room.rows('erp_purchase_bill', { id });
  const lines = kind === 'credit' ? await room.rows('erp_purchase_bill_line', { purchase_bill: id }) : [];
  const smallest = { JPY: 1, KWD: 1000 }[currency as string] ?? 100;
  for (const { id: row, tax_rate, taxed_amount, percentage, tax, tax_typed } of await room.rows('erp_purchase_bill_tax', { purchase_bill: id })) {
    const wanted = typed[room.codeOf(tax_rate)!];
    if (wanted === undefined && !tax_typed) continue;
    const comesTo = kind === 'credit' ? Math.round(lines.filter((line) => line.tax_rate === tax_rate).reduce((sum, line) => sum + Number(line.tax ?? 0), 0) * smallest) / smallest : Math.sign(taxed_amount) * Math.round((Math.abs(taxed_amount) * smallest * percentage) / 100 + 1e-7) / smallest;
    const value = wanted === undefined ? comesTo : Number(wanted);
    if (value === Number(tax)) continue;
    const answer = await room.call(AS[by], 'PATCH', `/data/erp_purchase_bill_tax/${row}`, { tax: value });
    if (!answer.ok) return answer;
  }
  return undefined;
};

export const billLine = async ({ room }: Stage, { bill, line }: { bill: string; line: number }): Promise<string> => {
  const { id, side } = bills.get(bill)!;
  return (await room.rows(`${SIDES[side].bill}_line`, { [SIDES[side].field]: id })).find(({ line_number }) => line_number === line)!.id;
};

/** Bills and credits as the steps of a random story. */
export const billActs: Acts = {
  async bill({ side, what, as, by }, stage) {
    // A story ticks orders, movements, or lines of one of them, and the app has a list for each.
    const [first] = what;
    const { goods, orderLine: line } = SIDES[side];
    const [object, action] = typeof first === 'string'
      ? stage.documents.has(first) ? ['erp_stock_movement', `erp_bill_${goods}_goods`] : [`erp_${side}_order`, `erp_bill_${side}_orders`]
      : 'movement' in first ? ['erp_stock_movement_line', `erp_bill_${goods}_lines`] : [line, `erp_bill_${side}_lines`];
    const ids = await Promise.all(what.map((one) => (typeof one !== 'string' ? goodsLine(stage, one) : stage.documents.get(one)?.id ?? orderIdOf(one))));
    const pressed = (some: string[]) => stage.room.call(AS[by], 'POST', `/actions/${object}/${action}`, { params: { _selectedIds: some } });
    const answer = await pressed(ids);
    // The second calculation answers that it made nothing, and does not refuse it.
    if (answer.code === 'NOTHING_TO_BILL') return { ok: true };
    if (answer.ok) unnamed = { as, side, ids: answer.data.drafts.map(({ id }: { id: string }) => id) };
    return refusedWith(answer, codes(BillSalesOrders));
  },
  async credit({ orders, as, by }, stage) {
    const { side } = orderOf(orders[0]);
    const ids = await Promise.all(orders.map((order) => orderIdOf(order)));
    const answer = await stage.room.call(AS[by], 'POST', `/actions/erp_${side}_order/erp_credit_${side}_orders`, { params: { _selectedIds: ids } });
    if (answer.code === 'NOTHING_TO_CREDIT') return { ok: true };
    if (answer.ok) unnamed = { as, side, ids: answer.data.drafts.map(({ id }: { id: string }) => id) };
    return refusedWith(answer, codes(CreditSalesOrders));
  },
  async 'save money bill'({ bill, by }, stage) {
    const { room, unitOf } = stage;
    const { side } = bill;
    const { bill: object, field, party } = SIDES[side];
    const old = bills.get(bill.id)?.id;
    const typedBefore = new Set(old && side === 'purchase' ? (await room.rows(`${object}_line`, { [field]: old })).filter((row) => row.amount_typed).map((row) => row.line_number) : []);
    const named = (code: string | null | undefined) => code && room.idOf(code);
    const lines = await Promise.all((bill.lines ?? []).map(async ({ line, goods, category, quantity, unit, price, discount, taxRate, amount, credits, forGoodsSentBack }) => ({
      line,
      values: {
        ...(goods ? { [('order' in goods ? 'order' : 'movement') + '_line']: await goodsLine(stage, goods) } : {}), ...(category ? { category: room.idOf(category) } : {}),
        // A credit without a quantity is *price only*. In the app that has a quantity and a price too, and one of its amount comes to the same.
        ...(credits ? { credited_line: await billLine(stage, credits), price_only: quantity === undefined, ...(quantity === undefined ? { quantity: 1 } : {}) } : {}),
        ...(quantity === undefined ? {} : { quantity: Number(quantity) }), ...(unit ? { unit: unitOf(unit) } : {}), ...(price === undefined ? {} : { price: Number(price) }),
        // What it was settled for elsewhere is entered as a price in the app, unless a supplier billed it, and a story settles only sales that were gifts. What is given back of a price is entered as one too.
        ...(amount === undefined ? (typedBefore.has(line) ? { amount: null } : {}) : side === 'sales' || (credits && quantity === undefined) ? { price: Number(amount) } : { amount: Number(amount) }),
        ...(discount === undefined ? {} : { discount: Number(discount) }), ...(taxRate === undefined ? {} : { tax_rate: named(taxRate) }),
        ...(side === 'purchase' && credits ? { for_goods_sent_back: forGoodsSentBack ?? false } : {}),
      },
    })));
    const head = {
      kind: bill.kind.replace(' ', '_'), [party]: room.idOf(bill.partner), bill_date: bill.date, ...(bill.currency ? { currency: bill.currency } : {}),
      ...(bill.terms === undefined ? {} : { payment_terms: named(bill.terms) }), ...(bill.due ? { due_date: bill.due } : {}), ...(bill.useDeposits === undefined ? {} : { use_deposits: bill.useDeposits }),
      ...(bill.amount === undefined ? {} : { opening_amount: Number(bill.amount), ...(side === 'sales' ? { reference: bill.reference ?? null } : {}) }), ...(bill.kind === 'settled outside' ? { note: 'Billed in the old system.' } : {}),
      ...(side === 'purchase' ? { supplier_bill_number: bill.number ?? null, total_on_paper: bill.paper === undefined ? null : Number(bill.paper), another_paper: false } : {}),
    };
    // *Another Paper* is ticked last: what is ticked together with a new number says nothing about it.
    const taxes = async (id: string) =>
      (side === 'purchase' ? await typeTaxes(id, bill.taxes ?? {}, by, stage) : undefined) ?? (bill.anotherPaper ? await room.call(AS[by], 'PATCH', `/data/${object}/${id}`, { another_paper: true }) : undefined);
    if (old) {
      let changed = await saveLines(stage, AS[by], `${object}_line`, field, old, head, lines);
      // Another bill date moves the due date, unless another one is entered with it (rule 54). Whoever wants the one that was there enters it once more.
      if (changed.ok && bill.kind === 'bill' && bill.due && day((await room.rows(object, { id: old }))[0].due_date) !== bill.due) changed = await room.call(AS[by], 'PATCH', `/data/${object}/${old}`, { due_date: bill.due });
      return (changed.ok && (await taxes(old))) || changed;
    }
    const made = await room.call(AS[by], 'POST', `/data/${object}`, head);
    if (!made.ok) return made;
    const id = (made.data.record ?? made.data).id as string;
    let saved = await saveLines(stage, AS[by], `${object}_line`, field, id, null, lines);
    if (saved.ok) saved = (await taxes(id)) ?? saved;
    if (saved.ok) bills.set(bill.id, { id, side });
    else expect(await room.call(AS[by], 'DELETE', `/data/${object}/${id}`)).toMatchObject({ ok: true });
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
    const { id, side } = bills.get(bill)!;
    const answer = await room.call(AS[by], 'DELETE', `/data/${SIDES[side].bill}/${id}`);
    if (answer.ok) bills.delete(bill);
    return answer;
  },
  'post money bill': async ({ bill, by }, stage) => refusedWith(await press((side) => `erp_post_${side}_bill`, bill, by, {}, stage), codes(bills.get(bill)!.side === 'sales' ? PostSalesBill : PostPurchaseBill)),
  'accept difference': async ({ bill, by }, stage) => refusedWith(await press(() => 'erp_accept_difference', bill, by, {}, stage), codes(AcceptDifference)),
  async 'reverse money bill'({ bill, as, date, by }, stage) {
    const answer = await press((side) => `erp_reverse_${side}_bill`, bill, by, { bill_date: date }, stage);
    if (answer.ok) bills.set(as, { id: answer.data.id, side: bills.get(bill)!.side });
    return refusedWith(answer, codes(bills.get(bill)!.side === 'sales' ? ReverseSalesBill : ReversePurchaseBill));
  },
  'change due': async ({ bill, due, by }, stage) => refusedWith(await press((side) => `erp_change_${side}_bill_due_date`, bill, by, { due_date: due }, stage), codes(ChangeSalesBillDueDate)),
};

/** Payments, and what is matched, written off and undone of what is open. */
const pay = async (step: MoneyStep, { room }: Stage) => (await tillOf(room).act(step))!;
export const paymentActs: Acts = {
  'save payment': pay, 'delete payment': pay, 'post payment': pay, 'reverse payment': pay, undo: pay,
  async match(step, stage) {
    // Items of the same day are matched in the order of their numbers, and a story has other ones.
    const engine = stage.room.stack.kernel.getService<any>('objectql');
    for (const [name, { id, side }] of [...bills, ...payments])
      await engine.update(SIDES[side].item, { source_document_number: name }, { where: { source_record: id }, multi: true, context: { isSystem: true } });
    return pay(step, stage);
  },
  async 'write off'(step, stage) {
    // An amount is typed for one item only (rule 64).
    if (step.items.length > 1) for (const one of step.items) delete one.amount;
    return pay(step, stage);
  },
};

/** What the bills and payments of the story that is told now are in the app, by the names it gives them. */
export const documentsTold = (): Map<string, string> => new Map([...bills, ...payments].map(([name, { id }]) => [name, id]));

/** Where the app has a bill or a payment that another card's act makes, or no longer has one. */
export const knowMoney = (object: string, name: string, id: string) =>
  void (/_bill$/.test(object) ? bills : payments).set(name, { id, side: object === 'erp_sales_bill' || object === 'erp_customer_payment' ? 'sales' : 'purchase' });
export const forgetMoney = (name: string) => void (bills.delete(name) || payments.delete(name));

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
    for (const { code, taxRate } of partners as { code: string; taxRate?: string }[])
      await engine.update(object, { id: room.idOf(code), payment_terms: named(office!.termsOf[code]), tax_rate: named(office!.taxRateOf[code] ?? taxRate) }, { context: { isSystem: true } });
  for (const { code, taxRate } of places.items) await engine.update('erp_item', { id: room.idOf(code), tax_rate: named(taxRate) }, { context: { isSystem: true } });
};

/** The design leaves open in which order the drafts of one press are made, so each gets the name of the one that has the same goods. */
const nameDrafts = async (stage: Stage, model: Model) => {
  if (!unnamed) return;
  const { as, side, ids } = unnamed;
  unnamed = undefined;
  const { bill, field } = SIDES[side];
  const lines = (await stage.room.rows(`${bill}_line`)).filter((line) => ids.includes(line[field]));
  const names = model.money.bills().filter((name) => name.startsWith(`${as}-`));
  for (const name of names) {
    const wanted = await goodsLine(stage, model.money.showBill(name).lines[0].goods!);
    bills.set(name, { id: lines.find((line) => (line.order_line ?? line.movement_line) === wanted)?.[field], side });
  }
  expect(names.map((name) => bills.get(name)!.id).sort(), `the drafts ${as}`).toEqual(ids.sort());
};

const day = (value: unknown) => (value == null ? null : String(value).slice(0, 10));
const number = (value: unknown) => (value == null ? null : Number(value));
const sorted = <Row>(rows: Row[], key: (row: Row) => unknown) => [...rows].sort((a, b) => (JSON.stringify(key(a)) < JSON.stringify(key(b)) ? -1 : 1));

/** Every bill of this side, every open item with its entries, what each goods line has billed, to bill and, of what was bought, billed and not here, and how far each order is billed. */
const sameBills = async (side: Side, stage: Stage, model: Model) => {
  const { room, unitOf, documents } = stage;
  const { bill: object, field, party, item, orderLine: lineObject, type, reason } = SIDES[side];
  const { money } = model;
  const nameOf = new Map([...bills].map(([name, { id }]) => [id, name]));
  const names = money.bills().filter((name) => money.showBill(name).side === side);
  // Everything is read once, because this runs after every step of a story.
  const by = async (rows: string, of: string) => {
    const groups = new Map<string, Record<string, any>[]>();
    for (const row of await room.rows(rows)) groups.set(row[of], [...(groups.get(row[of]) ?? []), row]);
    return groups;
  };
  const [billOf, linesOf, taxesOf] = [new Map((await room.rows(object)).map((row) => [row.id as string, row])), await by(`${object}_line`, field), await by(`${object}_tax`, field)];
  const [ordered, moved] = [await by(lineObject, `${side}_order`), await by('erp_stock_movement_line', 'stock_movement')];
  const goodsRows = new Map([...ordered.values(), ...moved.values()].flat().map((row) => [row.id as string, row]));
  expect([...billOf.keys()].map((id) => nameOf.get(id)).sort()).toEqual([...names].sort());
  const goods: { line: string; name: Goods }[] = [];
  for (const order of model.orders())
    if (model.order(order).kind === side)
      for (const { line } of model.order(order).lines) goods.push({ line: ordered.get(orderIdOf(order))!.find(({ line_number }) => line_number === line)!.id, name: { order, line } });
  for (const movement of model.movements()) {
    const id = documents.get(movement)?.id;
    // Of movements without an order only a sale, or a purchase, is to bill.
    if (id && model.movement(movement).type === type && model.movement(movement).reason === reason && model.movement(movement).status !== 'draft')
      for (const row of moved.get(id) ?? []) goods.push({ line: row.id, name: { movement, line: row.line_number } });
  }
  const goodsOf = new Map(goods.map(({ line, name }) => [line, JSON.stringify(name)]));

  const inApp = [];
  const inModel = [];
  // The second calculation works amounts out when a bill is posted, so those of a draft are not compared, and nor is the price of a line whose amount was entered.
  for (const name of names) {
    const bill = billOf.get(bills.get(name)!.id)!;
    const posted = bill.status !== 'draft';
    const { kind, status, partner, date, currency, terms, due, reverses, net, total, company, taxes, lines, number: theirs, paper, accepted } = money.showBill(name);
    // The same holds for what a credit names: the second calculation keeps no price of it, and no quantity of what is *price only*.
    const typed = new Set(lines.filter((line) => line.typed !== null || line.credits).map(({ line }) => line));
    const priceOnly = new Set(lines.filter((line) => line.credits && line.quantity === null).map(({ line }) => line));
    const credited = ({ bill: other, line }: { bill: string; line: number }) => linesOf.get(bills.get(other)!.id)!.find(({ line_number }) => line_number === line)!.id;
    const creditedBy = new Map(lines.filter((line) => line.credits).map((line) => [line.line, credited(line.credits!)]));
    const ofPaper = side === 'purchase' && kind !== 'settled outside' && status !== 'reversal';
    inApp.push({
      name, kind: bill.kind.replace('_', ' '), status: bill.status, partner: room.codeOf(bill[party]), date: day(bill.bill_date), currency: bill.currency, terms: room.codeOf(bill.payment_terms), due: day(bill.due_date),
      reverses: bill.reverses ? nameOf.get(bill.reverses) : null, ...(posted ? { net: Number(bill.net), total: Number(bill.total), company: number(bill.company_amount) } : {}),
      ...(ofPaper ? { theirs: bill.supplier_bill_number ?? null, paper: number(bill.total_on_paper), ...(posted ? {} : { accepted: bill.difference_accepted_by != null }) } : {}),
      taxes: posted && sorted((taxesOf.get(bill.id) ?? []).map(({ tax_rate, percentage, taxed_amount, tax }) => ({ rate: room.codeOf(tax_rate), percent: Number(percentage), taxed: Number(taxed_amount), tax: Number(tax) })), ({ rate }) => rate),
      lines: sorted((linesOf.get(bill.id) ?? []).map((line) => ({
        line: line.line_number, goods: goodsOf.get(line.order_line ?? line.movement_line) ?? null, category: room.codeOf(line.category), item: room.codeOf(line.item),
        quantity: line.price_only ? null : number(line.quantity), unit: line.unit ?? null, credits: line.credited_line ?? null, ...(posted && bill.kind === 'credit' ? { tax: number(line.tax) } : {}), ...(typed.has(line.line_number) ? {} : { price: number(line.price), discount: Number(line.discount ?? 0) }), taxRate: room.codeOf(line.tax_rate), ...(posted ? { amount: number(line.amount), company: number(line.company_amount) } : {}),
      })), ({ line }) => line),
    });
    inModel.push({
      name, kind, status, partner, date, currency, terms, due, reverses, ...(posted ? { net: Number(net), total: Number(total), company: Number(company) } : {}),
      ...(ofPaper ? { theirs, paper: number(paper), ...(posted ? {} : { accepted }) } : {}),
      taxes: posted && sorted(taxes.map(({ rate, percent, taxed, tax }) => ({ rate, percent: Number(percent), taxed: Number(taxed), tax: Number(tax) })), ({ rate }) => rate),
      lines: sorted(lines.map((line) => ({
        line: line.line, goods: line.goods && JSON.stringify(line.goods), category: line.category, item: line.item, quantity: priceOnly.has(line.line) ? null : number(line.quantity), unit: line.unit && unitOf(line.unit),
        credits: creditedBy.get(line.line) ?? null, ...(posted && kind === 'credit' ? { tax: number(line.tax) } : {}),
        ...(typed.has(line.line) ? {} : { price: number(line.price), discount: Number(line.discount) }), taxRate: line.taxRate, ...(posted ? { amount: number(line.amount), company: number(line.company) } : {}),
      })), ({ line }) => line),
    });
  }
  expect(inApp).toEqual(inModel);

  await tillOf(room).same(model, [side]);

  const billed = [];
  const bought = side === 'purchase';
  for (const { line } of goods) {
    const row = goodsRows.get(line)!;
    billed.push({ goods: goodsOf.get(line), billed: Number(row.billed_quantity ?? 0), to_bill: Number(row.to_bill_quantity ?? 0), to_credit: Number(row.to_credit_quantity ?? 0), ...(bought ? { not_here: Number(row.not_here_quantity ?? 0) } : {}) });
  }
  expect(billed).toEqual(goods.map(({ name }) => ({ goods: JSON.stringify(name), billed: Number(money.billed(name)), to_bill: Number(money.toBill(name)), to_credit: 'order' in name ? Number(money.toCredit(name)) : 0, ...(bought ? { not_here: Number(money.billedNotHere(name)) } : {}) })));
  const orders = model.orders().filter((order) => model.order(order).kind === side);
  const saysOf = new Map((await room.rows(`erp_${side}_order`)).map(({ id, billed: says }) => [id as string, says]));
  expect(orders.map((order) => [order, saysOf.get(orderIdOf(order))])).toEqual(orders.map((order) => [order, money.howFarBilled(order)]));
};
const same = (sides: Side[]): Trade['same'] => async (stage, model) => {
  await trade().same(stage, model);
  await nameDrafts(stage, model);
  for (const side of sides) await sameBills(side, stage, model);
};

const LATER = { credits: false, payments: false, matching: false, 'credit limits': false, 'closed accounts': false, exports: false };
/** For `tellStories`: a story of stage 2 with bills and what is brought over. What the later cards of stage 3 build is left out. */
type More = NonNullable<Trade['money']>;
const withBills = (sides: Side[], more: More): Trade => ({
  ...trade(),
  money: { ...LATER, "suppliers' bills": sides.includes('purchase'), ...more },
  empty: async (room) => {
    const engine = room.stack.kernel.getService<any>('objectql');
    for (const object of MONEY_RECORDS) await engine.delete(object, { where: { id: { $ne: '' } }, multi: true, context: { isSystem: true } });
  },
  prepare,
  same: same(sides),
  // The opening items of the other side have a story of their own.
  skip: (step, stage, model) => {
    const open = (item: string) => sides.some((side) => model.money.items(side).some(({ id }) => id === item));
    if (step.do === 'save money bill') return !sides.includes(step.bill.side);
    if (step.do === 'credit') return model.order(step.orders[0]).kind === 'purchase' && !sides.includes('purchase');
    // A payment may name what is not open here, because something before it was left out.
    if (step.do === 'save payment') return !sides.includes(['received', 'paid back'].includes(step.payment.kind) ? 'sales' : 'purchase') || (step.payment.lines ?? []).some(({ item }) => item !== undefined && !open(item));
    if ('payment' in step && !payments.has(step.payment)) return true;
    if (step.do === 'match' || step.do === 'write off') return step.items.some((one) => !open(typeof one === 'string' ? one : one.item));
    if (step.do === 'undo') return !model.money.matches().some(({ number }) => number === step.match);
    return 'bill' in step && typeof step.bill === 'string' && !model.money.bills().includes(step.bill) && !bills.has(step.bill);
  },
});
export const billsToCustomers = (more: More = {}) => withBills(['sales'], more);
/** Of both sides, because suppliers bill what customers ordered. */
export const billsOfBothSides = (more: More = {}) => withBills(['sales', 'purchase'], more);
