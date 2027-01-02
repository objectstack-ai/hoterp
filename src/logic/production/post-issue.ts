import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { dayText } from '../days.js';
import { takeDocument } from '../goods/orders.js';
import { outChanges, piecesToMove, refusePiecesBack, textsOfIssue } from '../outside/sending.js';
import type { AfterReverse } from '../correct/correcting.js';
import { pressedBy } from '../pressed.js';
import { inDecimals, whole } from '../quantities.js';
import { decideLines, fromHolds, giveBack, takeHeldLines } from '../quality/held.js';
import { refuseOtherKind } from '../quality/held-line.js';
import { holdsOf, lowerDecisions, outWith, raiseDecisions, refuseLessThanOut, refuseLowered, sumOut, takeBackToHolds, takeOffAgain } from '../quality/out-with-orders.js';
import { byId, inChunks } from '../records.js';
import { checkLines, linesToPost, type CheckedLine } from '../stock/lines.js';
import { checkShelvesOfLines } from '../shelves/shelf-on-line.js';
import { NO_PLACE } from '../shelves/shelves.js';
import { countAgainAnswer, createMissingBalances, postRows, refuseFuture, refuseInactive, type Lock, type PostingRow } from '../stock/posting.js';
import { refuseBackTooEarly } from './back-in-time.js';
import { bookOf, itemsOf, updateAll, usedOfBatches } from './issuing.js';
import { writeNumbers } from './order-numbers.js';
import { materialsOf, operationsOf, refuseNotReleased, takeWorkOrder, type Material, type WorkOrder } from './work-orders.js';

/** A checked line with the material that it goes to. */
type Moved = CheckedLine<IssueLine> & { material: Material };
type IssueLine = AppRecord<'erp_material_issue_line'> & { line_number: number; item: string };

type IssueButton = ActionContext<'erp_material_issue', unknown>;

/**
 * *Post* of an issue or a return of materials, rules 110, 111 and 113: a stock issue or receipt whose lines go to the materials of an order. Whatever it refuses, it refuses by what it reads after its status has
 * changed and the order is held, and only then it is decided on which material a line without one goes.
 *
 * Speed: a line writes its balance, its material and its ledger row. It is written itself only when its base quantity or its material is new.
 */
const refuseOn = (line: { line_number: number | null }, item: { code: string }, code: string, params: Record<string, string>, reason?: string): never => {
  throw { code, ...(reason ? { reason } : {}), params: { line: String(line.line_number), item: item.code, ...params } };
};

export const postIssue = async (_input: unknown, ctx: IssueButton) => {
  pressedBy(ctx, 'erp_post_issues');
  const id = ctx.recordId;
  const Issue = ctx.api.object('erp_material_issue');
  const IssueLine = ctx.api.object('erp_material_issue_line');
  /** Reads the document and checks its lines, and puts them on the materials of the order. */
  const read = async (now: Awaited<ReturnType<typeof takeWorkOrder>>) => {
    const issue = await Issue.findOne({ where: { id } });
    if (!issue) throw { code: 'DOCUMENT_NOT_FOUND' };
    const { issue_number: document, kind, warehouse } = issue;
    const { order_number } = now.order;
    const [date, today] = [dayText(issue.issue_date), dayText(issue.today)];
    refuseInactive(await byId(ctx, 'erp_warehouse', [warehouse]));
    refuseFuture(date, today);
    // Rule 117: an inactive item is still brought back.
    // Rule 274 of docs/stages/05/design.md: with pieces for a supplier it may have no lines.
    const pieces = await piecesToMove(ctx, issue, now);
    const saved = pieces && !(await IssueLine.findOne({ where: { material_issue: id }, fields: ['id'] })) ? [] : await linesToPost(ctx, 'erp_material_issue_line', { material_issue: id }, document!);
    const lines = await checkLines(ctx, saved as IssueLine[], { date, today, reason: 'used_in_making', issue: kind === 'issue', corrects: issue.corrects });

    await refuseOtherKind(ctx, lines, kind);
    await checkShelvesOfLines(ctx, lines.map(({ line }) => line), { warehouse, comesIn: kind === 'return' });

    const items = await itemsOf(ctx, now.materials);
    for (const { item } of lines) items.set(item.id, item);
    const { out } = kind === 'return' ? await outWith(ctx, now.order.id, id) : { out: [] };
    const book = bookOf(now, items, kind === 'return' && lines.some(({ batch }) => batch) ? await usedOfBatches(ctx, now.order.id, id) : undefined, out);
    let last = Math.max(now.order.last_line_number || 0, ...now.materials.map(({ line_number }) => line_number));
    const rows: PostingRow[] = [];
    const moved: Moved[] = [];
    for (const checked of lines) {
      const { line, item, batch, base_quantity } = checked;
      const quantity = whole(base_quantity);
      if (item.kind === 'service') refuseOn(line, item, 'SERVICE_NOT_IN_STOCK', {}, 'line');
      let material: Material | undefined;
      if (line.material) {
        material = book.materials.find((one) => one.id === line.material);
        if (!material) {
          const other = (await byId(ctx, 'erp_work_order_material', [line.material], ['work_order'])).get(line.material!);
          const names = { line: String(line.line_number), document: document!, order: order_number };
          if (!other) throw { code: 'MATERIAL_NOT_OF_ORDER', reason: 'gone', params: names };
          const theirs = (await byId(ctx, 'erp_work_order', [other.work_order], ['order_number'])).get(other.work_order)!;
          throw { code: 'MATERIAL_NOT_OF_ORDER', params: { ...names, other_order: theirs.order_number! } };
        }
        if (material.item !== line.item) refuseOn(line, item, 'NOT_THE_MATERIALS_ITEM', { order: order_number, other_item: items.get(material.item)!.code });
      } else if (kind === 'issue') {
        material = book.toIssue(line.item);
        if (!material && book.materials.length >= 200) refuseOn(line, item, 'TOO_MANY_MATERIALS', { order: order_number });
        material ||= book.add(line.item, warehouse, ++last);
      } else material = book.toReturn(line.item, line.batch, quantity, line.hold);

      if (kind === 'return') {
        const inWords = (count: number) => inDecimals(count, Number(item.decimals));
        const from = material ? [material] : book.materials.filter((one) => one.item === line.item);
        const used = Math.max(0, ...from.map((one) => book.usedOf(one, line.batch)));
        if (used < quantity)
          refuseOn(line, item, 'LESS_USED_THAN_ZERO', { order: order_number, quantity: inWords(quantity), used: inWords(used), ...(batch ? { batch: batch.batch_number } : {}) }, batch ? 'batch' : undefined);
        // Rule 214 of stage 6: to a hold comes back what is out from it, and without one only what is used beyond that.
        const best = from.reduce((a, b) => (book.mayReturn(b, line.batch, line.hold) > book.mayReturn(a, line.batch, line.hold) ? b : a));
        const most = Math.max(0, book.mayReturn(best, line.batch, line.hold));
        if (!material || most < quantity) {
          const theirs = book.outOf(best, line.batch).filter((one) => !line.hold || one.hold === line.hold);
          const holds = line.hold ? (await byId(ctx, 'erp_hold', [line.hold], ['hold_number'])).get(line.hold)!.hold_number! : holdsOf(theirs);
          const params = { order: order_number, quantity: inWords(quantity), used: inWords(book.usedOf(best, line.batch)), out: inWords(Math.max(0, sumOut(theirs))), most: inWords(most), holds };
          refuseOn(line, item, 'OUT_FROM_HOLD', params, line.hold ? 'back' : most ? undefined : 'none');
        }
      }
      const own = material!;
      // Held goods were never usable, so they use up nothing of what is reserved: rule 214 of stage 6.
      const from = line.hold ? undefined : warehouse;
      book.move(own, line.batch, kind === 'issue' ? { issued: quantity, from } : { returned: quantity, hold: line.hold });
      moved.push({ ...checked, material: own });
      rows.push({
        item: line.item, warehouse, batch: line.batch, shelf: line.shelf, quantity: kind === 'issue' ? -base_quantity : base_quantity, unit: item.base_unit, date,
        held: line.hold ? (kind === 'issue' ? -base_quantity : base_quantity) : 0,
        reason: kind === 'issue' ? 'used_in_making' : 'brought_back',
        source: { object: 'erp_material_issue', record: id, line: line.id, line_number: line.line_number!, document_number: document! },
      });
    }
    if (kind === 'return') await refuseBackTooEarly(ctx, { work_order: now.order.id, order_number, document: document!, comes: { day: date, rows } });
    return { today, date, lines: moved, rows, kind, warehouse, out, book, last };
  };
  // What comes back may need a balance row. What goes out of a batch may need the lock row of its item, when the batch came in before there were such rows. A
  // document that is refused gets none, or its item could not be deleted any more.
  const needsBalances = async () => ctx.record.kind === 'return' || Boolean(await IssueLine.findOne({ where: { material_issue: id, $or: [{ batch: { $ne: null } }, { shelf: { $ne: null } }] }, fields: ['id'] }));
  if (ctx.record.status === 'draft' && (await needsBalances())) {
    const order = await ctx.api.object('erp_work_order').findOne({ where: { id: ctx.record.work_order } }) as WorkOrder | null;
    const look = async () => {
      refuseNotReleased(order!);
      return read({ order: order!, materials: await materialsOf(ctx, order!.id), operations: await operationsOf(ctx, order!.id) });
    };
    const draft = order && (await look().catch((refusal: { code?: string } | null) => { if (refusal && refusal.code) return null; throw refusal; }));
    if (draft) await createMissingBalances(ctx, draft.rows);
  }
  return ctx.api.transaction(async () => {
    const posted = await takeDocument(ctx, 'erp_material_issue', id, 'draft', 'posted');
    const issue = await Issue.findOne({ where: { id } });
    if (!issue) throw { code: 'DOCUMENT_NOT_FOUND' };
    if (!posted) throw { code: 'ALREADY_POSTED', params: { document: issue.issue_number! } };
    const now = await takeWorkOrder(ctx, issue.work_order);
    const { today, date, lines, rows, kind, warehouse, out, book, last } = await read(now);
    // Rule 214 of stage 6: what *Rework* made leaves its hold, and what comes back of it is on it again.
    const taken = kind === 'issue' ? await takeHeldLines(ctx, lines, { stays: true, warehouse, reason: 'issue' }) : [];
    const again = kind === 'return' ? await takeBackToHolds(ctx, lines, out, warehouse) : [];
    fromHolds(rows, lines, taken);
    // Rule 389 of docs/stages/07/design.md: what comes back to a hold comes to the shelf that it names now.
    for (const { line, shelf } of again) for (const row of rows) if (row.source.line === line) row.shelf = shelf;
    const texts = await textsOfIssue(ctx, issue, now);
    const overtaken = await postRows(ctx, {
      today, date, rows, releases: book.releases(),
      check: async () => {
        const ids = new Map<string, string>();
        for (const { id: added, ...material } of book.added) ids.set(added, (await ctx.api.object('erp_work_order_material').insert({ ...material, work_order: issue.work_order })).id);
        await updateAll(ctx, 'erp_work_order_material', book.changes());
        const sent = await outChanges(ctx, now);
        await writeNumbers(ctx, issue.work_order, { operations: sent, order: { last_posted_on: today, ...(ids.size ? { last_line_number: last } : {}) } }, { operations: book.outside() });
        const takenOff = await lowerDecisions(ctx, again);
        const changed = lines.flatMap(({ line, material, base_units_per_unit, base_quantity }) => {
          const same = Number(line.base_units_per_unit) === base_units_per_unit && Number(line.base_quantity) === base_quantity;
          const off = takenOff.get(line.id);
          return same && line.material && !off ? [] : [{ same, id: line.id, material: ids.get(material.id) || material.id, base_units_per_unit, base_quantity, ...(off ? { taken_off: off } : {}) }];
        });
        // The line hook passes a line by only when its base quantity changes: src/logic/stock/fill-in-batches.ts.
        for (const some of inChunks(changed.filter(({ same }) => same), 100))
          await IssueLine.update({ base_units_per_unit: null, base_quantity: null }, { multi: true, where: { id: { $in: some.map((line) => line.id) } } });
        await updateAll(ctx, 'erp_material_issue_line', changed.map(({ same, ...line }) => line));
        await decideLines(ctx, taken, {
          decision: 'rework', decided_on: date, note: issue.note, document_object: 'erp_material_issue', document_record: id, document_number: issue.issue_number,
        });
      },
      atPosting: async (posted_at) => { await Issue.update({ id, posted_at, ...texts }); },
    });
    return countAgainAnswer(ctx, overtaken);
  }, { require: true });
};

/**
 * *Reverse* of one, rules 18, 113 and 120. What goes back in stock is read from the original's ledger rows, and what goes back on the materials from its lines, so a unit that holds
 * something else by now changes nothing. Everything posted for an order waits for it, so what is used cannot change in between.
 */
export const reverseIssue = (input: { issue_date?: string }, ctx: IssueButton) => takeBackIssue(input, ctx);
/** `after` is what *Correct* does then, in the same transaction. */
export const takeBackIssue = async (input: { issue_date?: string }, ctx: IssueButton, after?: AfterReverse) => {
  pressedBy(ctx, 'erp_reverse_movement');
  const id = ctx.recordId;
  const Issue = ctx.api.object('erp_material_issue');
  const IssueLine = ctx.api.object('erp_material_issue_line');
  const taken = { source_object: 'erp_material_issue', source_record: id };
  // Only the lock row of an item with batches may be missing, when the original brought it in.
  const cameIn = await ctx.api.object('erp_stock_ledger').find({ where: { ...taken, $or: [{ batch: { $ne: null } }, { shelf: { $ne: null } }], quantity: { $gt: 0 } }, limit: 500 });
  await createMissingBalances(ctx, cameIn.map((row) => ({ ...row, quantity: -row.quantity! }) as unknown as PostingRow));
  return ctx.api.transaction(async () => {
    const reversed = await takeDocument(ctx, 'erp_material_issue', id, 'posted', 'reversed');
    const original = await Issue.findOne({ where: { id } });
    if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
    const { issue_number: document, kind, work_order, warehouse } = original;
    if (!reversed) throw { code: ({ reversal: 'IS_A_REVERSAL', draft: 'NOT_POSTED' } as Record<string, string>)[original.status!] || 'ALREADY_REVERSED', params: { document: document! } };
    const now = await takeWorkOrder(ctx, work_order);
    const [today, document_date] = [dayText(original.today), dayText(original.issue_date)];
    const date = input.issue_date || today;
    if (date < document_date) throw { code: 'REVERSED_TOO_EARLY', params: { document, document_date } };
    refuseFuture(date, today);
    refuseInactive(await byId(ctx, 'erp_warehouse', [warehouse]), 'reversing');
    await refusePiecesBack(ctx, original, now);

    // What holds have out without the original, which is no longer posted.
    const { out, returns } = kind === 'issue' ? await outWith(ctx, work_order) : { out: [], returns: [] };
    await refuseLowered(ctx, id, document!, returns);
    const lines = await IssueLine.find({ where: { material_issue: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 500 }) as IssueLine[];
    const items = await itemsOf(ctx, now.materials);
    // The original is no longer posted, so what is used of a batch is already without it.
    const book = bookOf(now, items, kind === 'issue' && lines.some(({ batch }) => batch) ? await usedOfBatches(ctx, work_order) : undefined, out);
    const batches = await byId(ctx, 'erp_batch', lines.map(({ batch }) => batch), ['batch_number']);
    for (const { material: named, batch, base_quantity } of lines) {
      const material = book.materials.find((one) => one.id === named)!;
      const quantity = whole(base_quantity);
      if (kind === 'issue') {
        const { code: item } = items.get(material.item)!;
        if (batch && book.usedOf(material, batch) < 0) throw { code: 'LESS_USED_THAN_ZERO', reason: 'reversing_batch', params: { document, item, batch: batches.get(batch)!.batch_number } };
        if (book.usedOf(material, null) < quantity) throw { code: 'LESS_USED_THAN_ZERO', reason: 'reversing', params: { document, item } };
      }
      book.move(material, null, kind === 'issue' ? { issued: -quantity } : { returned: -quantity });
    }
    // Rule 214 of stage 6. What the original took from a hold is neither used nor out any more, so only its other lines can leave less than holds have out.
    for (const { material: named, batch, hold } of kind === 'issue' && out.length ? lines : []) {
      const material = book.materials.find((one) => one.id === named)!;
      if (!hold) refuseLessThanOut(book.outOf(material, batch), book.usedOf(material, batch), items.get(material.item)!, { document: document!, order: now.order.order_number });
    }

    const posted = await ctx.api.object('erp_stock_ledger').find({ where: taken, orderBy: [{ field: 'source_line_number', order: 'asc' }], limit: 500 });
    // After an issue nothing may have come back before it had left. A return that is taken back makes no day worse.
    if (kind === 'issue' && now.materials.some(({ returned_quantity }) => Number(returned_quantity))) await refuseBackTooEarly(ctx, { work_order, order_number: now.order.order_number, document: document!, goes: posted });
    // Rule 214 of stage 6: they are held again, on the same holds. What a return brought back to holds leaves them again.
    const again = kind === 'issue'
      ? await giveBack(ctx, 'erp_material_issue_line', { material_issue: id }, id)
      : await takeOffAgain(ctx, lines, ({ item }) => items.get(item)!, document!);
    const rows = posted.map((row) => ({
      item: row.item, warehouse: row.warehouse, batch: row.batch, shelf: again.has(row.source_line!) ? again.get(row.source_line!) : row.shelf, quantity: -row.quantity!, unit: row.unit, date, reason: row.reason,
      reverses: { id: row.id, posted_at: row.posted_at }, held: again.has(row.source_line!) ? -row.quantity! : 0,
    })) as PostingRow[]; // their `source` is written with the reversal
    // The reversal is written after the balances and the order: from its number on, nobody else can save a new document until this transaction ends.
    const shelfOf = new Map(rows.map((row, i) => [posted[i].source_line_number, row.shelf || null]));
    const shelves = await byId(ctx, 'erp_shelf', [...shelfOf.values()], ['place']);
    const placed = (shelf: string | null) => ({ shelf, shelf_place: shelf ? shelves.get(shelf)!.place : NO_PLACE });
    let reversal!: AppRecord<'erp_material_issue'>;
    const write = async () => {
      if (kind === 'return') await raiseDecisions(ctx, lines);
      await updateAll(ctx, 'erp_work_order_material', book.changes());
      const sent = await outChanges(ctx, now);
      await writeNumbers(ctx, work_order, { operations: sent, order: { last_posted_on: today } }, { operations: book.outside() });
      const { note, last_line_number, work_order_operation, pieces_quantity, base_unit, supplier_name, supplier_address, purchase_orders } = original;
      reversal = await Issue.insert({
        status: 'reversal', reverses: id, kind, work_order, warehouse, issue_date: date, note, last_line_number, work_order_operation, pieces_quantity, base_unit,
        supplier_name, supplier_address, purchase_orders,
      });
      const lineIds = new Map<number, string>();
      for (const some of inChunks(lines, 100)) {
        const saved = await IssueLine.insert(some.map(({ line_number, material, item, batch, base_quantity, base_unit }) => (
          { material_issue: reversal.id, line_number, material, item, batch, base_unit, unit: base_unit, quantity: base_quantity!, base_units_per_unit: 1, base_quantity, ...placed(shelfOf.get(line_number) ?? null) })));
        for (const line of saved) lineIds.set(line.line_number!, line.id);
      }
      rows.forEach((row, i) => {
        const line_number = posted[i].source_line_number!;
        row.source = { object: 'erp_material_issue', record: reversal.id, line: lineIds.get(line_number)!, line_number, document_number: reversal.issue_number! };
      });
    };
    // What *Correct* reserves again for the order: these places have to be held for that, as for goods that come in for somebody.
    const locks = after && kind === 'issue' ? lines.flatMap(({ material, item, base_unit }) => (material ? [{ item, warehouse, unit: base_unit }] : [])) as Lock[] : [];
    const overtaken = await postRows(ctx, { today, date, rows, locks, releases: book.releases(), check: write, atPosting: async (posted_at) => { await Issue.update({ id: reversal.id, posted_at }); } });
    const again_counted = await countAgainAnswer(ctx, overtaken);
    if (after) return after({ original, lines, date, today, reversal: reversal.issue_number!, count_again: again_counted.count_again });
    return { id: reversal.id, issue_number: reversal.issue_number, ...again_counted };
  }, { require: true });
};
