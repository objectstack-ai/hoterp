import { takeAtMove } from '../blanket/taken.js';
import type { ActionContext } from '@objectstack/spec/ui';
import { callerMay, type Row } from '../context.js';
import { dayText } from '../days.js';
import { holdAtDelivery } from '../money/credit-limit.js';
import { depositAtDelivery } from '../money/deposit-first.js';
import { returnByDay } from '../money/sales-credits.js';
import { lookAtReports, meantAfter, outsideReports, stampReports, takeWithReports, withReports, writeReports } from '../outside/receipt-reports.js';
import { countsAsDelivered, mayBeZero, onlyTakesOwed, refusePiecesReturned } from '../outside/receiving.js';
import { refuseUnseen } from '../pressed.js';
import { untilHeld } from '../production/made-for.js';
import { decideLines, fromHolds, takeHeldLines } from '../quality/held.js';
import { makeInspections } from '../quality/inspecting.js';
import { leftBehind, refuseLeftBehind } from '../quality/left-behind.js';
import { takeSource } from '../quality/locks.js';
import { inspectionsOf, plansFor, postedAnswer, waitsBy } from '../quality/what-is-inspected.js';
import { inDecimals, whole } from '../quantities.js';
import { byId, rowsById } from '../records.js';
import { checkShelvesOfLines } from '../shelves/shelf-on-line.js';
import { requestedOfClosed, writeRequested } from '../requests/requests.js';
import { checkLines, linesToPost, refuseLine, type CheckedLine } from '../stock/lines.js';
import { createMissingBalances, postRows, refuseFuture, refuseInactive, type PostingRow } from '../stock/posting.js';
import { writeAlike } from '../write-each.js';
import { documentOf, postedReturnsOf, type GoodsContext, type GoodsKind, type GoodsLine } from './documents.js';
import { afterRelease, locksOf, meantFor, takeGoodsFor, toRelease, toReserve, writeReservations } from './goods-for.js';
import { moveOrderLines, releasesOf, writeOrderLines, writeProgress } from './moving.js';
import { orderLines, takeDocument, takeOrders, type OrderLine, type OrderStatus, type TakenOrder } from './orders.js';

/** What posting a receipt or its return needs for goods that wait or lie on a hold. */
const HELD = { fromHolds, takeHeldLines, takeSource, leftBehind, refuseLeftBehind };
/** What a receipt needs for lines of outside work: rules 276 and 277 of docs/stages/05/design.md. */
const OUTSIDE = {
  countsAsDelivered, lookAtReports, mayBeZero, meantAfter, onlyTakesOwed, outsideReports, refusePiecesReturned, stampReports, takeWithReports, withReports, writeReports,
};
/** What a delivery is asked for its customer and its orders: rules 61a and 85 of docs/stages/03/design.md. ⛔ Handed over, as those above, because the script of a receipt is near the limit of 128 KB. */
const LEAVING = { holdAtDelivery, depositAtDelivery };

/**
 * Posts one receipt, delivery or return: rules 33 to 35, 38, 39, 42, 44 and 45 of docs/stages/02/design.md, in its *Order of writes*. Whatever it
 * refuses, it refuses by what it reads after its status has changed and its orders are taken.
 * Sales, who enters deliveries, posts one of services only. Only of a receipt do goods wait or lie on a hold, so only that one comes with `held`,
 * and only it can bring outside work, so with `outside`. Only to a customer nothing is delivered while they are on hold, so that one comes with `holdAtDelivery`.
 */
const post = async (ctx: GoodsContext, kind: GoodsKind, { held, outside, leaving }: { held?: typeof HELD; outside?: typeof OUTSIDE; leaving?: typeof LEAVING } = {}) => {
  refuseUnseen(ctx);
  const { DOC, isReturn, comesIn, id, Document, Line, linesOfOrders } = documentOf(ctx, kind);
  const postsGoods = callerMay(ctx, 'erp_post_movement');
  if (!postsGoods && !(DOC.kind === 'delivery' && callerMay(ctx, 'erp_enter_deliveries'))) throw { code: 'NOT_ALLOWED' };
  /** Rule 34. */
  const refuseOrder = async (line: GoodsLine, order_line: OrderLine, order: TakenOrder, document: Row) => {
    const params = { line: String(line.line_number), order: order.order_number, document: document[DOC.number] };
    if (order[DOC.party] !== document[DOC.party]) {
      const parties = await rowsById(ctx, `erp_${DOC.party}`, [order[DOC.party], document[DOC.party]], ['name']);
      const [other_party, party] = [order[DOC.party], document[DOC.party]].map((one) => parties.get(one)!.name);
      throw { code: 'ORDER_OF_ANOTHER_PARTY', params: { ...params, party, other_party } };
    }
    if (!order.ready) {
      const reason = order.status !== 'draft' ? order.status : order.first_confirmed_at ? undefined : 'never';
      throw { code: 'ORDER_NOT_READY', ...(reason ? { reason } : {}), params };
    }
    if (order_line.item !== line.item) {
      const items = await byId(ctx, 'erp_item', [line.item, order_line.item], ['code']);
      throw { code: 'NOT_THE_ORDERED_ITEM', params: { ...params, item: items.get(line.item)!.code, other_item: items.get(order_line.item)!.code } };
    }
  };
  /** Rule 38. Beside goods from a hold (rule 214 of docs/stages/06-quality/design.md) the way on is another one: *Return* on the receipt they came with. */
  const refuseAdded = async (added: GoodsLine, lines: GoodsLine[]) => {
    const line = String(added.line_number);
    const fromHold = lines.find(({ hold, returned_line }) => hold && returned_line);
    if (!fromHold) throw { code: 'RETURN_NAMES_NO_LINE', params: { line } };
    const sent = (await Line.findOne({ where: { id: fromHold.returned_line } }))!;
    const original = (await Document.findOne({ where: { id: sent[DOC.field] } }))!;
    throw { code: 'RETURN_NAMES_NO_LINE', reason: 'held', params: { line, original: original[DOC.number] } };
  };
  /** Rule 38. `moved` are the document's lines with what they bring back. Who reverses the returned document waits for the same orders. */
  const refuseReturn = async (moved: CheckedLine<GoodsLine>[], orders: Map<string, TakenOrder>, named: Map<string, OrderLine>, date: string) => {
    const sent = await rowsById(ctx, DOC.object + '_line', moved.map(({ line }) => line.returned_line));
    const originals = await rowsById(ctx, DOC.object, [...sent.values()].map((line) => line[DOC.field]), [DOC.number, DOC.date, 'kind', 'status', 'warehouse']);
    for (const { line, item } of moved) {
      const one = sent.get(line.returned_line!)!;
      const { [DOC.number]: original, [DOC.date]: dated, kind, status } = originals.get(one[DOC.field])!;
      const params = { line: String(line.line_number) };
      if (kind === 'return' || status !== 'posted') throw { code: 'NOTHING_TO_RETURN', reason: 'not_posted', params: { document: original } };
      if (line.item !== one.item || (line.batch || null) !== (one.batch || null)) throw { code: 'RETURN_NAMES_NO_LINE', reason: 'item', params };
      if (line.order_line !== one.order_line) throw { code: 'RETURN_NAMES_NO_LINE', params };
      outside?.refusePiecesReturned(line, named.get(line.order_line), item);
      if (item.kind === 'service') refuseLine(line, item, 'SERVICE_NOT_RETURNED');
      if (date < dayText(dated)) throw { code: 'RETURNED_TOO_EARLY', params: { original, original_date: dayText(dated) } };
      const order = orders.get(named.get(line.order_line)![DOC.order_field])!;
      if (line.replacement_wanted && order.status !== 'confirmed') refuseLine(line, item, 'NO_REPLACEMENT', { order: order.order_number });
    }
    const others = (await postedReturnsOf(ctx, DOC, [...sent.keys()])).filter((other) => other[DOC.field] !== id);
    const before = new Map<string, number>();
    for (const other of others) before.set(other.returned_line, (before.get(other.returned_line) || 0) + whole(other.base_quantity));
    const behind = await held?.leftBehind(ctx, [...sent.values()] as unknown as { id: string; purchase_receipt: string }[]);
    for (const [sentId, one] of sent) {
      const lines = moved.filter(({ line }) => line.returned_line === sentId);
      const quantity = lines.reduce((sum, { base_quantity }) => sum + whole(base_quantity), 0);
      const [most, returned] = [whole(one.base_quantity), before.get(sentId) || 0];
      const { item } = lines[0];
      const original = originals.get(one[DOC.field])!;
      await held?.refuseLeftBehind(ctx, {
        sent: { id: sentId, line_number: one.line_number }, receipt: { id: original.id, number: original[DOC.number], warehouse: original.warehouse }, item, lines, most, returned,
        returns: others.filter((other) => other.returned_line === sentId), stays: behind?.get(sentId),
      });
      if (quantity + returned <= most) continue;
      const inWords = (count: number) => inDecimals(count, Number(item.decimals));
      throw { code: 'MORE_THAN_MOVED', params: {
        line: lines.map(({ line }) => line.line_number).join(', '), item: item.code, quantity: inWords(quantity),
        original: original[DOC.number], moved: inWords(most), returned: inWords(returned),
      } };
    }
    await returnByDay(ctx, DOC, { id, moved, sent, originals, date });
  };
  /** Reads the document and its orders and checks all that needs no balance. With `hold` the orders stay as they are read. */
  const read = async (hold: boolean) => {
    const document = await Document.findOne({ where: { id } }) as Row | null;
    if (!document) throw { code: 'DOCUMENT_NOT_FOUND' };
    const [date, today, warehouse] = [dayText(document[DOC.date]), dayText(document.today), document.warehouse || null] as [string, string, string | null];
    refuseFuture(date, today);
    const lines = await linesToPost(ctx, `${DOC.object}_line`, { [DOC.field]: id }, document[DOC.number]) as Row[] as GoodsLine[];
    const added = isReturn && lines.find((line) => !line.returned_line);
    if (added) await refuseAdded(added, lines);
    for (const { order_line, line_number } of lines) if (!order_line) throw { code: 'ORDER_LINE_MISSING', params: { line: String(line_number) } };

    // Nobody makes a hold of these goods meanwhile, or decides about one: *Order of writes* of stage 6 begins with the receipt they came with.
    if (held && hold && isReturn) {
      const sent = await rowsById(ctx, DOC.object + '_line', lines.map((line) => line.returned_line), [DOC.field]);
      for (const source_record of [...new Set([...sent.values()].map((line) => line[DOC.field] as string))].sort()) await held.takeSource(ctx, { source_object: DOC.object, source_record });
    }
    const wanted = lines.map((line) => line.order_line);
    let named = await orderLines(ctx, linesOfOrders, wanted);
    const states: OrderStatus[] = isReturn ? ['confirmed', 'closed'] : ['confirmed'];
    // An order may be closed when nothing but lines name it that only take what is owed.
    const orderIds = (some: GoodsLine[]): string[] => some.flatMap((line) => named.get(line.order_line)?.[DOC.order_field] ?? []);
    const owed = outside ? lines.filter((line) => outside.onlyTakesOwed(line, named.get(line.order_line))) : [];
    const strict = orderIds(lines.filter((line) => !owed.includes(line)));
    let orders: Map<string, TakenOrder>;
    if (hold) {
      orders = await takeOrders(ctx, [{ object: DOC.order, ids: strict, states }, { object: DOC.order, ids: orderIds(owed), states: ['confirmed', 'closed'] }]);
      named = await orderLines(ctx, linesOfOrders, wanted);
    } else {
      orders = await rowsById(ctx, DOC.order, [...strict, ...orderIds(owed)]) as Map<string, TakenOrder>;
      for (const order of orders.values()) order.ready = states.includes(order.status) || (order.status === 'closed' && !strict.includes(order.id));
    }
    for (const line of lines) {
      const order_line = named.get(line.order_line);
      if (!order_line) throw { code: 'ORDER_LINE_GONE', params: { line: String(line.line_number) } };
      await refuseOrder(line, order_line, orders.get(order_line[DOC.order_field])!, document);
    }

    const reason = isReturn ? DOC.returned : DOC.reason;
    const checked = await checkLines(ctx, lines, { date, today, reason, issue: !comesIn, corrects: document.corrects, mayBeZero: outside && ((line) => outside.mayBeZero(line, named.get(line.order_line)!)) });
    for (const { line, item } of checked) if (line.base_unit && line.base_unit !== item.base_unit) refuseLine(line, item, 'BASE_UNIT_CHANGED');
    if (isReturn) await refuseReturn(checked, orders, named, date);
    const goods = checked.filter(({ item }) => item.kind !== 'service');
    const bring = new Set(goods.map(({ line }) => line.id));
    await checkShelvesOfLines(ctx, lines, { warehouse, comesIn }, ({ id }) => !bring.has(id));
    if (goods.length) {
      if (!postsGoods)
        throw { code: 'GOODS_ON_DELIVERY', ...(isReturn ? { reason: 'returned' } : {}), params: {
          line: String(goods[0].line.line_number), item: goods[0].item.code, document: document[DOC.number],
        } };
      if (!warehouse) throw { code: 'WAREHOUSE_MISSING', params: { document: document[DOC.number] } };
      refuseInactive(await byId(ctx, 'erp_warehouse', [warehouse]));
    }
    const moved = moveOrderLines(checked.map(({ line, item, base_quantity }) => {
      const order_line = named.get(line.order_line)!;
      const quantity = whole(base_quantity);
      const change = isReturn ? { delivered: 0, returned: quantity, to_replace: line.replacement_wanted ? quantity : 0 } : { delivered: outside ? outside.countsAsDelivered(line, order_line, quantity) : quantity, returned: 0, to_replace: 0 };
      return { line_number: line.line_number, order_line, order: orders.get(order_line[DOC.order_field])!, item, ...change };
    }), warehouse);
    const plans = await plansFor(ctx, reason, document.supplier, goods.map(({ item }) => item));
    const rows = goods.map(({ line, item, base_quantity }): PostingRow => ({
      item: line.item, warehouse: warehouse!, batch: line.batch, shelf: line.shelf, quantity: comesIn ? base_quantity : -base_quantity, held: line.hold ? -base_quantity : 0, unit: item.base_unit, date, reason, ...waitsBy(plans, line.item, base_quantity),
      source: { object: DOC.object, record: id, line: line.id, line_number: line.line_number, document_number: document[DOC.number] },
    }));
    // For the lines of sales orders and the materials of work orders that purchase order lines name. A line of a sales order names none.
    // What waits for inspection is reserved when it is accepted (rule 207), and what is held is not reserved, so nothing of it is given back (rule 214).
    const forLines = goods.filter(({ line }) => !line.hold && !plans.has(line.item)).map(({ line, batch, base_quantity }) => ({ source: named.get(line.order_line)!, batch, quantity: whole(base_quantity) }));
    return { document, date, today, warehouse, checked, orders, named, moved, rows, inspections: inspectionsOf(rows, plans, document as { supplier?: string; customer?: string }), forLines, locks: comesIn ? locksOf(forLines, warehouse!) : [] };
  };
  // Goods that come in may need a balance row, and what goes out of a batch the lock row of its item. A document that is refused gets none, or its item
  // could not be deleted any more.
  const needsBalances = async () =>
    comesIn || Boolean(await Line.findOne({ where: { [DOC.field]: id, $or: [{ batch: { $ne: null } }, { shelf: { $ne: null } }] }, fields: ['id'] }));
  if (ctx.record!.status === 'draft' && (await needsBalances())) {
    const unlessRefused = (refusal: { code?: string } | null) => { if (refusal && refusal.code) return null; throw refusal; };
    const draft = await read(false).catch(unlessRefused);
    const reports = draft && (outside ? await outside.lookAtReports(ctx, draft).catch(unlessRefused) : { rows: [], locks: [] });
    if (reports) await createMissingBalances(ctx, [...draft.rows, ...reports.rows], [...draft.locks, ...reports.locks]);
  }
  return untilHeld(ctx, async (again) => {
    if (!(await takeDocument(ctx, DOC.object, id, 'draft', 'posted'))) {
      const document = await Document.findOne({ where: { id } }) as Row | null;
      throw document ? { code: 'ALREADY_POSTED', params: { document: document[DOC.number] } } : { code: 'DOCUMENT_NOT_FOUND' };
    }
    const now = await read(true);
    const { document, date, today, warehouse, checked, orders, named, moved, inspections, forLines } = now;
    if (leaving && !isReturn) {
      const goods = { document: document[DOC.number], checked, orders, named };
      await leaving.holdAtDelivery(ctx, goods);
      await leaving.depositAtDelivery(ctx, goods);
    }
    // Only a return is posted on a closed order.
    const requested = kind === 'receipt' ? await requestedOfClosed(ctx, named, orders) : undefined;
    // Those orders come after the purchase orders: *Order of writes*, step 2. Rule 45 for goods that come in, and rule 42 for those that go back to a supplier: these
    // give back what they held, as far as it is needed.
    const works = await outside?.takeWithReports(ctx, { lines: checked.map(({ line }) => line), named, document: document[DOC.number] }, again);
    const meant = meantFor(forLines, works ? works.goodsFor : await takeGoodsFor(ctx, [...named.values()]), warehouse, today);
    const given = isReturn ? toRelease(meant) : [];
    const blankets = await takeAtMove(ctx, DOC.order, orders, moved);
    const taken = held ? await held.takeHeldLines(ctx, checked, { stays: isReturn, warehouse }) : [];
    held?.fromHolds(now.rows, checked, taken);
    // Rule 276 of docs/stages/05/design.md: a line for outside work is a report of it. The goods come in first, so that a report can take of them.
    const reports = outside && (await outside.outsideReports(ctx, now, works!));
    const [rows, locks] = [[...now.rows, ...(reports?.rows ?? [])], [...now.locks, ...(reports?.locks ?? [])]];
    const overtaken = await postRows(ctx, { today, date, rows, locks, releases: [...releasesOf(moved), ...given], check: async (balances, locked) => {
      await writeOrderLines(ctx, linesOfOrders, moved);
      await blankets.write();
      if (requested) await writeRequested(ctx, requested);
      await decideLines(ctx, taken, {
        decision: 'return_to_supplier', decided_on: date, note: document.note, document_object: DOC.object, document_record: id, document_number: document[DOC.number],
      });
      if (reports) await outside.writeReports(ctx, reports, locked);
      await writeReservations(ctx, isReturn ? afterRelease(meant, given) : toReserve(reports ? await outside.meantAfter(ctx, reports, meant, locked) : meant));
      await makeInspections(ctx, inspections);
    }, atPosting: async (posted_at) => {
      await Document.update({ id, posted_at });
      if (reports) await outside.stampReports(ctx, reports, posted_at);
    } });
    await writeProgress(ctx, DOC.order, orders.values());
    // On a draft only Fill in Batches and Return have written them.
    await writeAlike(ctx, `${DOC.object}_line`, checked
      .filter(({ line, base_units_per_unit, base_quantity }) => whole(line.base_units_per_unit) !== whole(base_units_per_unit) || whole(line.base_quantity) !== whole(base_quantity))
      .map(({ line, base_units_per_unit, base_quantity }) => ({ id: line.id, values: { base_units_per_unit, base_quantity } })));
    await Line.update({ document_status: 'posted' }, { multi: true, where: { [DOC.field]: id } }); // `ofDocument` in src/objects/order-lines.ts
    const answer = await postedAnswer(ctx, overtaken, inspections.length);
    return reports ? outside.withReports(reports, answer) : answer;
  });
};

/** The buttons *Post* of a delivery and of a receipt, which their returns have too. */
export const postDelivery = (_input: unknown, ctx: ActionContext<'erp_delivery', unknown>) => post(ctx, 'delivery', { leaving: LEAVING });
export const postReceipt = (_input: unknown, ctx: ActionContext<'erp_purchase_receipt', unknown>) => post(ctx, 'receipt', { held: HELD, outside: OUTSIDE });
