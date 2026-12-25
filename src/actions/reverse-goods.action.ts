import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { BILLED_AT_REVERSAL } from '../money/sales-bills.js';
import { RETURNED_AFTER_REVERSAL } from '../money/sales-credits.js';
import { ON_ORDER, ON_ORDER_REFUSALS } from '../outside/ordering.js';
import { RECEIVED_BACK, RECEIVED_PIECES, RECEIVED_REFUSALS } from '../outside/receiving.js';
import { MOVING } from '../posting/moving.js';
import { postingBody } from '../posting/posting.js';
import { refusals, type RefusalCode } from '../posting/refusals.js';
import { REQUESTED_OF_CLOSED } from '../posting/requests.js';
import { END_OF_SOURCE, GIVE_BACK } from '../quality/held.js';
import { QUALITY_LOCKS } from '../quality/locks.js';
import { GOODS_DOCUMENT, GOODS_REFUSALS, type GoodsKind } from './post-goods.action.js';

/** What a line for outside work has besides, which its reversal shows too. */
const OUTSIDE_FIELDS = { receipt: ', scrapped_quantity, scrap_reason, batch_number', delivery: '' } as const;

/**
 * Rule 40 of docs/stages/02/design.md, on top of rule 18. What goes back in stock is read from the original's ledger rows, and what goes back on
 * the orders from the base quantities of its lines, those of services included. So a unit that holds something else by now changes nothing.
 *
 * The body has the system's rights, so it checks for the caller that they may see the document, which the platform read as the caller for
 * `ctx.record`, and that they may reverse.
 */
const reverse = (kind: GoodsKind) => `${GOODS_DOCUMENT(kind)}
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!callerMay('erp_reverse_movement')) throw { code: 'NOT_ALLOWED' };

const Ledger = ctx.api.object('erp_stock_ledger');
const taken = { source_object: DOC.object, source_record: id };
// Only the lock row of an item with batches may be missing, when the original brought it in.
const cameIn = await Ledger.find({ where: { ...taken, batch: { $ne: null }, quantity: { $gt: 0 } }, limit: 500 });
await createMissingBalances(cameIn.map((row) => ({ ...row, quantity: -row.quantity })));

return ctx.api.transaction(async () => {
  const reversed = await takeDocument(DOC.object, id, 'posted', 'reversed');
  const original = await Document.findOne({ where: { id } });
  if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
  const document = original[DOC.number];
  if (!reversed) {
    if (original.status === 'reversal') throw { code: 'IS_A_REVERSAL', reason: 'goods', params: { document } };
    throw { code: original.status === 'draft' ? 'NOT_POSTED' : 'ALREADY_REVERSED', params: { document } };
  }
  const [today, document_date, warehouse] = [dayOnly(original.today), dayOnly(original[DOC.date]), original.warehouse || null];
  const date = input[DOC.date] || today;
  if (date < document_date) throw { code: 'REVERSED_TOO_EARLY', params: { document, document_date } };
  refuseFuture(date, today);

  const lines = await Line.find({ where: { [DOC.field]: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 500 });
  const ids = lines.map((line) => line.order_line);
  const orders = await takeOrders([
    { object: DOC.order, ids: [...(await orderLines(OrderLine, ids)).values()].map((line) => line[DOC.order_field]), states: ['confirmed', 'closed'] },
  ]);
  const named = await orderLines(OrderLine, ids);
${kind === 'receipt' ? `  const requested = await requestedOfClosed(named, orders);
` : ''}  const goodsFor = await takeGoodsFor([...named.values()]${kind === 'receipt' ? ', await ordersOfReports(named)' : ''});
  for (const { order_line, line_number } of lines) {
    const order = orders.get(named.get(order_line)[DOC.order_field]);
    if (!order.ready) throw { code: 'ORDER_NOT_READY', reason: 'reversing', params: { line: String(line_number), order: order.order_number, document } };
  }
  // A return takes the same orders before it is posted, so none can come in between.
  const returns = [...new Set((await postedReturnsOf(lines.map((line) => line.id))).map(({ number }) => number))];
  if (returns.length) throw { code: 'HAS_RETURN', params: { document, returns: returns.sort().join(', ') } };${RETURNED_AFTER_REVERSAL}

  const items = await byId('erp_item', lines.map((line) => line.item));
  const moved = moveOrderLines(lines.map((line) => {
    const { line_number, order_line, item, base_quantity, replacement_wanted } = line;
    const quantity = -whole(base_quantity);
    const change = isReturn ? { delivered: 0, returned: quantity, to_replace: replacement_wanted ? quantity : 0 } : { delivered: ${kind === 'receipt' ? '-countsAsDelivered(line, named.get(order_line), -quantity)' : 'quantity'}, returned: 0, to_replace: 0 };
    return { line_number, order_line: named.get(order_line), order: orders.get(named.get(order_line)[DOC.order_field]), item: items.get(item), ...change };
  }), warehouse);${kind === 'delivery' ? BILLED_AT_REVERSAL : ''}

  // Rules 214 and 216. Only goods that came in were inspected, and only a return to a supplier takes goods from a hold.
  const again = ${kind === 'receipt' ? 'isReturn ? await giveBack(Line, { [DOC.field]: id }, id) : new Set()' : 'new Set()'};
  const endedOf = comesIn ? await endAllOf(id, document) : () => ({});
  const went = await Ledger.find({ where: taken, orderBy: [{ field: 'source_line_number', order: 'asc' }], limit: 500 });
  if (went.length) refuseInactive(await byId('erp_warehouse', [warehouse]), 'reversing');
  const rows = went.map((row) => ({
    item: row.item, warehouse: row.warehouse, batch: row.batch, quantity: -row.quantity, unit: row.unit, date, reason: row.reason,
    ...(again.has(row.source_line) ? { held: -row.quantity } : endedOf(row.source_line)),
    reverses: { id: row.id, posted_at: row.posted_at },
  }));
  // Goods that were bought for an order. Rule 42: a receipt that goes back gives up what it reserved for the order, as far as it is needed. Rule 40:
  // what had gone back to the supplier and did not after all is reserved like a receipt.
  let meant = [];
  let locks = [];
  if (goodsFor.size) {
    const batches = await byId('erp_batch', lines.map((line) => line.batch), ['expires_on', 'blocked_since']);
    const goods = lines.filter((line) => items.get(line.item).kind !== 'service' && !again.has(line.id))
      .map((line) => ({ source: named.get(line.order_line), batch: batches.get(line.batch) || null, quantity: whole(line.base_quantity) }));
    meant = meantFor(goods, goodsFor, warehouse, today);
    if (isReturn) locks = locksOf(goods, warehouse);
  }
  const given = isReturn ? [] : toRelease(meant);
${kind === 'receipt' ? `  // Rule 277 of docs/stages/05/design.md: the reports that the receipt made go back before its goods.
  const reports = await outsideReportsBack({ original, lines, named, orders, date, today });
` : ''}
  // The reversal is written last: from its number on, nobody else can save a new document until this transaction ends.
  let reversal;
  const write = async (balances, locked) => {
    await writeOrderLines(OrderLine, moved);${kind === 'receipt' ? `
    await writeRequested(requested);
    await writeReportsBack(reports, balances, locked);` : ''}
    await writeReservations(isReturn ? toReserve(meant) : afterRelease(meant, given));
    await writeProgress(DOC.order, orders.values());
    const kept = Object.fromEntries(['kind', DOC.party, 'warehouse', 'note', 'last_line_number', ...${JSON.stringify(kind === 'receipt' ? ['supplier_document_number'] : ['delivery_address'])}]
      .map((field) => [field, original[field]]));
    reversal = await Document.insert({ ...kept, status: 'reversal', reverses: id, [DOC.date]: date });
    const lineIds = new Map();
    for (const some of inChunks(lines, 100)) {
      const saved = await Line.insert(some.map(({ line_number, order_line, item, batch, base_quantity, base_unit, returned_line, replacement_wanted${OUTSIDE_FIELDS[kind]} }) => (
        { [DOC.field]: reversal.id, line_number, order_line, item, batch, returned_line, replacement_wanted, base_unit, unit: base_unit, quantity: base_quantity, base_units_per_unit: 1, base_quantity${OUTSIDE_FIELDS[kind]} })));
      for (const line of saved) lineIds.set(line.line_number, line.id);
    }
    rows.forEach((row, i) => {
      const line_number = went[i].source_line_number;
      row.source = { object: DOC.object, record: reversal.id, line: lineIds.get(line_number), line_number, document_number: reversal[DOC.number] };
    });
  };
  const overtaken = await postRows({ today, date, ${kind === 'receipt' ? 'rows: [...reports.rows, ...rows], locks: [...reports.locks, ...locks]' : 'rows, locks'}, releases: [...releasesOf(moved), ...given], check: write, atPosting: ${kind === 'receipt' ? `async (posted_at) => {
    await Document.update({ id: reversal.id, posted_at });
    await stampReportsBack(reports, posted_at);
  }` : '(posted_at) => Document.update({ id: reversal.id, posted_at })'} });
  return { id: reversal.id, [DOC.number]: reversal[DOC.number], ...(await countAgainAnswer(overtaken)) };
}, { require: true });
`;

const REVERSE_REFUSALS = [...GOODS_REFUSALS, 'ALREADY_REVERSED', 'NOT_POSTED', 'IS_A_REVERSAL', 'REVERSED_TOO_EARLY', 'HAS_RETURN', 'GOODS_ARE_BILLED', 'HELD_GOODS_TAKEN'] satisfies RefusalCode[];
const bodyOf = (kind: GoodsKind) => postingBody(MOVING + QUALITY_LOCKS + GIVE_BACK + END_OF_SOURCE + (kind === 'receipt' ? REQUESTED_OF_CLOSED + ON_ORDER + RECEIVED_PIECES + RECEIVED_BACK : '') + reverse(kind));

export const ReverseDelivery = defineAction({
  name: 'erp_reverse_delivery',
  label: 'Reverse',
  objectName: 'erp_delivery',
  icon: 'undo-2',
  type: 'script',
  order: 9,
  locations: ['record'],
  requiredPermissions: ['erp_reverse_movement'],
  visible: P`record.status == 'posted'`,
  description: 'For a delivery or a return that should never have been posted. Goods that really came back are a return.',
  submitText: 'Reverse',
  params: [{ name: 'delivery_date', label: 'Date', type: 'date', helpText: 'Leave empty for today. Not earlier than the delivery and not later than today.' }],
  successMessage: '{{ record.delivery_number }} is reversed by {{ result.delivery_number }}.',
  outcomeMessages: {
    count_again:
      '{{ record.delivery_number }} is reversed by {{ result.delivery_number }}. It may already have been part of a count, so count these again: {{ result.count_again }}.',
  },
  refreshAfter: true,
  refusals: refusals(...REVERSE_REFUSALS),
  body: bodyOf('delivery'),
});

export const ReverseReceipt = defineAction({
  name: 'erp_reverse_receipt',
  label: 'Reverse',
  objectName: 'erp_purchase_receipt',
  icon: 'undo-2',
  type: 'script',
  order: 9,
  locations: ['record'],
  requiredPermissions: ['erp_reverse_movement'],
  visible: P`record.status == 'posted'`,
  description: 'For a receipt or a return that should never have been posted. Goods that really went back are a return.',
  submitText: 'Reverse',
  params: [{ name: 'receipt_date', label: 'Date', type: 'date', helpText: 'Leave empty for today. Not earlier than the receipt and not later than today.' }],
  successMessage: '{{ record.receipt_number }} is reversed by {{ result.receipt_number }}.',
  outcomeMessages: {
    count_again:
      '{{ record.receipt_number }} is reversed by {{ result.receipt_number }}. It may already have been part of a count, so count these again: {{ result.count_again }}.',
  },
  refreshAfter: true,
  refusals: refusals(...REVERSE_REFUSALS, ...ON_ORDER_REFUSALS, ...RECEIVED_REFUSALS),
  body: bodyOf('receipt'),
});
