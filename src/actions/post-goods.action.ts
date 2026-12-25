import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { HOLD_AT_DELIVERY } from '../money/credit-limit.js';
import { GOODS_BY_DAY, RETURN_BY_DAY } from '../money/sales-credits.js';
import { ON_ORDER, ON_ORDER_REFUSALS } from '../outside/ordering.js';
import { RECEIVED, RECEIVED_OUTCOMES, RECEIVED_PIECES, RECEIVED_REFUSALS, RETURNED_PIECES, RETURNED_PIECES_REFUSALS } from '../outside/receiving.js';
import { DELIVERY, PURCHASE_ORDER, PURCHASE_RECEIPT, SALES_ORDER } from '../posting/drafts.js';
import { LINE_CHECKS, LINE_REFUSALS } from '../posting/lines.js';
import { MOVING } from '../posting/moving.js';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { refusals, type RefusalCode } from '../posting/refusals.js';
import { REQUESTED_OF_CLOSED } from '../posting/requests.js';
import { HELD_LINES } from '../quality/held.js';
import { LEFT_BEHIND } from '../quality/left-behind.js';
import { QUALITY_LOCKS } from '../quality/locks.js';
import { MAKE_INSPECTIONS } from '../quality/inspecting.js';
import { toInspectMessages, WHAT_IS_INSPECTED } from '../quality/what-is-inspected.js';

/**
 * What a receipt and a delivery differ in, for the bodies of Post and Reverse. The two orders behind them have the same fields, and so have the
 * two documents, but for the names of these.
 */
export const GOODS = {
  receipt: { ...PURCHASE_RECEIPT, date: 'receipt_date', party: 'supplier', order: PURCHASE_ORDER.object, order_field: PURCHASE_ORDER.field, reason: 'purchase', returned: 'returned_to_supplier', sign: 1 },
  delivery: { ...DELIVERY, date: 'delivery_date', party: 'customer', order: SALES_ORDER.object, order_field: SALES_ORDER.field, reason: 'sale', returned: 'returned_by_customer', sign: -1 },
} as const;
export type GoodsKind = keyof typeof GOODS;

/** The returns of receipt or delivery lines. For a body that has `DOC` and `Line`, as `GOODS_DOCUMENT` declares them. */
export const POSTED_RETURNS = `
/** The lines of posted returns that bring back something of these lines, each with the number of its document. Read them after the orders are taken. */
const postedReturnsOf = async (lineIds) => {
  const found = [];
  for (const some of inChunks([...new Set(lineIds)], 100)) {
    // Drafts and what was reversed name these lines too, so there is no limit to how many do.
    let page;
    do {
      page = await Line.find({
        where: { returned_line: { $in: some }, ...(page ? { id: { $gt: page[page.length - 1].id } } : {}) },
        fields: ['id', 'returned_line', 'base_quantity', DOC.field], orderBy: [{ field: 'id', order: 'asc' }], limit: 5000,
      });
      found.push(...page);
    } while (page.length === 5000);
  }
  const documents = await byId(DOC.object, found.map((line) => line[DOC.field]), [DOC.number, 'status']);
  return found.filter((line) => documents.get(line[DOC.field]).status === 'posted').map((line) => ({ ...line, number: documents.get(line[DOC.field])[DOC.number] }));
};
/** Their numbers in a refusal, ten at most. Not numbersOf: that is of a work order, and a receipt of outside work has both. */
const numbersOfReturns = (returns) => {
  const numbers = [...new Set(returns.map(({ number }) => number))].sort();
  return [...numbers.slice(0, 10), ...(numbers.length > 10 ? ['…'] : [])].join(', ');
};
`;

/**
 * For the bodies of Post, Reverse and Return: the document, and the returns of its lines.
 */
export const GOODS_DOCUMENT = (kind: GoodsKind) => `
const DOC = ${JSON.stringify({ ...GOODS[kind], kind })};
const Document = ctx.api.object(DOC.object);
const Line = ctx.api.object(DOC.object + '_line');
const OrderLine = DOC.order + '_line';
const id = ctx.recordId;
const dayOnly = (date) => String(date).slice(0, 10);
/** A return is one by its field, which only Return writes and nobody changes. What a receipt brings in, its return takes out. */
const isReturn = ctx.record?.kind === 'return';
const comesIn = (DOC.sign > 0) !== isReturn;
${POSTED_RETURNS}${GOODS_BY_DAY}`;

/** What the texts above and the posting routine may refuse with, in Post and in Reverse. */
export const GOODS_REFUSALS = [
  'DOCUMENT_NOT_FOUND',
  'NOT_ALLOWED',
  'DOCUMENT_BUSY',
  'ORDER_LINE_GONE',
  'ORDER_NOT_READY',
  'MORE_THAN_ORDERED',
  ...POSTING_REFUSALS,
] satisfies RefusalCode[];

/**
 * Posts one receipt, delivery or return: rules 33 to 35, 38, 39, 42, 44 and 45 of docs/stages/02/design.md, in its *Order of writes*. Whatever it
 * refuses, it refuses by what it reads after its status has changed and its orders are taken.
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

/** Rule 38. \`moved\` are the document's lines with what they bring back. Who reverses the returned document waits for the same orders. */
const refuseReturn = async (moved, orders, named, date) => {
  const sent = await byId(DOC.object + '_line', moved.map(({ line }) => line.returned_line));
  const originals = await byId(DOC.object, [...sent.values()].map((line) => line[DOC.field]), [DOC.number, DOC.date, 'kind', 'status', 'warehouse']);
  for (const { line, item } of moved) {
    const one = sent.get(line.returned_line);
    const { [DOC.number]: original, [DOC.date]: dated, kind, status } = originals.get(one[DOC.field]);
    const params = { line: String(line.line_number) };
    if (kind === 'return' || status !== 'posted') throw { code: 'NOTHING_TO_RETURN', reason: 'not_posted', params: { document: original } };
    if (line.item !== one.item || (line.batch || null) !== (one.batch || null)) throw { code: 'RETURN_NAMES_NO_LINE', reason: 'item', params };
    if (line.order_line !== one.order_line) throw { code: 'RETURN_NAMES_NO_LINE', params };
${kind === 'receipt' ? `    refusePiecesReturned(line, named.get(line.order_line), item);
` : ''}    if (item.kind === 'service') refuseLine(line, item, 'SERVICE_NOT_RETURNED');
    if (date < dayOnly(dated)) throw { code: 'RETURNED_TOO_EARLY', params: { original, original_date: dayOnly(dated) } };
    const order = orders.get(named.get(line.order_line)[DOC.order_field]);
    if (line.replacement_wanted && order.status !== 'confirmed') refuseLine(line, item, 'NO_REPLACEMENT', { order: order.order_number });
  }
  const others = (await postedReturnsOf([...sent.keys()])).filter((other) => other[DOC.field] !== id);
  const before = new Map();
  for (const other of others) before.set(other.returned_line, (before.get(other.returned_line) || 0) + whole(other.base_quantity));
${kind === 'receipt' ? `  const behind = await leftBehind([...sent.values()]);
` : ''}  for (const [sentId, one] of sent) {
    const lines = moved.filter(({ line }) => line.returned_line === sentId);
    const sumOf = (some) => some.reduce((sum, { base_quantity }) => sum + whole(base_quantity), 0);
    const quantity = sumOf(lines);
    const [most, returned] = [whole(one.base_quantity), before.get(sentId) || 0];
    const { item } = lines[0];
    const inWords = (count) => inDecimals(count, Number(item.decimals));
${kind === 'receipt' ? `    // Rule 213 of stage 6. What the document takes from holds itself is still among what is held: Post takes it off afterwards.
    const [fromHolds, freely] = [lines.filter(({ line }) => line.hold), lines.filter(({ line }) => !line.hold)];
    const numbersIn = (some) => some.map(({ line }) => line.line_number).join(', ');
    if (fromHolds.length && returned && sumOf(fromHolds) + returned > most) throw { code: 'RECEIPT_LINE_HAS_LESS', reason: most > returned ? 'post_less' : 'post', params: {
      line: numbersIn(fromHolds), item: item.code, left: inWords(Math.max(0, most - returned)), returned: inWords(returned), receipt_line: String(one.line_number),
      original: originals.get(one[DOC.field])[DOC.number], returns: numbersOfReturns(others.filter((other) => other.returned_line === sentId)),
    } };
    const stays = behind.get(sentId);
    if (stays && freely.length && returned < most && sumOf(freely) + returned + stays.waiting + stays.held > most) {
      const original = originals.get(one[DOC.field]);
      throw { code: 'GOES_BACK_FROM_HOLD', reason: waitsOrHeld(stays), params: {
        line: numbersIn(freely), item: item.code, quantity: inWords(sumOf(freely)), original: original[DOC.number], left: inWords(most - returned),
        waiting: inWords(stays.waiting), held: inWords(stays.held), ...(await blockersOf({ warehouse: original.warehouse, source_record: one[DOC.field], source_line: sentId })),
      } };
    }
` : ''}    if (quantity + returned <= most) continue;
    throw { code: 'MORE_THAN_MOVED', params: {
      line: lines.map(({ line }) => line.line_number).join(', '), item: item.code, quantity: inWords(quantity),
      original: originals.get(one[DOC.field])[DOC.number], moved: inWords(most), returned: inWords(returned),
    } };
  }${RETURN_BY_DAY}
};

/** Reads the document and its orders and checks all that needs no balance. With \`hold\` the orders stay as they are read. */
const read = async (hold) => {
  const document = await Document.findOne({ where: { id } });
  if (!document) throw { code: 'DOCUMENT_NOT_FOUND' };
  const [date, today, warehouse] = [dayOnly(document[DOC.date]), dayOnly(document.today), document.warehouse || null];
  refuseFuture(date, today);
  const lines = await linesToPost(Line, { [DOC.field]: id }, document[DOC.number]);
  for (const { returned_line, line_number } of lines) if (isReturn && !returned_line) throw { code: 'RETURN_NAMES_NO_LINE', params: { line: String(line_number) } };
  for (const { order_line, line_number } of lines) if (!order_line) throw { code: 'ORDER_LINE_MISSING', params: { line: String(line_number) } };

${kind === 'receipt' ? `  // Nobody makes a hold of these goods meanwhile, or decides about one: *Order of writes* of stage 6 begins with the receipt they came with.
  if (hold && isReturn) {
    const sent = await byId(DOC.object + '_line', lines.map((line) => line.returned_line), [DOC.field]);
    for (const source_record of [...new Set([...sent.values()].map((line) => line[DOC.field]))].sort()) await takeSource({ source_object: DOC.object, source_record });
  }
` : ''}  const wanted = lines.map((line) => line.order_line);
  let named = await orderLines(OrderLine, wanted);
  const ids = [...named.values()].map((line) => line[DOC.order_field]);
  const states = isReturn ? ['confirmed', 'closed'] : ['confirmed'];
  let orders;
${kind === 'receipt' ? `  // An order may be closed when nothing but lines name it that only take what is owed.
  const orderIds = (some) => some.map((line) => named.get(line.order_line)).filter(Boolean).map((line) => line[DOC.order_field]);
  const owed = lines.filter((line) => onlyTakesOwed(line, named.get(line.order_line)));
  const strict = orderIds(lines.filter((line) => !owed.includes(line)));
` : ''}  if (hold) {
    orders = await takeOrders([${kind === 'receipt' ? `{ object: DOC.order, ids: strict, states }, { object: DOC.order, ids: orderIds(owed), states: ['confirmed', 'closed'] }` : '{ object: DOC.order, ids, states }'}]);
    named = await orderLines(OrderLine, wanted);
  } else {
    orders = await byId(DOC.order, ids);
    for (const order of orders.values()) order.ready = states.includes(order.status)${kind === 'receipt' ? ` || (order.status === 'closed' && !strict.includes(order.id))` : ''};
  }
  for (const line of lines) {
    const order_line = named.get(line.order_line);
    if (!order_line) throw { code: 'ORDER_LINE_GONE', params: { line: String(line.line_number) } };
    await refuseOrder(line, order_line, orders.get(order_line[DOC.order_field]), document);
  }

  const reason = isReturn ? DOC.returned : DOC.reason;
  const checked = await checkLines(lines, { date, today, reason, issue: !comesIn${kind === 'receipt' ? ', mayBeZero: (line) => mayBeZero(line, named.get(line.order_line))' : ''} });
  for (const { line, item } of checked) if (line.base_unit && line.base_unit !== item.base_unit) refuseLine(line, item, 'BASE_UNIT_CHANGED');
  if (isReturn) await refuseReturn(checked, orders, named, date);
  const goods = checked.filter(({ item }) => item.kind !== 'service');
  if (goods.length) {
    if (!postsGoods)
      throw { code: 'GOODS_ON_DELIVERY', ...(isReturn ? { reason: 'returned' } : {}), params: {
        line: String(goods[0].line.line_number), item: goods[0].item.code, document: document[DOC.number],
      } };
    if (!warehouse) throw { code: 'WAREHOUSE_MISSING', params: { document: document[DOC.number] } };
    refuseInactive(await byId('erp_warehouse', [warehouse]));
  }
  const moved = moveOrderLines(checked.map(({ line, item, base_quantity }) => {
    const order_line = named.get(line.order_line);
    const quantity = whole(base_quantity);
    const change = isReturn ? { delivered: 0, returned: quantity, to_replace: line.replacement_wanted ? quantity : 0 } : { delivered: ${kind === 'receipt' ? 'countsAsDelivered(line, order_line, quantity)' : 'quantity'}, returned: 0, to_replace: 0 };
    return { line_number: line.line_number, order_line, order: orders.get(order_line[DOC.order_field]), item, ...change };
  }), warehouse);
  const plans = await plansFor(reason, document.supplier, goods.map(({ item }) => item));
  const rows = goods.map(({ line, item, base_quantity }) => ({
    item: line.item, warehouse, batch: line.batch, quantity: comesIn ? base_quantity : -base_quantity, held: line.hold ? -base_quantity : 0, unit: item.base_unit, date, reason, ...waitsBy(plans, line.item, base_quantity),
    source: { object: DOC.object, record: id, line: line.id, line_number: line.line_number, document_number: document[DOC.number] },
  }));
  // For the lines of sales orders and the materials of work orders that purchase order lines name. A line of a sales order names none.
  // What waits for inspection is reserved when it is accepted (rule 207), and what is held is not reserved, so nothing of it is given back (rule 214).
  const forLines = goods.filter(({ line }) => !line.hold && !plans.has(line.item)).map(({ line, batch, base_quantity }) => ({ source: named.get(line.order_line), batch, quantity: whole(base_quantity) }));
  return { document, date, today, warehouse, checked, orders, named, moved, rows, inspections: inspectionsOf(rows, plans, document), forLines, locks: comesIn ? locksOf(forLines, warehouse) : [] };
};

// Goods that come in may need a balance row, and what goes out of a batch the lock row of its item. A document that is refused gets none, or its item
// could not be deleted any more.
const needsBalances = async () =>
  comesIn || Boolean(await Line.findOne({ where: { [DOC.field]: id, batch: { $ne: null } }, fields: ['id'] }));
if (ctx.record.status === 'draft' && (await needsBalances())) {
  const draft = await read(false).catch((refusal) => { if (refusal && refusal.code) return null; throw refusal; });
  if (draft) {${kind === 'receipt' ? `
    const reports = await outsideReports(draft, false).catch((refusal) => { if (refusal && refusal.code) return null; throw refusal; });
    if (reports) await createMissingBalances([...draft.rows, ...reports.rows], [...draft.locks, ...reports.locks]);` : `
    await createMissingBalances(draft.rows, draft.locks);`}
  }
}
return ctx.api.transaction(async () => {
  if (!(await takeDocument(DOC.object, id, 'draft', 'posted'))) {
    const document = await Document.findOne({ where: { id } });
    throw document ? { code: 'ALREADY_POSTED', params: { document: document[DOC.number] } } : { code: 'DOCUMENT_NOT_FOUND' };
  }
  const now = await read(true);
  const { document, date, today, warehouse, checked, orders, named, moved, inspections, forLines } = now;${kind === 'delivery' ? HOLD_AT_DELIVERY : ''}
${kind === 'receipt' ? `  // Only a return is posted on a closed order.
  const requested = await requestedOfClosed(named, orders);
` : ''}  // Those orders come after the purchase orders: *Order of writes*, step 2. Rule 45 for goods that come in, and rule 42 for those that go back to a supplier: these
  // give back what they held, as far as it is needed.
  const meant = meantFor(forLines, await takeGoodsFor([...named.values()]${kind === 'receipt' ? ', await ordersOfReports(named)' : ''}), warehouse, today);
  const given = isReturn ? toRelease(meant) : [];
${kind === 'receipt' ? `  const taken = await takeHeldLines(checked, { stays: isReturn, warehouse });
  // Rule 276 of docs/stages/05/design.md: a line for outside work is a report of it. The goods come in first, so that a report can take of them.
  const reports = await outsideReports(now, true);
  const [rows, locks] = [[...now.rows, ...reports.rows], [...now.locks, ...reports.locks]];
` : `  const { rows, locks } = now;
`}  const overtaken = await postRows({ today, date, rows, locks, releases: [...releasesOf(moved), ...given], check: async (balances, locked) => {
    await writeOrderLines(OrderLine, moved);${kind === 'receipt' ? `
    await writeRequested(requested);
    await decideLines(taken, {
      decision: 'return_to_supplier', decided_on: date, note: document.note, document_object: DOC.object, document_record: id, document_number: document[DOC.number],
    });
    await writeReports(reports, balances, locked);` : ''}
    await writeReservations(isReturn ? afterRelease(meant, given) : toReserve(meant));
    await makeInspections(inspections);
  }, atPosting: ${kind === 'receipt' ? `async (posted_at) => {
    await Document.update({ id, posted_at });
    await stampReports(reports, posted_at);
  }` : '(posted_at) => Document.update({ id, posted_at })'} });
  await writeProgress(DOC.order, orders.values());
  // On a draft only Fill in Batches and Return have written them.
  for (const { line, base_units_per_unit, base_quantity } of checked)
    if (whole(line.base_units_per_unit) !== whole(base_units_per_unit) || whole(line.base_quantity) !== whole(base_quantity))
      await Line.update({ id: line.id, base_units_per_unit, base_quantity });
  return ${kind === 'receipt' ? 'withReports(reports, await postedAnswer(overtaken, inspections.length))' : 'postedAnswer(overtaken, inspections.length)'};
}, { require: true });
`;

const POST_REFUSALS = [
  ...GOODS_REFUSALS,
  'ALREADY_POSTED',
  'WAREHOUSE_MISSING',
  'ORDER_LINE_MISSING',
  'ORDER_OF_ANOTHER_PARTY',
  'NOT_THE_ORDERED_ITEM',
  'BASE_UNIT_CHANGED',
  'GOODS_ON_DELIVERY',
  'NOTHING_TO_RETURN',
  'RETURN_NAMES_NO_LINE',
  'MORE_THAN_MOVED',
  'RETURNED_TOO_EARLY',
  'SERVICE_NOT_RETURNED',
  'NO_REPLACEMENT',
  'CUSTOMER_ON_HOLD',
  ...LINE_REFUSALS,
] satisfies RefusalCode[];
const bodyOf = (kind: GoodsKind) => postingBody(LINE_CHECKS + MOVING + (kind === 'receipt' ? REQUESTED_OF_CLOSED + QUALITY_LOCKS + HELD_LINES + LEFT_BEHIND + ON_ORDER + RETURNED_PIECES + RECEIVED_PIECES + RECEIVED : '') + MAKE_INSPECTIONS + WHAT_IS_INSPECTED + post(kind));

/** Sales posts a delivery that has only services. */
export const PostDelivery = defineAction({
  name: 'erp_post_delivery',
  label: 'Post',
  objectName: 'erp_delivery',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_enter_deliveries'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Post {{ record.delivery_number }}? It can no longer be changed then, only reversed.',
  successMessage: '{{ record.delivery_number }} is posted.',
  outcomeMessages: {
    count_again:
      '{{ record.delivery_number }} is posted. What it moved may already have been part of a count, so count these again: {{ result.count_again }}.',
    ...toInspectMessages('delivery_number'),
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Posts a draft delivery or a return: changes what is on hand, writes the stock ledger, and changes what is open on the order. It cannot be edited afterwards, only reversed. When it answers `count_again`, the goods it names have to be counted again. `to_inspect` is the number of lines whose goods nobody can use before they are inspected.',
  },
  refusals: refusals(...POST_REFUSALS),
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
    ...toInspectMessages('receipt_number'),
    ...RECEIVED_OUTCOMES,
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Posts a draft receipt or a return: changes what is on hand, writes the stock ledger, and changes what is open on the order. It cannot be edited afterwards, only reversed. When it answers `count_again`, the goods it names have to be counted again. `to_inspect` is the number of lines whose goods nobody can use before they are inspected.',
  },
  refusals: refusals(...POST_REFUSALS, 'HELD_LINE_STAYS', 'HELD_GOODS_GONE', 'GOES_BACK_FROM_HOLD', 'RECEIPT_LINE_HAS_LESS', ...ON_ORDER_REFUSALS, ...RECEIVED_REFUSALS, ...RETURNED_PIECES_REFUSALS),
  body: bodyOf('receipt'),
});
