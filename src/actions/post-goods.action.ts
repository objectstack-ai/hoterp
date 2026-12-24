import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { DELIVERY, PURCHASE_ORDER, PURCHASE_RECEIPT, SALES_ORDER } from '../posting/drafts.js';
import { LINE_CHECKS, LINE_REFUSALS } from '../posting/lines.js';
import { MOVING } from '../posting/moving.js';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { refusals, type RefusalCode } from '../posting/refusals.js';

/**
 * What a receipt and a delivery differ in, for the bodies of Post and Reverse. The two orders behind them have the same fields, and so have the
 * two documents, but for the names of these.
 */
export const GOODS = {
  receipt: { ...PURCHASE_RECEIPT, date: 'receipt_date', party: 'supplier', order: PURCHASE_ORDER.object, order_field: PURCHASE_ORDER.field, reason: 'purchase', sign: 1 },
  delivery: { ...DELIVERY, date: 'delivery_date', party: 'customer', order: SALES_ORDER.object, order_field: SALES_ORDER.field, reason: 'sale', sign: -1 },
} as const;
export type GoodsKind = keyof typeof GOODS;

/**
 * For the bodies of Post and Reverse: the document, and the lines of sales orders that purchase order lines name. Those orders are taken in any
 * state, after the purchase orders: *Order of writes*, step 2.
 */
export const GOODS_DOCUMENT = (kind: GoodsKind) => `
const DOC = ${JSON.stringify({ ...GOODS[kind], kind })};
const Document = ctx.api.object(DOC.object);
const Line = ctx.api.object(DOC.object + '_line');
const OrderLine = DOC.order + '_line';
const id = ctx.recordId;
const dayOnly = (date) => String(date).slice(0, 10);
const takeNamed = async (named, hold) => {
  const ids = [...named.values()].map((line) => line.sales_order_line).filter(Boolean);
  const lines = await orderLines('erp_sales_order_line', ids);
  if (!lines.size || !hold) return { lines, orders: await byId('erp_sales_order', [...lines.values()].map((line) => line.sales_order)) };
  const orders = await takeOrders([{ object: 'erp_sales_order', ids: [...lines.values()].map((line) => line.sales_order) }]);
  return { lines: await orderLines('erp_sales_order_line', ids), orders };
};
/** When it was posted: the moment that is on its ledger rows. What has only services has none. */
const postedAt = async (record) => {
  const row = await ctx.api.object('erp_stock_ledger').findOne({ where: { source_object: DOC.object, source_record: record }, fields: ['id', 'posted_at'] });
  return row ? row.posted_at : new Date().toISOString();
};
`;

/** What the texts above and the posting routine may refuse with, in Post and in Reverse. */
export const GOODS_REFUSALS = [
  'DOCUMENT_NOT_FOUND',
  'NOT_ALLOWED',
  'DOCUMENT_BUSY',
  'ORDER_LINE_GONE',
  'ORDER_NOT_READY',
  'MORE_THAN_ORDERED',
  'NOT_BUILT_YET',
  ...POSTING_REFUSALS,
] satisfies RefusalCode[];

/**
 * Posts one receipt or delivery: rules 33 to 35, 42, 44 and 45 of docs/stages/02/design.md, in its *Order of writes*. Whatever it refuses, it
 * refuses by what it reads after its status has changed and its orders are taken.
 *
 * The body has the system's rights, so it checks for the caller that they may see the document, which the platform read as the caller for
 * `ctx.record`, and that they may post it. Sales, who enters deliveries, posts one of services only.
 */
const post = (kind: GoodsKind) => `${GOODS_DOCUMENT(kind)}
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
const postsGoods = callerMay('erp_post_movement');
if (!postsGoods && !(DOC.kind === 'delivery' && callerMay('erp_enter_deliveries'))) throw { code: 'NOT_ALLOWED' };

/** Rule 34. */
const refuseOrder = async (line, order_line, order, document) => {
  const params = { line: String(line.line_number), order: order.order_number, document: document[DOC.number] };
  if (order[DOC.party] !== document[DOC.party]) {
    const parties = await byId('erp_' + DOC.party, [order[DOC.party], document[DOC.party]], ['name']);
    const [other_party, party] = [order[DOC.party], document[DOC.party]].map((one) => parties.get(one).name);
    throw { code: 'ORDER_OF_ANOTHER_PARTY', params: { ...params, party, other_party } };
  }
  if (!order.ready) {
    const reason = order.status !== 'draft' ? order.status : order.first_confirmed_at ? undefined : 'never';
    throw { code: 'ORDER_NOT_READY', ...(reason ? { reason } : {}), params };
  }
  if (order_line.item !== line.item) {
    const items = await byId('erp_item', [line.item, order_line.item], ['code']);
    throw { code: 'NOT_THE_ORDERED_ITEM', params: { ...params, item: items.get(line.item).code, other_item: items.get(order_line.item).code } };
  }
};

/** Reads the document and its orders and checks all that needs no balance. With \`hold\` the orders stay as they are read. */
const read = async (hold) => {
  const document = await Document.findOne({ where: { id } });
  if (!document) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (document.kind !== DOC.kind) throw { code: 'NOT_BUILT_YET' };
  const [date, today, warehouse] = [dayOnly(document[DOC.date]), dayOnly(document.today), document.warehouse || null];
  refuseFuture(date, today);
  const lines = await linesToPost(Line, { [DOC.field]: id }, document[DOC.number]);
  for (const { order_line, line_number } of lines) if (!order_line) throw { code: 'ORDER_LINE_MISSING', params: { line: String(line_number) } };

  const wanted = lines.map((line) => line.order_line);
  let named = await orderLines(OrderLine, wanted);
  const ids = [...named.values()].map((line) => line[DOC.order_field]);
  let orders;
  if (hold) {
    orders = await takeOrders([{ object: DOC.order, ids, states: ['confirmed'] }]);
    named = await orderLines(OrderLine, wanted);
  } else {
    orders = await byId(DOC.order, ids);
    for (const order of orders.values()) order.ready = order.status === 'confirmed';
  }
  for (const line of lines) {
    const order_line = named.get(line.order_line);
    if (!order_line) throw { code: 'ORDER_LINE_GONE', params: { line: String(line.line_number) } };
    await refuseOrder(line, order_line, orders.get(order_line[DOC.order_field]), document);
  }

  const checked = await checkLines(lines, { date, today, reason: DOC.reason, issue: DOC.sign < 0 });
  for (const { line, item } of checked) if (line.base_unit && line.base_unit !== item.base_unit) refuseLine(line, item, 'BASE_UNIT_CHANGED');
  const goods = checked.filter(({ item }) => item.kind !== 'service');
  if (goods.length) {
    if (!postsGoods) refuseLine(goods[0].line, goods[0].item, 'GOODS_ON_DELIVERY', { document: document[DOC.number] });
    if (!warehouse) throw { code: 'WAREHOUSE_MISSING', params: { document: document[DOC.number] } };
    refuseInactive(await byId('erp_warehouse', [warehouse]));
  }
  const moved = moveOrderLines(checked.map(({ line, item, base_quantity }) => {
    const order_line = named.get(line.order_line);
    return { line_number: line.line_number, order_line, order: orders.get(order_line[DOC.order_field]), item, delivered: whole(base_quantity), returned: 0, to_replace: 0 };
  }), warehouse);
  const rows = goods.map(({ line, item, base_quantity }) => ({
    item: line.item, warehouse, batch: line.batch, quantity: DOC.sign * base_quantity, unit: item.base_unit, date, reason: DOC.reason,
    source: { object: DOC.object, record: id, line: line.id, line_number: line.line_number, document_number: document[DOC.number] },
  }));
  const received = DOC.kind === 'receipt' ? goods.map(({ line, batch, base_quantity }) => ({ order_line: named.get(line.order_line), batch, quantity: whole(base_quantity) })) : [];
  return { date, today, warehouse, checked, orders, named, moved, rows, received, locks: locksOf(received, warehouse) };
};

// Goods that come in may need a balance row, and what goes out of a batch the lock row of its item. A document that is refused gets none, or its item
// could not be deleted any more.
const needsBalances = async () =>
  DOC.kind === 'receipt' || Boolean(await Line.findOne({ where: { [DOC.field]: id, batch: { $ne: null } }, fields: ['id'] }));
if (ctx.record.status === 'draft' && (await needsBalances())) {
  const draft = await read(false).catch((refusal) => { if (refusal && refusal.code) return null; throw refusal; });
  if (draft) await createMissingBalances(draft.rows, draft.locks);
}
return ctx.api.transaction(async () => {
  if (!(await takeDocument(DOC.object, id, 'draft', 'posted'))) {
    const document = await Document.findOne({ where: { id } });
    throw document ? { code: 'ALREADY_POSTED', params: { document: document[DOC.number] } } : { code: 'DOCUMENT_NOT_FOUND' };
  }
  const { date, today, warehouse, checked, orders, named, moved, rows, received, locks } = await read(true);
  const sales = await takeNamed(named, true);
  const reservations = toReserve(boughtFor(received, sales.lines, warehouse, today), sales.orders);
  const overtaken = await postRows({ today, date, rows, locks, releases: releasesOf(moved), check: async () => {
    await writeOrderLines(OrderLine, moved);
    await writeReservations(reservations);
  } });
  await writeProgress(DOC.order, orders.values());
  // On a draft only Fill in Batches has written them.
  for (const { line, base_units_per_unit, base_quantity } of checked)
    if (whole(line.base_units_per_unit) !== whole(base_units_per_unit) || whole(line.base_quantity) !== whole(base_quantity))
      await Line.update({ id: line.id, base_units_per_unit, base_quantity });
  await Document.update({ id, posted_at: await postedAt(id) });
  return countAgainAnswer(overtaken);
}, { require: true });
`;

const POST_REFUSALS = refusals(
  ...GOODS_REFUSALS,
  'ALREADY_POSTED',
  'WAREHOUSE_MISSING',
  'ORDER_LINE_MISSING',
  'ORDER_OF_ANOTHER_PARTY',
  'NOT_THE_ORDERED_ITEM',
  'BASE_UNIT_CHANGED',
  'GOODS_ON_DELIVERY',
  ...LINE_REFUSALS,
);
const bodyOf = (kind: GoodsKind) => postingBody(LINE_CHECKS + MOVING + post(kind));

/** Card 9 adds returns: rules 38 and 39. Sales posts a delivery that has only services. */
export const PostDelivery = defineAction({
  name: 'erp_post_delivery',
  label: 'Post',
  objectName: 'erp_delivery',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Post {{ record.delivery_number }}? It can no longer be changed then, only reversed.',
  successMessage: '{{ record.delivery_number }} is posted.',
  outcomeMessages: {
    count_again:
      '{{ record.delivery_number }} is posted. What it moved may already have been part of a count, so count these again: {{ result.count_again }}.',
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Posts a draft delivery or a return: changes what is on hand, writes the stock ledger, and changes what is open on the order. It cannot be edited afterwards, only reversed. When it answers `count_again`, the goods it names have to be counted again.',
  },
  refusals: POST_REFUSALS,
  body: bodyOf('delivery'),
});

export const PostReceipt = defineAction({
  name: 'erp_post_receipt',
  label: 'Post',
  objectName: 'erp_purchase_receipt',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_post_movement'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Post {{ record.receipt_number }}? It can no longer be changed then, only reversed.',
  successMessage: '{{ record.receipt_number }} is posted.',
  outcomeMessages: {
    count_again:
      '{{ record.receipt_number }} is posted. What it moved may already have been part of a count, so count these again: {{ result.count_again }}.',
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Posts a draft receipt or a return: changes what is on hand, writes the stock ledger, and changes what is open on the order. It cannot be edited afterwards, only reversed. When it answers `count_again`, the goods it names have to be counted again.',
  },
  refusals: POST_REFUSALS,
  body: bodyOf('receipt'),
});
