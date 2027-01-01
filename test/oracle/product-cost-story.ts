/**
 * Short stories of what products cost and little else (part 4C): a few pieces of two to four items for a few cents, made of each other by work
 * orders within some days, reworked, issued and brought back, reported, finished, reopened and reversed, some of it dated back, some sent back
 * to its supplier, with a run of the costing job now and then and, in every fourth story or so, closings of the accounts.
 */
import type { CostStep } from './cost-story';
import type { ConvertingStep } from './converting-story';
import type { MakingStep } from './making-story';
import type { MoneyStep } from './money-story';
import { createModel, type ConversionLine, type Day, type Model, type Movement, type Operation } from './model';
import { addDays, dice, nameOnFailure, play, settle, world, type Step, type World } from './story';
import type { TradeStep } from './trade-story';

export type ProductCostStep = Step | ConvertingStep | CostStep | MakingStep | TradeStep | MoneyStep;
export interface ProductCostStory {
  seed: number;
  today: Day;
  /** The number of tries. */
  length?: number;
  /** Which stories are told: all kinds in turn when it is left out. */
  kind?: (typeof KINDS)[number];
  conversions?: boolean;
  /** Part 5C: suppliers do an operation of every second order. The world is `workshopWithSuppliers` then. */
  outside?: boolean;
}
/** `rework`: orders take their own product. `chain`: an item is made of the ones before it. `anything`: of any. `one day`: all on one day. */
const KINDS = ['anything', 'rework', 'chain', 'one day'] as const;

/** The world that these stories are for. */
export const workshopWorld = (today: Day) => world(today, true, true, true);

/** With a service that suppliers do for work orders: one for our currency, one for dinars and with a tax that counts as cost. */
export const workshopWithSuppliers = (today: Day): World => {
  const { items, market, workshop, ...rest } = workshopWorld(today);
  return {
    ...rest,
    items: [...items, { code: 'COAT', group: 'GOODS', unit: 'piece', decimals: 0, kind: 'service', mayExceed: '100' }],
    market: { ...market!, offers: [...market!.offers, { item: 'COAT', supplier: 'SU1', unit: 'piece', currency: 'USD', price: '0.35' }, { item: 'COAT', supplier: 'SU2', unit: 'piece', currency: 'KWD' }] },
    workshop: { ...workshop!, centers: [...workshop!.centers, { code: 'SHED', supplier: 'SU1' }] },
  };
};

/** It works on a model of its own, or on the one given. `look` sees the model after each step that was told. */
export function productCostStory({ seed, today, outside = false, length = outside ? 100 : 60, kind = KINDS[seed % KINDS.length], conversions = seed % 3 === 0 }: ProductCostStory, look: (model: Model, step: ProductCostStep) => void = () => {}): ProductCostStep[] {
  nameOnFailure({ seed }, 'productCostStory');
  const { between, chance, pick } = dice(seed);
  const items = ['BOLT', 'LAMP', 'PNT1', 'WIRE'].slice(0, between(kind === 'chain' ? 3 : 2, 4));
  /** In some stories nearly all of what is there goes on. */
  const goesOn = pick([0.3, 0.6, 0.95]);
  /** A closing keeps documents from being dated back, so there are few stories with one. */
  const closes = chance(0.25);
  const places = outside ? workshopWithSuppliers(today) : workshopWorld(today);
  const steps: ProductCostStep[] = [];
  const moments: number[] = [];
  let [day, moment, documents] = [today, Date.parse(today), 0];
  const model = createModel({ now: () => moment + 1000, costs: true, workOrderCosts: true, outsideWorkCosts: outside });
  settle(model, places);
  const newId = (letter: string) => `${letter}${String(++documents).padStart(4, '0')}`;
  /** Only what is accepted is told. */
  const tell = (step: ProductCostStep) => ask(step).ok;
  const ask = (step: ProductCostStep) => {
    const answer = play(model, step, moments, places);
    if (!answer.ok) return answer;
    moment = step.do === 'next day' ? Date.parse(step.day) : moment + 60_000;
    moments.push(moment);
    steps.push(step);
    look(model, step);
    return answer;
  };
  const date = () => (kind === 'one day' ? day : addDays(day, -pick([0, 0, 0, 1, 1, 2])));
  /** What can still leave on a day. */
  const there = (item: string, on: Day) => {
    const rows = model.ledger().filter((row) => row.item === item);
    const endOf = (one: Day) => rows.reduce((sum, row) => (row.date <= one ? sum + Number(row.quantity) : sum), 0);
    return Math.floor(Math.min(...[on, ...rows.map((row) => row.date).filter((one) => one > on)].map(endOf)));
  };
  const part = (most: number) => (chance(goesOn) ? most : between(1, most));
  const cents = (most: number) => (between(0, most) / 100).toFixed(2);

  const move = (movement: Pick<Movement, 'type' | 'reason' | 'from' | 'to' | 'lines'>, on: Day) => {
    const id = newId('M');
    if (!tell({ do: 'save', movement: { id, date: on, ...movement }, by: 'manager' }) || !tell({ do: 'post', movement: id, by: 'manager' })) return;
    if (chance(0.15)) tell({ do: 'reverse', movement: id, as: newId('M'), date: chance(0.6) ? on : day, by: 'manager' });
  };
  const receive = () => move({
    type: 'receipt', reason: pick(['purchase', 'purchase', 'purchase', 'found']), to: 'WH1',
    lines: [{ item: pick(items), quantity: String(between(1, 9)), ...(chance(0.85) ? { unitCost: cents(chance(0.5) ? 40 : 900) } : {}) }],
  }, date());
  const issue = () => {
    const [on, item] = [date(), pick(items)];
    const most = there(item, on);
    if (most > 0) move({ type: 'issue', reason: 'own use', from: 'WH1', lines: [{ item, quantity: String(part(most)) }] }, on);
  };
  const setCost = () => {
    const rows = model.ledger().filter(({ reason, quantity, reverses }) => reason === 'purchase' && Number(quantity) > 0 && reverses === null);
    if (rows.length === 0) return;
    const { document, line } = pick(rows);
    tell({ do: 'cost entry', entry: { id: newId('E'), kind: 'set cost', date: date(), lines: [{ document, line, cost: cents(900) }] }, by: 'accounts manager' });
  };
  const convert = () => {
    const on = date();
    const out = items.filter((item) => there(item, on) > 0 && chance(0.6)).slice(0, 2);
    const comeIn = items.filter((item) => !out.includes(item) && chance(0.7));
    if (out.length === 0 || comeIn.length === 0) return;
    const conversion = newId('V');
    const lines: ConversionLine[] = [
      ...out.map((item): ConversionLine => ({ side: 'out', item, quantity: String(part(there(item, on))) })),
      ...comeIn.map((item, at): ConversionLine => ({ side: 'in', item, quantity: String(between(1, 9)), share: at === 0 ? between(1, 3) : between(0, 3) })),
    ];
    if (!tell({ do: 'save conversion', conversion: { id: conversion, date: on, warehouse: 'WH1', shareBy: 'typed shares', lines }, by: 'manager' })) return;
    if (tell({ do: 'post conversion', conversion, by: 'manager' }) && chance(0.2)) tell({ do: 'reverse conversion', conversion, as: newId('V'), date: chance(0.6) ? on : day, by: 'manager' });
  };

  const { making } = model;
  const orders = (...states: string[]) => making.orders().map((id) => making.order(id)).filter(({ status }) => states.includes(status));
  const newOrder = () => {
    if (orders('released', 'draft').length >= 5) return;
    const at = kind === 'chain' ? between(1, items.length - 1) : between(0, items.length - 1);
    const product = items[at];
    const from = kind === 'chain' ? items.slice(0, at) : items;
    const materials = kind === 'rework' && chance(0.7) ? [product] : from.filter(() => chance(0.5)).slice(0, 2);
    const id = newId('W');
    const make: Operation = { number: 10, name: 'Make', reported: true, minutes: between(0, 9), ...(chance(0.5) ? { workCenter: pick(['SAW1', 'OVEN']) } : {}) };
    const coat: Operation[] = outside && chance(0.7) ? [{ number: pick([5, 20]), name: 'Coat', service: 'COAT', workCenter: 'SHED', supplier: pick(['SU1', 'SU1', 'SU2']) }] : [];
    const isSaved = tell({
      do: 'save work order', by: 'production',
      order: {
        id, product, quantity: between(1, 9), from: 'WH1', to: 'WH1', bill: null, mayExceed: 100,
        materials: materials.map((item) => ({ item, quantity: chance(0.7) ? 1 : cents(300), how: item === product || chance(0.7) ? 'by hand' : 'when reported', operation: 10 })),
        operations: [make, ...coat],
      },
    });
    if (isSaved) tell({ do: 'release work order', order: id, by: 'production' });
  };
  const takeMaterial = () => {
    const [on, order] = [date(), pick(orders('released'))];
    if (!order || order.materials.length === 0) return;
    const { line, item } = pick(order.materials);
    const most = there(item, on);
    if (most < 1) return;
    const id = newId('I');
    if (tell({ do: 'save material issue', issue: { id, kind: 'issue', order: order.id, warehouse: 'WH1', date: on, lines: [{ material: line, item, quantity: String(part(most)) }] }, by: 'manager' })) tell({ do: 'post material issue', issue: id, by: 'manager' });
  };
  const bringBack = () => {
    const order = pick(orders('released'));
    if (!order || order.materials.length === 0) return;
    const { line, item } = pick(order.materials);
    const id = newId('B');
    if (!tell({ do: 'save material issue', issue: { id, kind: 'return', order: order.id, warehouse: 'WH1', date: date(), lines: [{ material: line, item, quantity: String(between(1, 4)) }] }, by: 'manager' })) return;
    if (!tell({ do: 'post material issue', issue: id, by: 'manager' })) tell({ do: 'delete material issue', issue: id, by: 'manager' });
  };
  const report = () => {
    const order = pick(orders('released'));
    if (!order) return;
    const id = newId('P');
    if (!tell({ do: 'save report', report: { id, order: order.id, operation: 10, date: date(), good: chance(0.9) ? between(1, 6) : 0, minutes: chance(0.5) ? 0 : between(1, 9), anyway: true }, by: 'production' })) return;
    if (!tell({ do: 'post report', report: id, by: 'production' })) tell({ do: 'delete report', report: id, by: 'production' });
  };
  const takeBack = () => {
    const posted = [...making.reports().map((id) => making.reportOf(id)), ...making.issues().map((id) => making.issue(id))].filter(({ status }) => status === 'posted');
    const one = pick(posted);
    if (one) tell({ do: 'reverse made', document: one.id, as: newId('R'), date: chance(0.5) ? one.date : day, by: making.reports().includes(one.id) ? 'production' : 'manager' });
  };
  const finish = () => {
    const order = pick(orders('released'));
    if (order) tell({ do: 'finish', order: order.id, anyway: true, by: 'production' });
  };
  const reopen = () => {
    const order = pick(orders('finished', 'draft', 'released'));
    if (!order) return;
    if (order.status !== 'draft') tell({ do: 'reopen work order', order: order.id, by: 'production' });
    if (chance(0.8)) tell({ do: 'release work order', order: order.id, by: 'production' });
    else if (chance(0.5)) tell({ do: 'finish', order: order.id, anyway: true, by: 'production' });
  };

  // ---- Work done outside ----

  const purchases = (...states: string[]) => model.orders().filter((id) => states.includes(model.order(id).status) && model.order(id).lines[0].operation);
  const price = () => (chance(0.85) ? { price: cents(chance(0.7) ? 90 : 700) } : {});
  const orderWork = () => {
    const order = pick(orders('released', 'released', 'draft').filter(({ operations }) => operations.some(({ service }) => service)));
    const coat = order?.operations.find(({ service }) => service);
    if (!coat) return;
    const id = newId('O');
    const line = { item: 'COAT', quantity: String(between(2, 9)), ...price(), paysScrap: chance(0.4), operation: { order: order.id, number: coat.number } };
    if (tell({ do: 'save order', order: { id, kind: 'purchase', date: day, partner: coat.supplier ?? 'SU1', lines: [line] }, by: 'purchasing' })) tell({ do: 'confirm', order: id, by: 'purchasing' });
  };
  const changeWork = () => {
    const id = pick(purchases('confirmed', 'draft'));
    if (!id) return;
    if (chance(0.3) && tell({ do: 'cancel', order: id, by: 'purchasing' })) return;
    const { status, partner, lines } = model.order(id);
    if (status === 'confirmed') tell({ do: 'reopen', order: id, by: 'purchasing' });
    const { line, item, quantity, paysScrap, operation } = lines[0];
    tell({ do: 'save order', order: { id, kind: 'purchase', date: day, partner, lines: [{ line, item, quantity, ...price(), paysScrap, operation: { order: operation!.order, number: operation!.number! } }] }, by: 'purchasing' });
    if (chance(0.8)) tell({ do: 'confirm', order: id, by: 'purchasing' });
  };
  const receiveWork = () => {
    const order = pick(purchases('confirmed').filter((one) => {
      const [{ open, operation }] = model.order(one).lines;
      return Number(open) > 0 && making.order(operation!.order).status === 'released';
    }));
    if (!order) return;
    const [good, scrapped, id] = [between(0, Number(model.order(order).lines[0].open)), chance(0.3) ? between(1, 2) : 0, newId('G')];
    if (!tell({
      do: 'save document', by: 'manager',
      document: { id, kind: 'receipt', partner: model.order(order).partner, warehouse: 'WH1', date: date(), lines: [{ order, orderLine: 1, quantity: String(good), ...(scrapped > 0 ? { scrapped, reason: 'work' } : {}), anyway: true }] },
    })) return;
    if (!tell({ do: 'post document', document: id, by: 'manager' })) tell({ do: 'delete document', document: id, by: 'manager' });
  };
  const takeWorkBack = () => {
    const one = pick(model.documents().map((id) => model.document(id)).filter(({ kind, status, lines }) => kind === 'receipt' && status === 'posted' && lines[0].item === 'COAT'));
    if (one) tell({ do: 'reverse document', document: one.id, as: newId('R'), date: chance(0.5) ? one.date : day, by: 'manager' });
  };
  const { money } = model;
  const billWork = () => {
    const order = pick(purchases('confirmed', 'closed'));
    if (!order) return;
    const [id, on] = [newId('L'), date()];
    const line = { goods: { order, line: 1 }, quantity: String(between(1, 7)), price: cents(900) };
    if (chance(0.1)) {
      if (tell({ do: 'save money bill', bill: { id, side: 'purchase', kind: 'settled outside', partner: model.order(order).partner, date: on, lines: [line] }, by: 'accounts manager' })) tell({ do: 'post money bill', bill: id, by: 'accounts manager' });
      return;
    }
    const bill = { id, side: 'purchase', kind: 'bill', partner: model.order(order).partner, date: on, number: `inv-${id}` } as const;
    if (!tell({ do: 'save money bill', bill: { ...bill, lines: [line] }, by: 'accounts manager' })) return;
    tell({ do: 'save money bill', bill: { ...bill, paper: money.showBill(id).total, lines: [{ ...line, line: 1 }] }, by: 'accounts manager' });
    const post = () => ask({ do: 'post money bill', bill: id, by: 'accounts manager' });
    const answer = post();
    if (answer.ok) return;
    // Rule 71 does not say what the button answers where there is no difference, so it is pressed only where Post asks for it, and not where the day is closed.
    if (answer.rule === 71 && tell({ do: 'accept difference', bill: id, by: 'accounts manager' }) && post().ok) return;
    tell({ do: 'delete money bill', bill: id, by: 'accounts manager' });
  };
  const correctBill = () => {
    const posted = pick(money.bills().map((id) => money.showBill(id)).filter(({ status, kind }) => status === 'posted' && kind !== 'credit'));
    if (!posted) return;
    if (chance(0.4)) return void tell({ do: 'reverse money bill', bill: posted.id, as: newId('R'), date: chance(0.5) ? posted.date : day, by: 'accounts manager' });
    const id = newId('C');
    const bill = { id, side: 'purchase', kind: 'credit', partner: posted.partner, date: day, number: `inv-${id}` } as const;
    const line = { credits: { bill: posted.id, line: 1 }, ...(chance(0.6) ? { amount: cents(Math.max(1, Math.floor(Number(posted.lines[0].amount) * 100))) } : { quantity: '1' }) };
    if (!tell({ do: 'save money bill', bill: { ...bill, lines: [line] }, by: 'accounts manager' })) return;
    tell({ do: 'save money bill', bill: { ...bill, paper: money.showBill(id).total, lines: [{ ...line, line: 1 }] }, by: 'accounts manager' });
    if (!tell({ do: 'post money bill', bill: id, by: 'accounts manager' })) tell({ do: 'delete money bill', bill: id, by: 'accounts manager' });
  };

  // ---- What goes back to a supplier, and closings ----

  const buy = () => {
    const [order, id, on] = [newId('O'), newId('G'), date()];
    const quantity = String(between(2, 9));
    if (!tell({ do: 'save order', order: { id: order, kind: 'purchase', date: day, partner: 'SU1', lines: [{ item: pick(items), quantity, price: cents(chance(0.5) ? 40 : 900), warehouse: 'WH1' }] }, by: 'purchasing' })) return;
    if (!tell({ do: 'confirm', order, by: 'purchasing' })) return;
    if (!tell({ do: 'save document', document: { id, kind: 'receipt', partner: 'SU1', warehouse: 'WH1', date: on, lines: [{ order, orderLine: 1, quantity }] }, by: 'manager' })) return;
    if (tell({ do: 'post document', document: id, by: 'manager' }) && chance(0.4)) sendBack(id, on);
  };
  const sendBack = (of: string, on: Day) => {
    const { item, quantity } = model.document(of).lines[0];
    const most = Math.min(there(item, on), Number(quantity));
    if (most < 1) return;
    const id = newId('T');
    if (!tell({ do: 'save return', back: { id, of, warehouse: 'WH1', date: on, lines: [{ returns: 1, quantity: String(between(1, most)) }] }, by: 'manager' })) return;
    if (!tell({ do: 'post document', document: id, by: 'manager' })) tell({ do: 'delete document', document: id, by: 'manager' });
  };
  const goods = (kind: 'receipt' | 'return') => model.documents().map((id) => model.document(id)).filter((one) => one.kind === kind && one.status === 'posted' && one.lines.every(({ item }) => items.includes(item)));
  const sendSomeBack = () => {
    const receipt = pick(goods('receipt'));
    if (receipt) sendBack(receipt.id, chance(0.5) ? receipt.date : day);
  };
  const undoReturn = () => {
    const back = pick(goods('return'));
    if (back) tell({ do: 'reverse document', document: back.id, as: newId('R'), date: chance(0.4) ? back.date : day, by: 'manager' });
  };
  /** Of the days before, mostly after a run. Now and then an order was finished after it: such a closing is to be refused (rule 88). */
  const close = () => {
    if (chance(0.7)) run();
    if (chance(0.3)) {
      finish();
      nextDay();
    }
    const through = addDays(day, -pick([1, 1, 2]));
    if (through > model.accountsClosedThrough() && tell({ do: 'close', through, by: 'manager' })) tell({ do: 'close accounts', through, by: 'accounts manager' });
  };

  const nextDay = () => {
    if (kind === 'one day' && chance(0.7)) return;
    day = addDays(day, 1);
    tell({ do: 'next day', day });
  };
  const run = () => void tell({ do: 'value' });

  const bag = Object.entries({ receive: 4, issue: 1, setCost: 1, convert: conversions ? 2 : 0, newOrder: 3, takeMaterial: 6, bringBack: 2, report: 6, takeBack: 2, finish: 2, reopen: 1, nextDay: 1, run: 3,
    buy: 2, sendSomeBack: 1, undoReturn: 1, close: closes ? 1 : 0, ...(outside ? { orderWork: 6, changeWork: 1, receiveWork: 9, takeWorkBack: 1, billWork: 4, correctBill: 2 } : {}) })
    .flatMap(([name, weight]) => Array.from({ length: weight }, () => name));
  const tellers: Record<string, () => void> = { receive, issue, setCost, convert, newOrder, takeMaterial, bringBack, report, takeBack, finish, reopen, nextDay, run, buy, sendSomeBack, undoReturn, close, orderWork, changeWork, receiveWork, takeWorkBack, billWork, correctBill };
  receive();
  receive();
  newOrder();
  for (let tries = 0; tries < length; tries++) tellers[pick(bag)]();
  run();
  return steps;
}
