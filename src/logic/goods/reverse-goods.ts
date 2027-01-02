import { takeAtMove } from '../blanket/taken.js';
import type { ActionContext } from '@objectstack/spec/ui';
import type { Row } from '../context.js';
import { dayText } from '../days.js';
import { billedAtReversal } from '../money/sales-bills.js';
import { returnedAfterReversal } from '../money/sales-credits.js';
import { takeWithReports } from '../outside/receipt-reports.js';
import { cameInByReports, outsideReportsBack, stampReportsBack, takeReports, writeReportsBack } from '../outside/receipt-reports-back.js';
import { countsAsDelivered } from '../outside/receiving.js';
import type { AfterReverse, Reversed } from '../correct/correcting.js';
import { pressedBy } from '../pressed.js';
import { untilHeld } from '../production/made-for.js';
import { endAllOf, giveBack } from '../quality/held.js';
import { whole } from '../quantities.js';
import { byId, inChunks } from '../records.js';
import { requestedOfClosed, writeRequested } from '../requests/requests.js';
import { NO_PLACE } from '../shelves/shelves.js';
import { countAgainAnswer, createMissingBalances, postRows, refuseFuture, refuseInactive, type Lock, type PostingRow } from '../stock/posting.js';
import { reversedAnswer } from '../stock/right-receipt.js';
import { documentOf, postedReturnsOf, type GoodsContext, type GoodsKind, type GoodsLine } from './documents.js';
import { afterRelease, locksOf, meantFor, takeGoodsFor, toRelease, toReserve, writeReservations, type MeantFor } from './goods-for.js';
import { moveOrderLines, releasesOf, writeOrderLines, writeProgress } from './moving.js';
import { orderLines, takeDocument, takeOrders, type OrderLine, type TakenOrder } from './orders.js';

/** What the reversal of a receipt needs for lines of outside work: rule 277 of docs/stages/05/design.md. */
export const OUTSIDE = { cameInByReports, countsAsDelivered, outsideReportsBack, stampReportsBack, takeReports, takeWithReports, writeReportsBack };

/** With the orders and their lines as they were taken, before anything went back on them. */
export interface ReversedGoods extends Reversed {
  orders: Map<string, TakenOrder>;
  named: Map<string, OrderLine>;
}

/**
 * Rule 40 of docs/stages/02/design.md, on top of rule 18. What goes back in stock is read from the original's ledger rows, and what goes back on
 * the orders from the base quantities of its lines, those of services included. So a unit that holds something else by now changes nothing. `after` is what *Correct* does then, in the same transaction.
 */
export const takeBackGoods = async (input: Record<string, string | undefined>, ctx: GoodsContext, kind: GoodsKind, outside?: typeof OUTSIDE, after?: AfterReverse<ReversedGoods>) => {
  pressedBy(ctx, 'erp_reverse_movement');
  const { DOC, isReturn, comesIn, id, Document, Line, linesOfOrders } = documentOf(ctx, kind);
  const Ledger = ctx.api.object('erp_stock_ledger');
  const taken = { source_object: DOC.object, source_record: id };
  // Only the lock row of an item with batches may be missing, when the original brought it in.
  const cameIn = [...(await Ledger.find({ where: { ...taken, $or: [{ batch: { $ne: null } }, { shelf: { $ne: null } }], quantity: { $gt: 0 } }, limit: 500 })), ...((await outside?.cameInByReports(ctx, id)) ?? [])];
  await createMissingBalances(ctx, cameIn.map((row) => ({ ...row, quantity: -row.quantity! }) as unknown as PostingRow));

  return untilHeld(ctx, async (startAgain) => {
    const reversed = await takeDocument(ctx, DOC.object, id, 'posted', 'reversed');
    const original = await Document.findOne({ where: { id } }) as Row | null;
    if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
    const document = original[DOC.number];
    if (!reversed) {
      if (original.status === 'reversal') throw { code: 'IS_A_REVERSAL', reason: 'goods', params: { document } };
      throw { code: original.status === 'draft' ? 'NOT_POSTED' : 'ALREADY_REVERSED', params: { document } };
    }
    const [today, document_date, warehouse] = [dayText(original.today), dayText(original[DOC.date]), original.warehouse || null] as [string, string, string | null];
    const date = input[DOC.date] || today;
    if (date < document_date) throw { code: 'REVERSED_TOO_EARLY', params: { document, document_date } };
    refuseFuture(date, today);

    const lines = await Line.find({ where: { [DOC.field]: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 500 }) as GoodsLine[];
    const since = await outside?.takeReports(ctx, lines);
    const ids = lines.map((line) => line.order_line);
    const orders = await takeOrders(ctx, [
      { object: DOC.order, ids: [...(await orderLines(ctx, linesOfOrders, ids)).values()].map((line) => line[DOC.order_field]), states: ['confirmed', 'closed'] },
    ]);
    const named = await orderLines(ctx, linesOfOrders, ids);
    const requested = kind === 'receipt' ? await requestedOfClosed(ctx, named, orders) : undefined;
    const works = await outside?.takeWithReports(ctx, { lines, named, document, reversing: true }, startAgain);
    const goodsFor = works ? works.goodsFor : await takeGoodsFor(ctx, [...named.values()]);
    for (const { order_line, line_number } of lines) {
      const order = orders.get(named.get(order_line)![DOC.order_field])!;
      if (!order.ready) throw { code: 'ORDER_NOT_READY', reason: 'reversing', params: { line: String(line_number), order: order.order_number, document } };
    }
    // A return takes the same orders before it is posted, so none can come in between.
    const returns = [...new Set((await postedReturnsOf(ctx, DOC, lines.map((line) => line.id))).map(({ number }) => number))];
    if (returns.length) throw { code: 'HAS_RETURN', params: { document, returns: returns.sort().join(', ') } };
    await returnedAfterReversal(ctx, DOC, { lines, date, document_date, document });

    const items = await byId(ctx, 'erp_item', lines.map((line) => line.item));
    const moved = moveOrderLines(lines.map((line) => {
      const { line_number, order_line, item, base_quantity, replacement_wanted } = line;
      const quantity = -whole(base_quantity);
      const change = isReturn ? { delivered: 0, returned: quantity, to_replace: replacement_wanted ? quantity : 0 } : { delivered: outside ? -outside.countsAsDelivered(line, named.get(order_line)!, -quantity, since!.get(line.id)) : quantity, returned: 0, to_replace: 0 };
      return { line_number, order_line: named.get(order_line)!, order: orders.get(named.get(order_line)![DOC.order_field])!, item: items.get(item)!, ...change };
    }), warehouse);

    const blankets = await takeAtMove(ctx, DOC.order, orders, moved);

    if (kind === 'delivery') await billedAtReversal(ctx, { lines, named, moved, items, date, today, document, isReturn });

    // Rules 214 and 216. Only goods that came in were inspected, and only a return to a supplier takes goods from a hold.
    const again = kind === 'receipt' && isReturn ? await giveBack(ctx, 'erp_purchase_receipt_line', { [DOC.field]: id }, id) : new Map<string, string | null>();
    const endedOf = comesIn ? await endAllOf(ctx, id, document, kind === 'receipt' ? 'receipt' : 'customer') : () => ({});
    const went = await Ledger.find({ where: taken, orderBy: [{ field: 'source_line_number', order: 'asc' }], limit: 500 });
    if (went.length) refuseInactive(await byId(ctx, 'erp_warehouse', [warehouse]), 'reversing');
    const rows = went.map((row) => ({
      item: row.item, warehouse: row.warehouse, batch: row.batch, shelf: again.has(row.source_line!) ? again.get(row.source_line!) : row.shelf, quantity: -row.quantity, unit: row.unit, date, reason: row.reason,
      ...(again.has(row.source_line) ? { held: -row.quantity } : endedOf(row.source_line)),
      reverses: { id: row.id, posted_at: row.posted_at },
    })) as PostingRow[]; // their `source` is written with the reversal
    // Goods that were bought for an order. Rule 42: a receipt that goes back gives up what it reserved for the order, as far as it is needed. Rule 40:
    // what had gone back to the supplier and did not after all is reserved like a receipt.
    let meant: MeantFor[] = [];
    let locks: Lock[] = [];
    if (goodsFor.size) {
      const batches = await byId(ctx, 'erp_batch', lines.map((line) => line.batch), ['expires_on', 'blocked_since']);
      const goods = lines.filter((line) => items.get(line.item)!.kind !== 'service' && !again.has(line.id))
        .map((line) => ({ source: named.get(line.order_line)!, batch: batches.get(line.batch!) || null, quantity: whole(line.base_quantity) }));
      meant = meantFor(goods, goodsFor, warehouse, today);
      if (isReturn) locks = locksOf(goods, warehouse!);
    }
    // What *Correct* reserves again for the orders: these places have to be held for that, as for goods that come in for somebody.
    if (after && kind === 'delivery' && !isReturn && warehouse)
      locks = lines.flatMap(({ order_line, item, base_unit }) => (named.get(order_line)!.warehouse === warehouse && items.get(item)!.kind !== 'service' ? [{ item, warehouse, unit: base_unit }] : []));
    // Rule 277 of docs/stages/05/design.md: the reports that the receipt made go back before its goods.
    const reports = outside && (await outside.outsideReportsBack(ctx, { lines, document, date, today }, works!));
    if (reports) meant.push(...reports.meant);
    const given = isReturn ? [] : toRelease(meant);

    // The reversal is written last: from its number on, nobody else can save a new document until this transaction ends.
    const shelfOf = new Map(rows.map((row, i) => [went[i].source_line_number, row.shelf || null]));
    const shelves = await byId(ctx, 'erp_shelf', [...shelfOf.values()], ['place']);
    const placed = (shelf: string | null) => ({ shelf, shelf_place: shelf ? shelves.get(shelf)!.place : NO_PLACE });
    let reversal!: Row;
    const write = async () => {
      await writeOrderLines(ctx, linesOfOrders, moved);
      await blankets.write();
      if (requested) await writeRequested(ctx, requested);
      if (reports) await outside.writeReportsBack(ctx, reports);
      await writeReservations(ctx, isReturn ? toReserve(meant) : afterRelease(meant, given));
      await writeProgress(ctx, DOC.order, orders.values());
      const kept = Object.fromEntries(['kind', DOC.party, 'warehouse', 'note', 'last_line_number', kind === 'receipt' ? 'supplier_document_number' : 'delivery_address']
        .map((field) => [field, original[field]]));
      reversal = await Document.insert({ ...kept, status: 'reversal', reverses: id, [DOC.date]: date }) as Row;
      await Line.update({ document_status: 'reversed' }, { multi: true, where: { [DOC.field]: id } }); // `ofDocument` in src/objects/order-lines.ts
      const lineIds = new Map<number, string>();
      for (const some of inChunks(lines, 100)) {
        const saved = await Line.insert(some.map(({ line_number, order_line, item, batch, base_quantity, base_unit, returned_line, replacement_wanted, scrapped_quantity, scrap_reason, batch_number, outside_work }) => (
          { [DOC.field]: reversal.id, document_status: 'reversal', line_number, order_line, [DOC.order_field]: named.get(order_line)![DOC.order_field], item, batch, returned_line, replacement_wanted, base_unit, unit: base_unit, quantity: base_quantity, base_units_per_unit: 1, base_quantity, ...placed(shelfOf.get(line_number) ?? null),
            ...(outside ? { scrapped_quantity, scrap_reason, batch_number, outside_work } : {}) })));
        for (const line of saved) lineIds.set(line.line_number, line.id);
      }
      rows.forEach((row, i) => {
        const line_number = went[i].source_line_number!;
        row.source = { object: DOC.object, record: reversal.id, line: lineIds.get(line_number)!, line_number, document_number: reversal[DOC.number] };
      });
    };
    const overtaken = await postRows(ctx, {
      today, date, rows: [...(reports?.rows ?? []), ...rows], locks, releases: [...releasesOf(moved), ...given], check: write,
      atPosting: async (posted_at) => {
        await Document.update({ id: reversal.id, posted_at });
        if (reports) await outside.stampReportsBack(ctx, reports, posted_at);
      },
    });
    const again_counted = await countAgainAnswer(ctx, overtaken);
    const said = await reversedAnswer(ctx, kind === 'receipt' && !isReturn ? { ...taken, day: document_date } : null, again_counted);
    if (after) return after({ original, lines, date, today, reversal: reversal[DOC.number], ...said, orders, named });
    return { id: reversal.id, [DOC.number]: reversal[DOC.number], ...said };
  });
};

/** The buttons *Reverse* of a delivery and of a receipt, which their returns have too. */
export const reverseDelivery = (input: { delivery_date?: string }, ctx: ActionContext<'erp_delivery', unknown>) => takeBackGoods(input, ctx, 'delivery');
export const reverseReceipt = (input: { receipt_date?: string }, ctx: ActionContext<'erp_purchase_receipt', unknown>) => takeBackGoods(input, ctx, 'receipt', OUTSIDE);
