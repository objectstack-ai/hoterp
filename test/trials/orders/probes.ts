import { defineAction } from '@objectstack/spec/ui';
import { PostMovement } from '../../../src/actions/post-movement.action';
import { ORDERS } from '../../../src/posting/orders';
import { POSTING_REFUSALS, postingBody } from '../../../src/posting/posting';
import { refusals } from '../../../src/posting/refusals';

/**
 * The writes of rules that are not written yet, to measure what they cost and to race them. They check only what a trial is about:
 * ⛔ no rule is built from them, and no example is tested with them. Once cards 5, 6, 8 and 10 have landed, the trials press the real buttons
 * and this file goes.
 */

/** Rule 42 at its shortest. It takes the place of the text that lets everything pass. */
const NO_CHECK = 'const refuseReserved = async ({ today, rows, written, releases }) => {};';
const CHECK = `
const refuseReserved = async ({ today, rows, written, releases }) => {
  if (rows.some(({ reason }) => reason === 'scrap')) return;
  const places = [...new Map(written.filter(({ change }) => change < 0).map((row) => [placeOf(row), row])).values()];
  if (!places.length) return;
  const reserved = await reservedIn(places);
  if (!reserved.size) return;
  for (const release of releases) reserved.set(placeOf(release), (reserved.get(placeOf(release)) || 0) - release.quantity);
  const usable = await usableIn(places.filter((place) => reserved.get(placeOf(place)) > 0), today);
  for (const place of places)
    if (reserved.get(placeOf(place)) > (usable.get(placeOf(place)) || 0)) {
      const [{ item, warehouse }] = await namesOf([place]);
      throw { code: 'RESERVED_FOR_OTHERS', params: { asked: '0', item, warehouse, usable: '0', reserved: '0', orders: '-' } };
    }
};`;
const checked = <T extends { source: string }>(body: T): T => {
  if (body.source.split(NO_CHECK).length !== 2) throw new Error('rule 42 is written now: this probe is no longer needed');
  return { ...body, source: body.source.replace(NO_CHECK, CHECK) };
};

/** What both the probe and card 5 need of reserving. */
const SHARE = `
const placesOf = (lines) => lines.filter(({ warehouse }) => warehouse).map(({ item, warehouse, base_unit: unit }) => ({ item, warehouse, unit }));
const shareFree = async (lines, today) => {
  const places = placesOf(lines);
  const [usable, reserved] = [await usableIn(places, today), await reservedIn(places)];
  const free = new Map(places.map((place) => [placeOf(place), (usable.get(placeOf(place)) || 0) - (reserved.get(placeOf(place)) || 0)]));
  const more = [];
  for (const line of lines) {
    const take = Math.min(free.get(placeOf(line)) || 0, whole(line.open_quantity) - whole(line.reserved_quantity));
    if (take <= 0) continue;
    free.set(placeOf(line), free.get(placeOf(line)) - take);
    more.push({ line, reserved: whole(line.reserved_quantity) + take });
  }
  return more;
};
`;

const CONFIRM = `
const id = ctx.recordId;
const read = async () => (await ctx.api.object('erp_sales_order_line').find({ where: { sales_order: id }, limit: 500, orderBy: [{ field: 'line_number', order: 'asc' }] }));
await createMissingBalances([], placesOf(await read()));
return ctx.api.transaction(async () => {
  if (!(await takeDocument('erp_sales_order', id, 'draft', 'confirmed'))) throw { code: 'ORDER_ALREADY_CONFIRMED', params: { document: ctx.record.order_number } };
  const order = await ctx.api.object('erp_sales_order').findOne({ where: { id } });
  const today = String(order.today).slice(0, 10);
  const lines = await read();
  const items = await byId('erp_item', lines.map(({ item }) => item));
  for (const line of lines) {
    const { base_quantity, refusal } = baseQuantity(line, items.get(line.item));
    if (refusal) throw refusal;
    line.open_quantity = line.ordered_quantity = base_quantity;
  }
  await lockStock(placesOf(lines), today);
  const more = new Map((await shareFree(lines, today)).map(({ line, reserved }) => [line.id, reserved]));
  for (const { id, ordered_quantity, open_quantity } of lines)
    await ctx.api.object('erp_sales_order_line').update({
      id, ordered_quantity, open_quantity, base_quantity: ordered_quantity, base_units_per_unit: 1, confirmed: true, reserved_quantity: fromWhole(more.get(id) || 0),
    });
  await ctx.api.object('erp_sales_order').update({ id, revision: order.revision + 1, first_confirmed_at: order.first_confirmed_at || new Date().toISOString() });
  return { reserved: lines.length ? fromWhole([...more.values()].reduce((sum, quantity) => sum + quantity, 0)) : 0 };
}, { require: true });
`;

/** Posts a delivery of orders, or a receipt whose order lines name the sales order lines they are for: rules 35, 42, 44 and 45. */
const postGoods = (sale: boolean) => `
const id = ctx.recordId;
const [HEAD, LINE, FIELD, ORDER] = ${sale ? `['erp_delivery', 'erp_delivery_line', 'delivery', 'erp_sales_order']` : `['erp_purchase_receipt', 'erp_purchase_receipt_line', 'purchase_receipt', 'erp_purchase_order']`};
const PARENT = ORDER.slice(4);
const read = async () => {
  const document = await ctx.api.object(HEAD).findOne({ where: { id } });
  const lines = await ctx.api.object(LINE).find({ where: { [FIELD]: id }, limit: 500, orderBy: [{ field: 'line_number', order: 'asc' }] });
  const orderLinesById = await orderLines(ORDER + '_line', lines.map(({ order_line }) => order_line));
  const servedById = ${sale ? 'new Map()' : `await orderLines('erp_sales_order_line', [...orderLinesById.values()].map((line) => line.sales_order_line))`};
  const date = String(document.${sale ? 'delivery' : 'receipt'}_date).slice(0, 10);
  const rows = lines.map((line) => ({
    item: line.item, warehouse: document.warehouse, batch: line.batch, quantity: ${sale ? '-' : ''}line.quantity, unit: line.base_unit, date, reason: '${sale ? 'sale' : 'purchase'}',
    source: { object: HEAD, record: id, line: line.id, line_number: line.line_number, document_number: document.${sale ? 'delivery' : 'receipt'}_number },
  }));
  return { document, lines, orderLinesById, servedById, rows, date, today: String(document.today).slice(0, 10), locks: placesOf([...servedById.values()]) };
};
const before = await read();
await createMissingBalances(before.rows, before.locks);
return ctx.api.transaction(async () => {
  if (!(await takeDocument(HEAD, id, 'draft', 'posted'))) throw { code: 'ALREADY_POSTED', params: { document: before.document.${sale ? 'delivery' : 'receipt'}_number } };
  const orders = await takeOrders([
    { object: ORDER, ids: [...before.orderLinesById.values()].map((line) => line[PARENT]), states: ['confirmed'] },
    { object: 'erp_sales_order', ids: [...before.servedById.values()].map((line) => line.sales_order) },
  ]);
  const { lines, orderLinesById, servedById, rows, date, today, locks } = await read();
  const releases = [];
  const changes = new Map();
  for (const line of lines) {
    const orderLine = orderLinesById.get(line.order_line);
    if (!orders.get(orderLine[PARENT])?.ready) throw { code: 'ORDER_NOT_READY', params: { line: String(line.line_number), order: '-', document: '-' } };
    const change = changes.get(orderLine.id) || { orderLine, delivered: whole(orderLine.delivered_quantity), reserved: whole(orderLine.reserved_quantity || 0) };
    changes.set(orderLine.id, change);
    change.delivered += whole(line.quantity);
    change.open = whole(orderLine.ordered_quantity) + whole(orderLine.to_replace_quantity) - change.delivered;
    if (change.open < 0) throw { code: 'MORE_THAN_ORDERED', params: { line: String(line.line_number), item: '-', order: '-', quantity: '-', ordered: '-', delivered: '-', rest: '-' } };
    const release = ${sale ? 'Math.min(change.reserved, whole(line.quantity))' : 0};
    change.reserved -= release;
    if (release) releases.push({ item: line.item, warehouse: orderLine.warehouse, order_line: orderLine.id, quantity: release });
  }
  await postRows({ today, date, rows, releases, locks, check: async () => {
    for (const { orderLine, delivered, open, reserved } of changes.values())
      await ctx.api.object(ORDER + '_line').update({ id: orderLine.id, delivered_quantity: fromWhole(delivered), open_quantity: fromWhole(open)${sale ? ', reserved_quantity: fromWhole(Math.min(reserved, open))' : ''} });
    for (const [id, served] of servedById) {
      const received = lines.filter((line) => orderLinesById.get(line.order_line).sales_order_line === id).reduce((sum, { quantity }) => sum + whole(quantity), 0);
      const reserved = Math.min(whole(served.open_quantity), whole(served.reserved_quantity) + received);
      if (orders.get(served.sales_order).status === 'confirmed') await ctx.api.object('erp_sales_order_line').update({ id, reserved_quantity: fromWhole(reserved) });
    }
  } });
  return { lines: lines.length };
}, { require: true });
`;

/** Rule 47 on reorder levels: the levels are taken first, then read what drafts already ask for. */
const ORDER = `
const levels = [];
return ctx.api.transaction(async () => {
  for (const id of [...input._selectedIds].sort()) {
    const level = await ctx.api.object('erp_reorder_level').findOne({ where: { id } });
    if ((await ctx.api.object('erp_reorder_level').update({ target: level.target }, { multi: true, where: { id, target: level.target } })) !== 1) throw { code: 'DOCUMENT_NOT_FOUND' };
    levels.push(level);
  }
  const Order = ctx.api.object('erp_purchase_order');
  let made = 0;
  for (const { item, warehouse, target, unit } of levels) {
    const asked = await ctx.api.object('erp_purchase_order_line').find({ where: { item, warehouse, purchase_order: { status: 'draft', first_confirmed_at: null } }, limit: 500 });
    const quantity = whole(target) - asked.reduce((sum, line) => sum + whole(line.quantity), 0);
    if (quantity <= 0) continue;
    const { preferred_supplier: supplier } = await ctx.api.object('erp_item').findOne({ where: { id: item } });
    const { id } = await Order.insert({ supplier, currency: 'USD', last_line_number: 1 });
    await ctx.api.object('erp_purchase_order_line').insert({ purchase_order: id, line_number: 1, item, warehouse, quantity: fromWhole(quantity), unit, base_unit: unit });
    made++;
  }
  return { made };
}, { require: true });
`;

/** Rule 43 as an action, because a job has no transaction yet (objectstack-ai/objectstack#44521). */
const SHARE_OUT = `
const started = Date.now();
const Line = ctx.api.object('erp_sales_order_line');
const today = String((await ctx.api.object('erp_sales_order').findOne({ where: { status: 'confirmed' } })).today).slice(0, 10);
const waiting = [];
for (let last = ''; ;) {
  const some = await Line.find({
    where: { id: { $gt: last }, open_quantity: { $gt: 0 }, sales_order: { status: 'confirmed', reserve_stock: 'when_confirmed' } },
    fields: ['id', 'sales_order', 'line_number', 'item', 'warehouse', 'base_unit', 'open_quantity', 'reserved_quantity', 'promised_on'],
    orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
  });
  waiting.push(...some.filter((line) => line.warehouse && whole(line.open_quantity) > whole(line.reserved_quantity)));
  if (some.length < 1000) break;
  last = some[some.length - 1].id;
}
const orders = await byId('erp_sales_order', waiting.map((line) => line.sales_order), ['order_number', 'first_confirmed_at']);
const rank = (line) => [line.promised_on ? String(line.promised_on).slice(0, 10) : '9999', String(orders.get(line.sales_order).first_confirmed_at), orders.get(line.sales_order).order_number, String(line.line_number).padStart(6, '0')].join('|');
const queue = waiting.map((line) => ({ line, rank: rank(line) })).sort((a, b) => (a.rank < b.rank ? -1 : 1));
const places = placesOf(waiting);
const [usable, reserved] = [await usableIn(places, today), await reservedIn(places)];
const read = Date.now() - started;
let served = 0;
let passed = 0;
for (const { line: { id, sales_order, ...place } } of queue) {
  if ((usable.get(placeOf(place)) || 0) <= (reserved.get(placeOf(place)) || 0)) { passed++; continue; }
  if (Date.now() - started > 20_000) break;
  const took = await ctx.api.transaction(async () => {
    if (!(await takeDocument('erp_sales_order', sales_order, 'confirmed', 'confirmed'))) return 0;
    await lockStock(placesOf([place]), today);
    const [more] = await shareFree([await Line.findOne({ where: { id } })], today);
    if (more) await Line.update({ id, reserved_quantity: fromWhole(more.reserved) });
    return more ? 1 : 0;
  }, { require: true });
  served += took;
}
return { waiting: waiting.length, served, passed, read, total: Date.now() - started };
`;

/** Reopen, as far as a delivery of the order notices it. */
const REOPEN = `
return ctx.api.transaction(async () => ({ reopened: await takeDocument('erp_sales_order', ctx.recordId, 'confirmed', 'draft') }), { require: true });
`;

/** Rule 27 at its shortest: after the guard, the line hook reads the other lines and writes the total. */
export const TOTAL = `
      if (ctx.event !== 'beforeDelete') {
        const others = await ctx.api.object('erp_sales_order_line').find({ where: { sales_order: line.sales_order }, fields: ['id', 'quantity', 'price'], limit: 500 });
        const all = [...others.filter(({ id }) => id !== ctx.previous?.id), line];
        const total = all.reduce((sum, { quantity, price }) => sum + Math.round(quantity * (price || 0) * 100), 0) / 100;
        await ctx.api.object('erp_sales_order').update({ total }, { multi: true, where: { id: line.sales_order } });
      }
`;

/**
 * Rule 28 at its shortest: a line without a price gets one when a person saves it, and keeps none when an action writes it. An action that makes
 * lines numbers them itself, and this hook does not run for them: it looks the prices up by itself.
 */
export const PRICE = `
      if (ctx.event !== 'beforeDelete' && byPerson && line.price == null) {
        const [found] = await ctx.api.object('erp_sales_price').find({ where: { item: line.item, customer: null }, limit: 1 });
        if (found) ctx.input.price = line.price = found.price;
      }
`;
/** An action that writes a line that is there, and none of the quantities at which its hook is passed by. */
const TOUCH = `
for (const { id } of await ctx.api.object('erp_sales_order_line').find({ where: { sales_order: ctx.recordId }, limit: 500 }))
  await ctx.api.object('erp_sales_order_line').update({ id, description: 'written by an action' });
return {};
`;

/** Rule 31: what empties the links to a sales order line before it goes, as the system: who deletes it may not change a purchase order. */
export const UNLINK = `
      if (ctx.event === 'beforeDelete')
        await ctx.api.object('erp_purchase_order_line').update({ sales_order_line: null }, { multi: true, where: { sales_order_line: ctx.previous.id } });
`;

/** The stock of an item in every warehouse, worked out as it is opened, for the dialog of a button. */
const STOCK_OF_ITEM = `
const item = ctx.recordId;
const { base_unit, decimals } = await ctx.api.object('erp_item').findOne({ where: { id: item } });
const [{ today }] = await ctx.api.object('erp_sales_order').find({ limit: 1 });
const places = (await ctx.api.object('erp_warehouse').find({ where: { active: true }, limit: 500 })).map(({ id, code }) => ({ item, warehouse: id, code }));
const [usable, reserved] = [await usableIn(places, String(today).slice(0, 10)), await reservedIn(places)];
const onHand = await sumByPlace('erp_stock_balance', 'on_hand', 'unit', places, {});
const onOrder = await sumByPlace('erp_purchase_order_line', 'open_quantity', 'base_unit', places, { open_quantity: { $gt: 0 } });
const wanted = await sumByPlace('erp_sales_order_line', 'open_quantity', 'base_unit', places, { open_quantity: { $gt: 0 } });
const told = (sums, place) => inDecimals(sums.get(placeOf(place)) || 0, Number(decimals));
return { unit: base_unit, stock: places.map((place) => {
  const [u, r, o, w] = [usable, reserved, onOrder, wanted].map((sums) => sums.get(placeOf(place)) || 0);
  return { warehouse: place.code, on_hand: told(onHand, place), usable: told(usable, place), reserved: told(reserved, place), free: inDecimals(u - r, Number(decimals)),
    on_order: told(onOrder, place), projected: inDecimals(u + o - w, Number(decimals)) };
}) };
`;

/** *Reserved beyond stock*, worked out as it is opened: every place where more is reserved than can be used, with the orders. */
const BEYOND_STOCK = `
const started = Date.now();
const [{ today }] = await ctx.api.object('erp_sales_order').find({ limit: 1 });
const sums = await ctx.api.object('erp_sales_order_line').aggregate({
  where: { reserved_quantity: { $gt: 0 } }, groupBy: ['item', 'warehouse', 'base_unit'], aggregations: [{ function: 'sum', field: 'reserved_quantity', alias: 'sum' }],
});
const usable = await usableIn(sums, String(today).slice(0, 10));
const beyond = sums.filter((place) => whole(place.sum) > (usable.get(placeOf(place)) || 0));
const names = await namesOf(beyond);
const items = [];
for (const [i, { item, warehouse, sum }] of beyond.slice(0, 50).entries()) {
  const holds = await ctx.api.object('erp_sales_order_line').find({ where: { item, warehouse, reserved_quantity: { $gt: 0 } }, fields: ['id', 'sales_order'], limit: 100 });
  const orders = await byId('erp_sales_order', holds.map((line) => line.sales_order), ['order_number']);
  items.push({ item: names[i].item, warehouse: names[i].warehouse, reserved: inDecimals(whole(sum), names[i].decimals), usable: inDecimals(usable.get(placeOf(beyond[i])) || 0, names[i].decimals), orders: [...orders.values()].map(({ order_number }) => order_number).join(', ') });
}
return { places: sums.length, beyond: beyond.length, items, took: Date.now() - started };
`;

/** Says what was ticked. */
const TICKED = `
const lines = await orderLines('erp_sales_order_line', input._selectedIds);
return { deliveries: lines.size + ' lines of ' + new Set([...lines.values()].map((line) => line.sales_order)).size + ' orders' };
`;

const probe = (name: string, objectName: string, source: string, ...codes: Parameters<typeof refusals>) =>
  defineAction({
    name, label: name, objectName, type: 'script', locations: ['record'],
    refusals: refusals(...codes, ...POSTING_REFUSALS, 'DOCUMENT_NOT_FOUND', 'DOCUMENT_BUSY', 'RESERVED_FOR_OTHERS'),
    body: checked(postingBody(ORDERS + SHARE + source)),
  });

export const PROBES = [
  probe('probe_confirm', 'erp_sales_order', CONFIRM, 'ORDER_ALREADY_CONFIRMED', 'QUANTITY_NOT_ABOVE_ZERO', 'TOO_MANY_DECIMALS', 'UNIT_NOT_OF_ITEM', 'NOT_WHOLE', 'ROUNDS_TO_ZERO'),
  probe('probe_post_delivery', 'erp_delivery', postGoods(true), 'ALREADY_POSTED', 'ORDER_NOT_READY', 'MORE_THAN_ORDERED'),
  probe('probe_post_receipt', 'erp_purchase_receipt', postGoods(false), 'ALREADY_POSTED', 'ORDER_NOT_READY', 'MORE_THAN_ORDERED'),
  probe('probe_reopen', 'erp_sales_order', REOPEN),
  probe('probe_touch', 'erp_sales_order', TOUCH),
  probe('probe_order', 'erp_reorder_level', ORDER),
  probe('probe_share_out', 'erp_sales_order', SHARE_OUT),
  {
    ...probe('probe_item_stock', 'erp_item', STOCK_OF_ITEM), label: 'Stock by Warehouse',
    resultDialog: { title: 'Stock by Warehouse', fields: [{ path: 'stock', format: 'table' as const, columns: ['warehouse', 'on_hand', 'usable', 'reserved', 'free', 'on_order', 'projected'].map((path) => ({ path, label: path.replace('_', ' ') })) }] },
  },
  {
    ...probe('probe_beyond_stock', 'erp_sales_order_line', BEYOND_STOCK), label: 'Reserved beyond Stock', locations: ['list' as const],
    resultDialog: { title: 'Reserved beyond Stock', fields: [{ path: 'items', format: 'table' as const, columns: ['item', 'warehouse', 'reserved', 'usable', 'orders'].map((path) => ({ path, label: path })) }] },
  },
  // Stage 1's Post with the check of rule 42.
  {
    ...PostMovement, name: 'probe_post_movement',
    refusals: { ...PostMovement.refusals, ...refusals('RESERVED_FOR_OTHERS') },
    body: checked(PostMovement.body as { language: 'js'; source: string }),
  },
];

const { refusals: TICKED_REFUSALS } = PROBES.find(({ name }) => name === 'probe_share_out')!;
/** The button *Deliver* of the list, saying what was ticked. */
export const DELIVER_TICKED = { refusals: TICKED_REFUSALS, body: checked(postingBody(ORDERS + SHARE + TICKED)) };
