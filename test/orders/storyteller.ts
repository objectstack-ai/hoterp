import { expect } from 'vitest';
import type { ForRef } from '../oracle/stock';
import type { LineRef, Order, OrderLine } from '../oracle/trade';
import type { TradeKind } from '../oracle/trade-story';
import type { Model } from '../oracle/model';
import type { Answer } from '../kit/app';
import { refusedWith, type Acts, type Stage, type Trade } from '../movements/storyteller';
import { ORDER_BUTTON_REFUSALS } from '../../src/posting/order-buttons';
import * as confirm from '../../src/actions/confirm-order.action';
import * as end from '../../src/actions/close-order.action';
import * as cancel from '../../src/actions/cancel-order.action';
import * as dates from '../../src/actions/change-dates.action';
import { DeliverLines } from '../../src/actions/deliver.action';
import { ReceiveLines } from '../../src/actions/receive.action';
import { shareOut } from './reserving/share-out';

/** Why *Order* refuses, and does not only find nothing to order. */
export const SUPPLIER_INACTIVE = ' is inactive. Choose another supplier.';

type Side = 'sales' | 'purchase';
const ORDERS = {
  sales: { object: 'erp_sales_order', field: 'sales_order', party: 'customer', due: 'promised_on' },
  purchase: { object: 'erp_purchase_order', field: 'purchase_order', party: 'supplier', due: 'expected_on' },
} as const;
export const DOCUMENTS = {
  sales: { object: 'erp_delivery', field: 'delivery', party: 'customer', date: 'delivery_date', post: 'erp_post_delivery', reverse: 'erp_reverse_delivery' },
  purchase: { object: 'erp_purchase_receipt', field: 'purchase_receipt', party: 'supplier', date: 'receipt_date', post: 'erp_post_receipt', reverse: 'erp_reverse_receipt' },
} as const;

/** An order or a document of the story in the app. */
interface Told { id: string; side: Side }
/** Of the story that is told now. */
const orders = new Map<string, Told>();
const documents = new Map<string, Told>();
/** Drafts that Deliver and Receive have just made, until `nameDrafts` finds which is which. */
let unnamed: { as: string; side: Side; ids: string[] } | undefined;
/** Where the app has a document that another card's act makes. */
export const know = (stage: Stage, name: string, side: Side, id: string) => {
  documents.set(name, { id, side });
  stage.documents.set(name, { id, whole: true });
};
/** Who writes requests in a story, by the id of the user. */
export const writers = new Map<string, string>();
/** The purchase requests of the story in the app, which `test/requests/story-acts.ts` tells. */
export const requests = new Map<string, string>();
/** Drafts that *Order* has made, until the second calculation has made them too and says what the story calls each. */
let unnamedOrders: { as: string; numbers: string[] }[] = [];
export const nameLater = (as: string, made: { order: string }[]) => void unnamedOrders.push({ as, numbers: made.map(({ order }) => order) });
/** Each has its supplier, and those of one supplier come one after the other in both. */
const nameThem = async ({ room }: Stage, model: Model) => {
  for (const { as, numbers } of unnamedOrders.splice(0)) {
    const made = (await room.rows('erp_purchase_order')).filter(({ order_number }) => numbers.includes(order_number)).sort((a, b) => (a.order_number < b.order_number ? -1 : 1));
    for (let n = 1; model.orders().includes(`${as}-${n}`); n++) {
      const { partner } = model.order(`${as}-${n}`);
      const at = made.findIndex(({ supplier }) => room.codeOf(supplier) === partner);
      expect(at, `a draft of ${partner} that ${as} makes`).toBeGreaterThan(-1);
      orders.set(`${as}-${n}`, { id: made.splice(at, 1)[0].id, side: 'purchase' });
    }
    expect(made.map(({ order_number }) => order_number)).toEqual([]);
  }
};
export const ordersTold = (): Iterable<[name: string, { id: string }]> => orders;
/** Where the app has an order that another card's act makes. */
export const knowOrder = (name: string, side: Side, id: string) => void orders.set(name, { id, side });
export const orderIdOf = (name: string) => orders.get(name)!.id;
export const documentOf = (name: string) => documents.get(name)!;
export const orderOf = (name: string) => orders.get(name)!;

const day = (value: unknown) => (value == null ? null : String(value).slice(0, 10));
const lineId = async ({ room }: Stage, object: string, field: string, id: string, line: number) =>
  (await room.rows(object, { [field]: id })).find(({ line_number }) => line_number === line)!.id as string;
export const requestLine = (stage: Stage, { request, line }: { request: string; line: number }) =>
  lineId(stage, 'erp_purchase_request_line', 'purchase_request', requests.get(request)!, line);
export const orderLine = (stage: Stage, { order, line }: { order: string; line: number }) => {
  const { id, side } = orders.get(order)!;
  return lineId(stage, `${ORDERS[side].object}_line`, ORDERS[side].field, id, line);
};
/** The work orders of a story that has them, in the app: test/making/issues/storyteller.ts. */
export const workOrders = new Map<string, string>();
/** What something is bought or made for: the fields of its record. */
export const linksTo = async (stage: Stage, link: ForRef | null | undefined) => ({
  sales_order_line: link && !link.isMaterial ? await orderLine(stage, link) : null,
  work_order_material: link?.isMaterial ? await lineId(stage, 'erp_work_order_material', 'work_order', workOrders.get(link.order)!, link.line) : null,
});

/** What a grid sends: the rows that are gone, those that differ and those that are new, all of them or none. `values` answers a row as the app has it. */
export const saveLines = async (
  { room }: Stage, by: string, object: string, field: string, id: string, head: Record<string, unknown> | null, lines: { line?: number; values: Record<string, unknown> }[],
  { emptyIsZero = true } = {},
): Promise<Answer> => {
  const there = await room.rows(object, { [field]: id });
  const kept = new Set(lines.map(({ line }) => line));
  const differs = (row: Record<string, any>, values: Record<string, unknown>) => Object.entries(values).some(([name, value]) => {
    const now = /_on$/.test(name) ? day(row[name]) : typeof value === 'number' && (emptyIsZero || row[name] != null) ? Number(row[name] ?? 0) : (row[name] ?? null);
    return now !== value;
  });
  const operations = [
    ...(head ? [{ object: object.replace(/_line$/, ''), action: 'update', id, data: head }] : []),
    ...there.filter(({ line_number }) => !kept.has(line_number)).map((row) => ({ object, action: 'delete', id: row.id })),
    ...lines.flatMap(({ line, values }) => {
      const row = there.find(({ line_number }) => line_number === line);
      if (!row) return [{ object, action: 'create', data: { [field]: id, ...values } }];
      return differs(row, values) ? [{ object, action: 'update', id: row.id, data: values }] : [];
    }),
  ];
  if (operations.length === 0) return { ok: true, status: 200 } as Answer;
  return room.call(by as 'sales', 'POST', '/batch', { operations, atomic: true });
};

const press = (stage: Stage, object: string, action: string, name: string, by: string, params: Record<string, unknown> = {}) =>
  stage.room.call(by as 'sales', 'POST', `/actions/${object}/${action}/${(orders.get(name) ?? documents.get(name))!.id}`, { params });
const pressTicked = async (stage: Stage, side: Side, lines: LineRef[], action: string, by: string, params: Record<string, unknown> = {}) => {
  const ids = await Promise.all(lines.map((line) => orderLine(stage, line)));
  return stage.room.call(by as 'sales', 'POST', `/actions/${ORDERS[side].object}_line/${action}`, { params: { ...params, _selectedIds: ids } });
};
const pressLines = (stage: Stage, order: string, lines: number[], action: (side: Side) => string, by: string, params: Record<string, unknown> = {}) => {
  const { side } = orders.get(order)!;
  return pressTicked(stage, side, lines.map((line) => ({ order, line })), action(side), by, params);
};
/** The last is the platform's, for a button whose body names a price they may not see. */
export const NOT_THEIRS = ['PERMISSION_DENIED', 'NOT_ALLOWED', 'DOCUMENT_NOT_FOUND', 'RESOURCE_NOT_FOUND'];
const button = (word: string, codes: readonly string[]) => async ({ order, by, anyway }: { order: string; by: string; anyway?: boolean }, stage: Stage) => {
  const { side } = orders.get(order)!;
  return refusedWith(await press(stage, ORDERS[side].object, `erp_${word}_${side}_order`, order, by, anyway ? { confirm_anyway: true } : {}), [...codes, ...NOT_THEIRS]);
};

/**
 * Deliver and Receive for ticked lines. The app refuses where nothing comes out, the second calculation answers that it made nothing: `same` finds a draft
 * that only one of the two has.
 */
const proposal = (side: Side, action: { name: string; refusals?: object }, nothing: string) =>
  async ({ lines, as, by }: { lines: LineRef[]; as: string; by: string }, stage: Stage) => {
    const answer = await pressTicked(stage, side, lines, action.name, by);
    if (answer.code === nothing) return { ok: true };
    if (answer.ok) unnamed = { as, side, ids: answer.data.drafts.map(({ id }: { id: string }) => id) };
    return refusedWith(answer, [...Object.keys(action.refusals!), ...NOT_THEIRS]);
  };
/** The design leaves open in which order the drafts of one press are made, so each gets the name of the one that has the same order line. */
const nameDrafts = async (stage: Stage, model: Model) => {
  if (!unnamed) return;
  const { as, side, ids } = unnamed;
  unnamed = undefined;
  const { object, field } = DOCUMENTS[side];
  const lines = (await stage.room.rows(`${object}_line`)).filter((line) => ids.includes(line[field]));
  const names = model.documents().filter((name) => name.startsWith(`${as}-`));
  for (const name of names) {
    const [{ order, orderLine: line }] = model.document(name).lines;
    const wanted = await orderLine(stage, { order, line });
    know(stage, name, side, lines.find(({ order_line }) => order_line === wanted)?.[field]);
  }
  expect(names.map((name) => documentOf(name).id).sort(), `the drafts ${as}`).toEqual(ids.sort());
};

/** What a button answered in full, by its step, for those that compare what it says. */
export const answers = new WeakMap<object, Answer>();

/** With `more`: what a line has beside what every story knows. `changes` sends the lines of an order that was there. */
export const saveOrder = async (
  order: Order, by: string, stage: Stage, more: (line: OrderLine) => Promise<Record<string, unknown>> = async () => ({}), changes = saveLines,
): Promise<Answer> => {
  const { object, field, party, due } = ORDERS[order.kind];
  const { room, unitOf } = stage;
  const old = orders.get(order.id);
  const there = new Map<number, Record<string, any>>(old ? (await room.rows(`${object}_line`, { [field]: old.id })).map((row) => [row.line_number, row]) : []);
  const lines = await Promise.all(order.lines.map(async (told) => {
    const { line, item, quantity, unit, warehouse, price, due: day = null, for: link, request, taxRate, operation, paysScrap } = told;
    const now = there.get(line!);
    // Somebody enters a discount when it is another than the line has. Left out, it stays where the line has it from a blanket order.
    const entered = told.discount ?? (!now || now.blanket_order_line ? undefined : '0');
    const discount = entered === undefined || (now && Number(now.discount ?? 0) === Number(entered)) ? undefined : entered;
    return {
    line,
    values: {
      item: room.idOf(item), quantity: Number(quantity), ...(unit ? { unit: unitOf(unit) } : {}), // A line for outside work has the warehouse of its work order, and keeps it once confirmed.
      ...(operation && !warehouse ? {} : { warehouse: warehouse ? room.idOf(warehouse) : null }),
      ...(price === undefined ? {} : { price: price === null ? null : Number(price) }), ...(discount === undefined ? {} : { discount: Number(discount) }), [due]: day, ...(taxRate === undefined ? {} : { tax_rate: taxRate && room.idOf(taxRate) }),
      ...(await more(told)),
      ...(order.kind === 'purchase' ? { ...(await linksTo(stage, link)), purchase_request_line: request ? await requestLine(stage, request) : null } : {}),
      // A story numbers operations below zero too: 100 more in the app, as test/making/issues/storyteller.ts has them.
      ...(operation ? { work_order_operation: (await room.rows('erp_work_order_operation', { work_order: workOrders.get(operation.order), operation_number: 100 + operation.number }))[0]!.id } : {}),
      ...(paysScrap === undefined ? {} : { scrapped_is_paid: paysScrap }),
    },
    };
  }));
  const head = {
    [party]: room.idOf(order.partner), order_date: order.date, ...(order.currency ? { currency: order.currency } : {}),
    ...(order.terms === undefined ? {} : { payment_terms: order.terms && room.idOf(order.terms) }),
    ...(order.reserve ? { reserve_stock: order.reserve.replace(' ', '_') } : {}), ...(order.address ? { delivery_address: order.address } : {}),
    ...(order.kind === 'purchase' || order.deposit === undefined ? {} : { deposit_percent: order.deposit === null ? null : Number(order.deposit) }),
  };
  // The platform keeps an order in its currency as long as a deleted line of it is in the recycle bin.
  if (old && order.currency) await room.stack.kernel.getService<any>('objectql').empty(`${object}_line`, { context: { isSystem: true } });
  if (old) return changes(stage, by, `${object}_line`, field, old.id, head, lines);
  const made = await room.call(by as 'sales', 'POST', `/data/${object}`, head);
  if (!made.ok) return made;
  const id = (made.data.record ?? made.data).id as string;
  const saved = await saveLines(stage, by, `${object}_line`, field, id, null, lines);
  if (saved.ok) orders.set(order.id, { id, side: order.kind });
  else expect(await room.call(by as 'sales', 'DELETE', `/data/${object}/${id}`)).toMatchObject({ ok: true });
  return saved;
};

export const orderActs: Acts = {
  'save order': ({ order, by }, stage) => saveOrder(order, by, stage),
  async 'delete order'({ order, by }, { room }) {
    const { id, side } = orders.get(order)!;
    const answer = await room.call(by as 'sales', 'DELETE', `/data/${ORDERS[side].object}/${id}`);
    if (answer.ok) orders.delete(order);
    return answer;
  },
  confirm: button('confirm', [...Object.keys(confirm.ConfirmSalesOrder.refusals!), ...Object.keys(confirm.ConfirmPurchaseOrder.refusals!)]),
  reopen: button('reopen', ORDER_BUTTON_REFUSALS),
  'close order': button('close', Object.keys(end.CloseSalesOrder.refusals!)),
  cancel: button('cancel', Object.keys(cancel.CancelSalesOrder.refusals!)),
  async 'copy order'({ order, as, by }, stage) {
    const { side } = orders.get(order)!;
    const answer = await press(stage, ORDERS[side].object, `erp_copy_${side}_order`, order, by);
    if (answer.ok) orders.set(as, { id: answer.data.id, side });
    return refusedWith(answer, [...ORDER_BUTTON_REFUSALS, ...NOT_THEIRS]);
  },
  async 'order low'(step, stage) {
    const { levels, as, supplier, by } = step;
    const { room } = stage;
    const placeOf = ({ item, warehouse }: { item: string; warehouse: string }) => `${item} ${warehouse}`;
    const there = new Map((await room.rows('erp_reorder_level')).map(({ id, item, warehouse }) => [placeOf({ item: room.codeOf(item)!, warehouse: room.codeOf(warehouse)! }), id]));
    const answer = await room.call(by as 'purchasing', 'POST', '/actions/erp_reorder_level/erp_order_low_stock', {
      params: { ...(supplier ? { supplier: room.idOf(supplier) } : {}), _selectedIds: levels.map((level) => there.get(placeOf(level))) },
    });
    answers.set(step, answer);
    // The second calculation answers that it made nothing, and does not refuse it. After the step both have the same orders. An inactive supplier both refuse.
    if (!answer.ok && answer.code === 'NOTHING_TO_ORDER') return { ok: !answer.message?.includes(SUPPLIER_INACTIVE), message: answer.message };
    if (answer.ok) {
      const numbers = new Set(answer.data.made.map(({ order }: { order: string }) => order));
      const made = new Set((await room.rows('erp_purchase_order')).filter(({ order_number }) => numbers.has(order_number)).map(({ id }) => id as string));
      const rows = (await room.rows('erp_purchase_order_line')).filter(({ purchase_order }) => made.has(purchase_order));
      const lines = new Map(rows.map((row) => [placeOf({ item: room.codeOf(row.item)!, warehouse: room.codeOf(row.warehouse)! }), row.purchase_order as string]));
      // The app puts the items on a draft by code, the second calculation as they were ticked, and the design leaves it open. The story goes on with the lines of
      // the second calculation, so they get its numbers here.
      const ticked = levels.map(placeOf);
      const at = (row: Record<string, any>) => ticked.indexOf(placeOf({ item: room.codeOf(row.item)!, warehouse: room.codeOf(row.warehouse)! }));
      const engine = room.stack.kernel.getService<any>('objectql');
      for (const id of made)
        for (const [i, row] of rows.filter(({ purchase_order }) => purchase_order === id).sort((a, b) => at(a) - at(b)).entries())
          if (row.line_number !== i + 1) await engine.update('erp_purchase_order_line', { id: row.id, line_number: i + 1 }, { context: { isSystem: true } });
      // The first ticked level names the first draft.
      [...new Set(levels.flatMap((level) => lines.get(placeOf(level)) ?? []))].forEach((id, i) => orders.set(`${as}-${i + 1}`, { id, side: 'purchase' }));
    }
    return refusedWith(answer, NOT_THEIRS);
  },
  async 'change dates'({ order, lines, due, by }, stage) {
    const side = orders.get(order)!.side;
    const answer = await pressLines(stage, order, lines, () => `erp_change_${side}_dates`, by, { [ORDERS[side].due]: due });
    return refusedWith(answer, [...Object.keys(dates.ChangeSalesOrderDates.refusals!), ...NOT_THEIRS]);
  },
  reserve: async ({ order, by }, stage) => refusedWith(await press(stage, 'erp_sales_order', 'erp_reserve_stock', order, by), [...ORDER_BUTTON_REFUSALS, 'STOCK_BUSY', ...NOT_THEIRS]),
  async release({ order, lines, by }, stage) {
    const answer = lines ? await pressLines(stage, order, lines, () => 'erp_release_lines', by) : await press(stage, 'erp_sales_order', 'erp_release_stock', order, by);
    return refusedWith(answer, [...ORDER_BUTTON_REFUSALS, ...NOT_THEIRS]);
  },
  deliver: proposal('sales', DeliverLines, 'NOTHING_TO_DELIVER'),
  receive: proposal('purchase', ReceiveLines, 'NOTHING_TO_RECEIVE'),
  async 'share out'(_step, { room }) {
    await shareOut(room.stack.kernel);
    return { ok: true };
  },
  'may exceed': ({ item, mayExceed }, { room }) => room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf(item)}`, { may_exceed_percent: Number(mayExceed) }),
  'may be delivered above': ({ item, mayBeDeliveredAbove }, { room }) =>
    room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf(item)}`, { may_be_delivered_above_percent: Number(mayBeDeliveredAbove) }),
  'switch partner': ({ kind, partner }, { room }) => room.call('masterData', 'PATCH', `/data/erp_${kind}/${room.idOf(partner.code)}`, { active: partner.active }),
  'correct batch': ({ number, expires }, { room }) => room.call('manager', 'PATCH', `/data/erp_batch/${room.idOf(number)}`, { expires_on: expires }),
  'make a service': ({ item }, { room }) => room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf(item)}`, { kind: 'service' }),

  async 'save document'({ document, by }, stage) {
    const { room, unitOf } = stage;
    const side = document.kind === 'delivery' ? 'sales' : 'purchase';
    const { object, field, party, date } = DOCUMENTS[side];
    const lines = await Promise.all(document.lines.map(async ({ line, order, orderLine: number, quantity, unit, batch, scrapped, reason, anyway }) => {
      const order_line = await orderLine(stage, { order, line: number });
      const [of] = batch ? await room.rows(`erp_${side}_order_line`, { id: order_line }) : [];
      return {
      line,
      values: { order_line, quantity: Number(quantity), ...(unit ? { unit: unitOf(unit) } : {}), batch: batch ? room.batchOf(batch, of && room.codeOf(of.item)) : null,
        ...(scrapped === undefined ? {} : { scrapped_quantity: Number(scrapped), scrap_reason: 'work' }), ...(anyway === undefined ? {} : { report_anyway: anyway }) },
    }; }));
    const head = { [party]: room.idOf(document.partner), [date]: document.date, warehouse: document.warehouse ? room.idOf(document.warehouse) : null };
    const old = documents.get(document.id);
    if (old) return saveLines(stage, by, `${object}_line`, field, old.id, head, lines);
    const made = await room.call(by as 'sales', 'POST', `/data/${object}`, head);
    if (!made.ok) return made;
    const id = (made.data.record ?? made.data).id as string;
    const saved = await saveLines(stage, by, `${object}_line`, field, id, null, lines);
    if (saved.ok) know(stage, document.id, side, id);
    else expect(await room.call(by as 'sales', 'DELETE', `/data/${object}/${id}`)).toMatchObject({ ok: true });
    return saved;
  },
  async 'delete document'({ document, by }, stage) {
    const { id, side } = documents.get(document)!;
    const answer = await stage.room.call(by as 'manager', 'DELETE', `/data/${DOCUMENTS[side].object}/${id}`);
    if (answer.ok) {
      documents.delete(document);
      stage.documents.delete(document);
    }
    return answer;
  },
};

/** The currency of the company, which these tests set up nowhere: a partner without one gets it here. */
const HOME = 'USD';

/** The partners, prices and offers of the story's world, and its items as they were before the last story. */
const prepare: Trade['prepare'] = async (room, places, unitOf) => {
  orders.clear();
  documents.clear();
  workOrders.clear();
  requests.clear();
  unnamedOrders = [];
  unnamed = undefined;
  const { customers, suppliers, prices, offers } = places.market!;
  for (const [object, partners] of [['erp_customer', customers], ['erp_supplier', suppliers]] as const)
    for (const { code, currency = HOME, active = true } of partners) room.know(code, (await room.create('masterData', object, { code, name: code, currency, active })).id);
  for (const { item, unit, currency, customer, from, price } of prices)
    await room.create('masterData', 'erp_sales_price', { item: room.idOf(item), unit: unitOf(unit), currency, customer: customer && room.idOf(customer), valid_from: from, price: Number(price) });
  for (const { item, supplier, unit, currency, price } of offers)
    await room.create('purchasing', 'erp_supplier_item', { item: room.idOf(item), supplier: room.idOf(supplier), unit: unitOf(unit), currency, price: price === undefined ? null : Number(price) });
  for (const { code, mayExceed = '0', mayBeDeliveredAbove = '0', supplier } of places.items) {
    const values = { may_exceed_percent: Number(mayExceed), may_be_delivered_above_percent: Number(mayBeDeliveredAbove), preferred_supplier: supplier === undefined ? null : room.idOf(supplier) };
    expect(await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf(code)}`, values)).toMatchObject({ ok: true });
  }
  await room.stack.kernel.getService<any>('objectql').delete('erp_reorder_level', { where: { id: { $ne: null } }, multi: true, context: { isSystem: true } });
  for (const { item, warehouse, minimum, target } of places.levels)
    await room.create('manager', 'erp_reorder_level', { item: room.idOf(item), warehouse: room.idOf(warehouse), minimum: Number(minimum), target: Number(target) });
};

/** Every order and every document is the same here and in the second calculation, prices and amounts included, and so is *Reserved Beyond Stock*. */
const same: Trade['same'] = async (stage, model) => {
  await nameThem(stage, model);
  await nameDrafts(stage, model);
  const { room, unitOf } = stage;
  const [inApp, inModel]: [Record<string, unknown>, Record<string, unknown>] = [{}, {}];
  const number = (value: unknown) => (value == null ? null : Number(value));
  const numbers = { ordered: 'ordered_quantity', delivered: 'delivered_quantity', returned: 'returned_quantity', toBeReplaced: 'to_replace_quantity', open: 'open_quantity', reserved: 'reserved_quantity' } as const;
  const nameOf = (id: string) => [...orders].find(([, told]) => told.id === id)![0];
  const rowsOf = async (object: string, field: string) => {
    const own = new Map<string, Record<string, any>[]>();
    for (const row of (await room.rows(object)).sort((a, b) => a.line_number - b.line_number)) own.set(row[field], [...(own.get(row[field]) ?? []), row]);
    return own;
  };
  const lines = { sales: await rowsOf('erp_sales_order_line', 'sales_order'), purchase: await rowsOf('erp_purchase_order_line', 'purchase_order') };
  /** Which line of its original a line brings back. */
  const sent = new Map<string, number>();
  const lineName = new Map([...lines.sales, ...lines.purchase].flatMap(([order, own]) => own.map(({ id, line_number }) => [id, `${nameOf(order)} ${line_number}`])));
  if (workOrders.size) {
    const ofWork = new Map([...workOrders].map(([name, id]) => [id, name]));
    for (const { id, work_order, line_number } of await room.rows('erp_work_order_material')) lineName.set(id, `${ofWork.get(work_order)} ${line_number}`);
  }
  const asked = await rowsOf('erp_purchase_request_line', 'purchase_request');
  const requestName = new Map([...requests].flatMap(([name, id]) => (asked.get(id) ?? []).map((line) => [line.id, `${name} ${line.line_number}`])));
  for (const side of ['sales', 'purchase'] as const) {
    const { object, party, due } = ORDERS[side];
    for (const row of await room.rows(object)) {
      inApp[nameOf(row.id)] = {
        partner: room.codeOf(row[party]), date: day(row.order_date), currency: row.currency, status: row.status, revision: row.revision, total: Number(row.total ?? 0),
        lines: (lines[side].get(row.id) ?? []).map((line) => ({
          line: line.line_number, item: room.codeOf(line.item), quantity: Number(line.quantity), unit: line.unit, warehouse: room.codeOf(line.warehouse), due: day(line[due]),
          for: lineName.get(line.sales_order_line ?? line.work_order_material) ?? null, request: line.purchase_request_line == null ? null : requestName.get(line.purchase_request_line), price: number(line.price), discount: Number(line.discount ?? 0), amount: number(line.amount),
          ...Object.fromEntries(Object.entries(numbers).map(([name, field]) => [name, Number(line[field] ?? 0)])),
        })),
      };
    }
    const { object: moved, party: partner, date } = DOCUMENTS[side];
    const own = await rowsOf(`${moved}_line`, DOCUMENTS[side].field);
    // The second calculation counts scrap that is paid for with what a receipt of outside work brings (rule 291).
    const paid = new Set([...lines[side].values()].flat().filter((line) => line.scrapped_is_paid).map(({ id }) => id));
    for (const line of [...own.values()].flat()) sent.set(line.id, line.line_number);
    for (const row of await room.rows(moved)) {
      inApp[[...documents].find(([, told]) => told.id === row.id)?.[0] ?? row.id] = {
        kind: row.kind, partner: room.codeOf(row[partner]), warehouse: room.codeOf(row.warehouse), date: day(row[date]), status: row.status,
        lines: (own.get(row.id) ?? []).map((line) => ({
          line: line.line_number, for: lineName.get(line.order_line), item: room.codeOf(line.item), batch: room.codeOf(line.batch), quantity: Number(line.quantity), unit: line.unit,
          base: row.status === 'draft' ? null : number(line.base_quantity === null ? null : Number(line.base_quantity) + (paid.has(line.order_line) ? Number(line.scrapped_quantity ?? 0) : 0)), returns: line.returned_line == null ? null : sent.get(line.returned_line), replacement: Boolean(line.replacement_wanted),
        })),
      };
    }
  }
  for (const row of await room.rows('erp_purchase_request')) {
    inApp[[...requests].find(([, id]) => id === row.id)?.[0] ?? row.request_number] = {
      writer: writers.get(row.owner_id), status: row.status, reason: row.rejection_reason ?? null,
      lines: (asked.get(row.id) ?? []).map((line) => ({
        line: line.line_number, item: room.codeOf(line.item), description: line.description ?? null, quantity: Number(line.quantity), unit: line.unit ?? null,
        warehouse: room.codeOf(line.warehouse), neededBy: day(line.needed_by), for: lineName.get(line.sales_order_line ?? line.work_order_material) ?? null,
        base: number(line.base_quantity), ordered: Number(line.ordered_quantity ?? 0), open: Number(line.open_quantity ?? 0),
      })),
    };
  }
  for (const id of model.requests()) {
    const { writer, status, reason, lines } = model.request(id);
    inModel[id] = {
      writer, status, reason,
      lines: lines.map(({ line, item, description, quantity, unit, warehouse, neededBy, for: link, baseQuantity, ordered, open }) => ({
        line, item, description, quantity: Number(quantity), unit: unit && unitOf(unit), warehouse, neededBy, for: link && `${link.order} ${link.line}`,
        base: number(baseQuantity), ordered: Number(ordered), open: Number(open),
      })),
    };
  }
  for (const id of model.orders()) {
    const { partner, date, currency, status, revision, total, lines } = model.order(id);
    inModel[id] = {
      partner, date, currency, status, revision, total: Number(total),
      lines: lines.map((line) => ({
        line: line.line, item: line.item, quantity: Number(line.quantity), unit: unitOf(line.unit), warehouse: line.warehouse, due: line.due,
        for: line.for && `${line.for.order} ${line.for.line}`, request: line.request ? `${line.request.request} ${line.request.line}` : null, price: number(line.price), discount: Number(line.discount), amount: number(line.amount),
        ...Object.fromEntries(Object.keys(numbers).map((name) => [name, Number(line[name as keyof typeof numbers])])),
      })),
    };
  }
  for (const id of model.documents()) {
    const { kind, partner, warehouse = null, date, status, lines } = model.document(id);
    inModel[id] = {
      kind, partner, warehouse, date, status,
      lines: lines.map((line) => ({
        line: line.line, for: `${line.order} ${line.orderLine}`, item: line.item, batch: line.batch ?? null, quantity: Number(line.quantity), unit: unitOf(line.unit), base: number(line.baseQuantity),
        returns: line.returns ?? null, replacement: Boolean(line.replacement),
      })),
    };
  }
  expect(inApp).toEqual(inModel);

  const list = await room.call('sales', 'POST', '/actions/erp_sales_order_line/erp_reserved_beyond_stock', { params: {} });
  expect(list, list.message).toMatchObject({ ok: true });
  const orderOf = new Map((await room.rows('erp_sales_order')).map(({ id, order_number }) => [order_number, nameOf(id)]));
  for (const [name, id] of workOrders) orderOf.set((await room.rows('erp_work_order', { id }))[0].order_number, name);
  const quantities = <Row extends { usable: string; reserved: string }>(row: Row) => ({ ...row, usable: Number(row.usable), reserved: Number(row.reserved) });
  expect(list.data.beyond.map(({ orders, ...row }: any) => quantities({ ...row, orders: orders.map((number: string) => orderOf.get(number)) })))
    .toEqual(model.reservedBeyond().map(quantities));
};

/** For `tellStories`: a story with orders and with what `switches` leaves on of the rest. */
export const trade = (switches: Partial<Record<TradeKind, boolean>> = {}): Trade => ({ switches, prepare, same });
