import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { CREDIT_AT_CONFIRM } from '../money/credit-limit.js';
import { BILLED_AT_CONFIRM } from '../money/supplier-bills.js';
import { TAX_ON_ORDERS, taxAtConfirm } from '../money/tax-on-orders.js';
import { ADDRESS_LINES } from '../posting/addresses.js';
import { PURCHASE_ORDER, SALES_ORDER } from '../posting/drafts.js';
import { ORDER_BUTTON_REFUSALS, orderButtonBody, type OrderSide } from '../posting/order-buttons.js';
import { SEARCH_TEXT } from '../posting/order-line-pickers.js';
import { PRICING } from '../posting/pricing.js';
import { ORDER_LINE_QUANTITY } from '../posting/quantities.js';
import { refusals } from '../posting/refusals.js';
import { REFUSE_REQUEST } from '../posting/requests.js';
import { SUPPLIER_CODES } from '../posting/supplier-codes.js';
import { TICKED } from './ticked.js';

/** What the two kinds of order differ in: the customer or the supplier, the line's own dates, and which words a refusal uses. */
const SIDES = {
  erp_sales_order: { party: 'customer', dates: { wanted_on: 'wanted', promised_on: 'promised' }, less: undefined },
  erp_purchase_order: { party: 'supplier', dates: { expected_on: undefined }, less: 'received' },
} as const;

/**
 * Rules 26, 29 and 31, and for a sales order rule 41. Whatever it refuses, it refuses by what it reads after the status has changed, as Post does:
 * a header or a line changed before that is seen here, and one changed later is refused by the hooks.
 *
 * Each line is written once, with all its quantities, and only when one of them changes. What the new quantities give back of the reservations is
 * worked out for all lines before any line reserves anew (rule 31).
 *
 * Rule 266 of docs/stages/05/design.md: a line that waits for its day keeps what it has and takes nothing more. The answer names such lines.
 */
const confirm = (side: OrderSide, capability: string, press: string) => {
  const { party, dates, less } = SIDES[side.object];
  const sales = side.object === 'erp_sales_order';
  return {
    refusals: refusals(
      ...ORDER_BUTTON_REFUSALS, 'ZERO_ON_NEW_LINE', 'QUANTITY_NOT_ABOVE_ZERO', 'UNIT_NOT_OF_ITEM', 'TOO_MANY_DECIMALS', 'NOT_WHOLE',
      'ROUNDS_TO_ZERO', 'BASE_UNIT_CHANGED', 'PARTY_INACTIVE', 'ORDER_WITHOUT_LINES', 'ORDER_TOO_LONG', 'ORDERED_ITEM_INACTIVE',
      'LINE_WAREHOUSE_INACTIVE', 'LINE_WAREHOUSE_MISSING', 'SERVICE_HAS_WAREHOUSE', 'FOR_ANOTHER_ITEM', 'BEFORE_ORDER_DATE', 'LESS_THAN_DELIVERED',
      ...(sales ? (['PRICE_MISSING', 'CREDIT_NOT_ENOUGH', 'EXCHANGE_RATE_MISSING'] as const) : (['ORDER_LINE_GONE', 'ANOTHER_ITEM_REQUESTED', 'REQUEST_NOT_OPEN'] as const)),
    ),
    body: orderButtonBody(side, `${ORDER_LINE_QUANTITY}${PRICING}${SEARCH_TEXT}${TAX_ON_ORDERS}${sales ? '' : SUPPLIER_CODES + ADDRESS_LINES + REFUSE_REQUEST}
const CAPABILITY = '${capability}';
const dayOnly = (date) => String(date).slice(0, 10);

/** Reads the order and checks all of rule 29. Answers its lines as Confirm leaves them, before any of them reserves. */
const read = async (id${sales ? '' : ', requested, outside'}) => {
  const order = await Order.findOne({ where: { id } });
  if (!order) throw { code: 'DOCUMENT_NOT_FOUND' };
  const document = order.order_number;
  const [today, order_date] = [dayOnly(order.today), dayOnly(order.order_date)];
  refuseFuture(order_date, today);
  if (!order.first_confirmed_at) {
    const { active, name } = (await byId('erp_${party}', [order.${party}])).get(order.${party});
    if (active === false) throw { code: 'PARTY_INACTIVE', params: { party: name, document } };
  }
  const where = { ${side.field}: id };
  const lines = await Line.find({ where, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 501 });
  if (!lines.length) throw { code: 'ORDER_WITHOUT_LINES', params: { document } };
  if (lines.length > 500) throw { code: 'ORDER_TOO_LONG', params: { document, lines: String(await Line.count({ where })) } };
  if (!lines.some((line) => whole(line.quantity) > 0)) throw { code: 'ORDER_WITHOUT_LINES', reason: 'zero', params: { document } };

  const items = await byId('erp_item', lines.map((line) => line.item));
  const warehouses = await byId('erp_warehouse', lines.map((line) => line.warehouse), ['code', 'active'${sales ? '' : ", 'name', 'address'"}]);
  const units = new Map();
  for (const some of inChunks([...new Set(lines.filter((line) => line.unit !== line.base_unit).map((line) => line.item))], 100))
    for (const unit of await ctx.api.object('erp_item_unit').find({ where: { item: { $in: some } }, limit: 5000 })) units.set(unit.item + '|' + unit.unit, unit);${
    sales ? '' : `
  const named = new Map([
    ...(await byId('erp_sales_order_line', lines.map((line) => line.sales_order_line))), ...(await byId('erp_work_order_material', lines.map((line) => line.work_order_material))),
  ]);
  const codes = await supplierCodes(order.supplier, lines.map((line) => line.item));
  const works = await worksToDo(lines, outside);`
  }
  const confirmed = [];
  for (const line of lines) {
    const item = items.get(line.item);
    const warehouse = warehouses.get(line.warehouse);
    const params = { line: String(line.line_number), item: item.code };
    if (!line.confirmed && item.active === false) throw { code: 'ORDERED_ITEM_INACTIVE', params };
    if (item.kind === 'service' && line.warehouse${sales ? '' : ' && !forOutside(line)'}) throw { code: 'SERVICE_HAS_WAREHOUSE', params };
    if (item.kind !== 'service' && !line.warehouse) throw { code: 'LINE_WAREHOUSE_MISSING', params };
    if (!line.confirmed && warehouse && warehouse.active === false) throw { code: 'LINE_WAREHOUSE_INACTIVE', params: { ...params, warehouse: warehouse.code } };
    for (const [field, reason] of ${JSON.stringify(Object.entries(dates))})
      if (line[field] && dayOnly(line[field]) < order_date)
        throw { code: 'BEFORE_ORDER_DATE', ...(reason ? { reason } : {}), params: { ...params, date: dayOnly(line[field]), order_date } };${
          sales ? '' : `
    const isFor = line.sales_order_line || line.work_order_material;
    if (isFor) await refuseOtherItem(params, item, named.get(isFor));
    // Without the request line that somebody has just deleted: the platform empties the link.
    const asked = requested.lines.get(line.purchase_request_line);
    if (asked) {
      const request = requested.requests.get(asked.purchase_request);
      if (!line.confirmed) refuseRequest({ line: params.line }, request);
      if (asked.item !== item.id) {
        const other = (await byId('erp_item', [asked.item])).get(asked.item);
        throw { code: 'ANOTHER_ITEM_REQUESTED', params: { ...params, request: request.request_number, request_line: String(asked.line_number), other_item: other ? other.code : '-' } };
      }
    }`
        }
    if (line.base_unit !== item.base_unit) throw { code: 'BASE_UNIT_CHANGED', params };
    const { refusal, base_units_per_unit, base_quantity } = orderLineQuantity(line, item, units.get(line.item + '|' + line.unit));
    if (refusal) throw refusal;
    const ordered_quantity = base_quantity;
    // Rule 31. What a percentage that was lowered since makes too much is left alone, as rule 35 has it, unless the line asks for less.
    const gone = whole(line.delivered_quantity) - whole(line.to_replace_quantity);
    if (whole(ordered_quantity) < whole(line.ordered_quantity) && gone > mostFor(whole(ordered_quantity), item)) {
      const inWords = (count) => inDecimals(count, Number(item.decimals));
      throw { code: 'LESS_THAN_DELIVERED',${less ? ` reason: '${less}',` : ''} params: { ...params, quantity: inWords(whole(ordered_quantity)), delivered: inWords(gone) } };
    }${sales ? '' : BILLED_AT_CONFIRM}
    const open_quantity = fromWhole(openOn({ ...line, ordered_quantity }, { status: 'confirmed' }));
${sales ? '' : `    await refuseOutsideLine({ order, line, item, open: whole(open_quantity) }, outside);
`}    const next = { ${party}: order.${party}, base_units_per_unit, base_quantity, ordered_quantity, open_quantity, confirmed: true, unit_changed: false };
    Object.assign(next, toBillOn({ ...line, ...next }));${
      sales ? `
    next.reserved_quantity = Math.min(line.reserved_quantity, open_quantity);` : `
    next.supplier_code = codes.get(line.item) ?? null;
    next.work_to_do = works.get(line.id) ?? null;`
    }
    Object.assign(next, { search_text: searchTextOf(document, item), reopened: false });
    confirmed.push({ line, next });
  }${
    sales ? `
  const unpriced = lines.filter((line) => line.price == null);
  if (unpriced.length) {
    const found = unpriced.map((line) => ({ reason: 'line', params: { line: String(line.line_number), item: items.get(line.item).code } }));
    refuseAll('PRICE_MISSING', found, { document }, 'only');
  }` : ''
  }
  return { order, today, confirmed${sales ? '' : `, has_outside_work: works.size > 0,
    // The warehouses that something goes to, in the order of the lines, one in each line of the text.
    deliver_to: [...new Set(lines.filter((line) => whole(line.quantity) > 0 && line.warehouse).map((line) => line.warehouse))]
      .map((warehouse) => [warehouses.get(warehouse).name, ...addressLines(warehouses.get(warehouse).address)].join(', ').replace(/\\s*\\n\\s*/g, ', ')).join('\\n') || null`} };
};
${
  sales ? '' : `/** Rules 29 and 126: a line that is for a sales order line, or for a material of a work order, has its item. */
const refuseOtherItem = async (params, item, named) => {
  if (!named) throw { code: 'ORDER_LINE_GONE', reason: 'link', params: { line: params.line } };
  if (named.item === item.id) return;
  const of = named.sales_order ? 'sales_order' : 'work_order';
  const order = (await byId('erp_' + of, [named[of]])).get(named[of]);
  const other = (await byId('erp_item', [named.item])).get(named.item);
  throw { code: 'FOR_ANOTHER_ITEM', params: {
    ...params, order: order.order_number, order_line: String(named.line_number), other_item: other.code,
  } };
};
`
}${
  sales ? `
const asConfirmed = ({ line, next }) => ({ ...line, ...next });
const makeRoom = async ({ id, status, reserve_stock }) => {
  if (status !== 'draft' || reserve_stock !== 'when_confirmed') return;
  // An order that is refused gets no rows for its stock, or its items could not be deleted any more.
  const draft = await read(id).catch((refusal) => { if (refusal && refusal.code) return null; throw refusal; });
  if (draft) await createMissingBalances([], placesOf(draft.confirmed.map(asConfirmed)));
};` : ''
}
const confirmOrder = (id) => ctx.api.transaction(async () => {
  await takeOwn(id, [['draft', 'confirmed']]);
  ${sales ? '' : `const requested = await requestedBy(id);
  const outside = await takeOutside([id]);
  `}const { order, today, confirmed${sales ? '' : ', deliver_to, has_outside_work'} } = await read(id${sales ? '' : ', requested, outside'});
  // What the texts of src/money/ write to the order as well.
  const onOrder = {};${taxAtConfirm(side)}${sales ? CREDIT_AT_CONFIRM : ''}${
    sales ? `
  const ahead = await daysAhead();
  const later = [];
  if (order.reserve_stock === 'when_confirmed') {
    const lines = [];
    for (const line of confirmed.map(asConfirmed)) (waitsFor(line) && waitsForDay(dayOfLine(line), today, ahead) ? later : lines).push(line);
    const given = confirmed.map(({ line, next }) => (
      { item: line.item, warehouse: line.warehouse, quantity: whole(line.reserved_quantity) - whole(next.reserved_quantity) }));
    await lockStock(placesOf(lines), today);
    const nexts = new Map(confirmed.map(({ line, next }) => [line.id, next]));
    for (const { line, reserved } of await shareFree(lines, today, given)) nexts.get(line.id).reserved_quantity = fromWhole(reserved);
  }` : ''
  }
  // A line of which nothing changes is not written: that takes about 10 ms, and 500 of them wait for it.
  for (const { line, next } of confirmed)
    if (Object.entries(next).some(([field, value]) => (typeof value === 'number' ? line[field] == null || whole(line[field]) !== whole(value) : (line[field] || false) !== (value || false))))
      await Line.update({ id: line.id, ...next });${sales ? '' : `
  await writeRequested(requested);
  await writeOnOrder(outside);`}
  await Order.update({
    id, revision: (order.revision || 0) + 1, first_confirmed_at: order.first_confirmed_at || new Date().toISOString(),
    delivered: progressOf(confirmed.map(({ line, next }) => ({ ...line, ...next }))),
    total: totalOf(confirmed.map(({ line }) => line.amount), order.currency), ...onOrder,${sales ? ' reserve_days_ahead: ahead,' : ' deliver_to, has_outside_work,'}
  });${sales ? `
  if (later.length) return { outcome: 'later', lines: [...later.slice(0, 10).map((line) => String(line.line_number)), ...(later.length > 10 ? ['…'] : [])].join(', '), days: String(ahead) };` : ''}
}, { require: true });
${press}`),
  };
};

/** On the order itself, and in its row of a list. */
const ONE = (sales: boolean) => `
const id = pressedOn(CAPABILITY);${sales ? `
await makeRoom(ctx.record);` : ''}
return confirmOrder(id);
`;

/**
 * For all ticked orders of a list, each by itself: an order that is refused holds up no other one. Who confirms first reserves first, so sales orders are
 * confirmed in the order of their promised dates, those without a date last. The platform ends a run after 30 seconds, so none is begun after 15.
 *
 * The list names the orders that are refused, and says no reason: the platform makes the sentence of a refusal when a body ends with it, and at no other time.
 * An unexpected error does not end the run either: the answer would hide which orders were confirmed before it.
 */
const TICKED_ORDERS = (sales: boolean) => `${TICKED}
const started = Date.now();
mayPressOn(ticked, CAPABILITY);
const orders = [...(await byId('erp_${sales ? 'sales' : 'purchase'}_order', ticked)).values()];${sales ? `
for (const order of orders) {
  const [line] = await Line.find({
    where: { sales_order: order.id, promised_on: { $ne: null } }, fields: ['id', 'promised_on'], orderBy: [{ field: 'promised_on', order: 'asc' }], limit: 1,
  });
  order.promised = line ? dayOnly(line.promised_on) : 'none';
}` : ''}
const rank = (order) => ${sales ? "order.promised + ' ' + " : ''}order.order_number;
orders.sort((a, b) => (rank(a) < rank(b) ? -1 : 1));
const [succeeded, failed] = [[], []];
for (const order of orders) {
  const { id } = order;
  if (Date.now() - started > 15000) {
    failed.push({ id, message: await ctx.text('not_reached') });
    continue;
  }
  try {${sales ? `
    await makeRoom(order);` : ''}
    await confirmOrder(id);
    succeeded.push(id);
  } catch (refusal) {
    const now = await Order.findOne({ where: { id }, fields: ['id', 'status'] });
    const why = now && now.status !== 'draft' ? 'not_a_draft' : refusal?.code ? 'refused' : 'unexpected';
    if (why === 'unexpected') ctx.log.error('Confirm of ' + order.order_number + ' failed: ' + (refusal?.message ?? refusal));
    failed.push({ id, message: await ctx.text(why) });
  }
}
return { succeeded, failed };
`;
const confirmTicked = (side: OrderSide, capability: string) => {
  const { refusals, body } = confirm(side, capability, TICKED_ORDERS(side.object === 'erp_sales_order'));
  return { refusals, body: { ...body, capabilities: [...body.capabilities, 'log' as const] } };
};
const OF_TICKED = {
  type: 'script' as const,
  execution: 'aggregate' as const,
  icon: 'check',
  visible: P`record.status == 'draft'`,
  refreshAfter: true,
  texts: {
    refused: { message: 'Not confirmed. Open the order and press Confirm there: it says what to correct.' },
    not_a_draft: { message: 'Nothing to confirm: only a draft can be confirmed, and this order is not one, or not any more.' },
    unexpected: { message: 'Not confirmed, because of an unexpected error. Open the order and press Confirm there.' },
    not_reached: { message: 'Not confirmed yet, because there were too many at once. Tick it again.' },
  },
};

export const ConfirmSalesOrder = defineAction({
  name: 'erp_confirm_sales_order',
  label: 'Confirm',
  objectName: 'erp_sales_order',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record', 'record_row'], // with one row ticked, a list offers what is in the row's own menu
  requiredPermissions: ['erp_keep_sales_orders'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Confirm {{ record.order_number }}? To change it afterwards, reopen it.',
  successMessage: '{{ record.order_number }} is confirmed.',
  outcomeMessages: {
    later: '{{ record.order_number }} is confirmed. Nothing more is reserved yet for these lines, because their day is more than {{ result.days }} days away: {{ result.lines }}.',
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Confirms a draft sales order: from then on it can be delivered, and stock is reserved for it as far as it is free. Lines that are due far ahead can wait for their day before they reserve: the answer names them. To change a confirmed order, reopen it and confirm it again.',
  },
  ...confirm(SALES_ORDER, 'erp_keep_sales_orders', ONE(true)),
});

export const ConfirmPurchaseOrder = defineAction({
  name: 'erp_confirm_purchase_order',
  label: 'Confirm',
  objectName: 'erp_purchase_order',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record', 'record_row'], // with one row ticked, a list offers what is in the row's own menu
  requiredPermissions: ['erp_keep_purchase_orders'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Confirm {{ record.order_number }}? To change it afterwards, reopen it.',
  successMessage: '{{ record.order_number }} is confirmed.',
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Confirms a draft purchase order: from then on goods can be received for it. To change a confirmed order, reopen it and confirm it again.',
  },
  ...confirm(PURCHASE_ORDER, 'erp_keep_purchase_orders', ONE(false)),
});

export const ConfirmSalesOrders = defineAction({
  name: 'erp_confirm_sales_orders',
  label: 'Confirm',
  objectName: 'erp_sales_order',
  ...OF_TICKED,
  requiredPermissions: ['erp_keep_sales_orders'],
  description: 'Confirms the ticked drafts, the one promised earliest first.',
  ...confirmTicked(SALES_ORDER, 'erp_keep_sales_orders'),
});

export const ConfirmPurchaseOrders = defineAction({
  name: 'erp_confirm_purchase_orders',
  label: 'Confirm',
  objectName: 'erp_purchase_order',
  ...OF_TICKED,
  requiredPermissions: ['erp_keep_purchase_orders'],
  description: 'Confirms the ticked drafts.',
  ...confirmTicked(PURCHASE_ORDER, 'erp_keep_purchase_orders'),
});
