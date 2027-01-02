import type { AppFieldName, AppObjectName, AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { changedBy, refuseHeld } from '../approvals/waiting.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { dayText } from '../days.js';
import { pressedBy } from '../pressed.js';
import { baseQuantity, fromWhole, whole } from '../quantities.js';
import { byId, compare, inChunks } from '../records.js';
import { NO_PLACE } from '../shelves/shelves.js';

/**
 * Rule 17 of docs/stages/01/design.md: splits the lines of a draft issue or transfer that have no batch over the batches on hand.
 *
 * It starts with a write to the movement on condition that it is a draft, as every change of a line does (rule 8). Post and other
 * people's changes wait for that write, so the movement stays as it was read until the lines are written. Stock is not held: Post
 * checks it again.
 *
 * It gives the lines it writes their base quantity, so that the line hook passes them by, and numbers them itself (posting.ts).
 *
 * A draft delivery is filled in the same way: rule 37 of docs/stages/02/design.md, and its new lines name the same order line. Which document it is
 * comes from `Filled`.
 *
 * Where the warehouse has shelves it fills in these too (rule 385 of docs/stages/07/design.md): each batch, or an item without batches, is taken first from what is not on a shelf and then in walking order.
 */
interface Filled {
  object: 'erp_stock_movement' | 'erp_delivery' | 'erp_material_issue' | 'erp_conversion' | 'erp_purchase_receipt';
  /** The line's field for its document. */
  field: 'stock_movement' | 'delivery' | 'material_issue' | 'conversion' | 'purchase_receipt';
  /** The fields of the document with its number, its date, and the warehouse that the goods leave. */
  number: string;
  date: string;
  warehouse: string;
  /** What the caller needs to enter such documents. */
  capability: string;
  /** What is refused about the document, with how many lines it has. */
  refuse?(movement: Row, lines: Row[], ctx: Ctx): Promise<void> | void;
  /** What is refused when something needs a batch or a shelf. */
  refuseWithout?(movement: Row): void;
  /** Which lines take goods out, where some of them bring goods in. */
  leaving?(line: Row): boolean;
  /** Fields that a new line has from the line it was split off. */
  kept?: string[];
}

/** What a line takes of one batch on one shelf, or what nothing is left for. */
interface Part {
  batch: string | null;
  shelf: string | null;
  shelf_place: string;
  quantity: number;
  unit: string;
  base_units_per_unit: number;
  base_quantity: number;
}

/** Every record that has one of these values in a field, read page by page: nothing limits how many batches an item has. */
const recordsOf = async <O extends AppObjectName>(ctx: Ctx, object: O, field: AppFieldName<O>, values: (string | null | undefined)[], where: Record<string, unknown> = {}) => {
  const found: AppRecord<O>[] = [];
  for (const some of inChunks([...new Set(values.filter(Boolean))], 100)) {
    let page: AppRecord<O>[] | undefined;
    do {
      const after = page ? [{ id: { $gt: page[page.length - 1].id } }] : [];
      page = await rowsOf(ctx, object).find({
        where: { $and: [where, { [field]: { $in: some } }, ...after] }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
      });
      found.push(...page!);
    } while (page.length === 1000);
  }
  return found;
};

const placeOf = (item: string, batch: string | null, shelf: string | null) => item + '|' + (batch || '') + '|' + (shelf || '');

const fillIn = async (ctx: ActionContext<'erp_stock_movement' | 'erp_delivery' | 'erp_material_issue' | 'erp_conversion' | 'erp_purchase_receipt', unknown>, { object, field, number, date: dated, warehouse: leaves, capability, refuse, refuseWithout, leaving = () => true, kept: keeps = [] }: Filled) => {
  pressedBy(ctx, capability);
  const Line = rowsOf(ctx, `${object}_line`);
  const id = ctx.recordId!;
  return ctx.api.transaction(async () => {
    const drafts = await rowsOf(ctx, object).update({ status: 'draft' }, { multi: true, where: { id, status: 'draft' } });
    const movement: Row | null = await rowsOf(ctx, object).findOne({ where: { id } });
    if (!movement) throw { code: 'DOCUMENT_NOT_FOUND' };
    const { [number]: document, [leaves]: warehouse } = movement;
    if (drafts !== 1) throw { code: 'ALREADY_POSTED', params: { document } };
    const lines: Row[] = await Line.find({ where: { [field]: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 501 });
    await refuse?.(movement, lines, ctx);
    if (lines.length > 500) throw { code: 'TOO_MANY_LINES', params: { document, lines: String(await Line.count({ where: { [field]: id } })) } };

    const items = new Map((await recordsOf(ctx, 'erp_item', 'id', lines.map((line) => line.item))).map((item) => [item.id, item]));
    const inOtherUnits = lines.filter((line) => line.unit !== items.get(line.item)!.base_unit).map((line) => line.item);
    const units = new Map((await recordsOf(ctx, 'erp_item_unit', 'item', inOtherUnits)).map((unit) => [unit.item + '|' + unit.unit, unit]));
    /** The base quantity in hundred-thousandths, 0 for a line that breaks rule 1 or 2. */
    const baseOf = (line: Row) => {
      const { refusal, base_quantity } = baseQuantity(line as Row & { line_number: number; quantity: number }, items.get(line.item)!, units.get(line.item + '|' + line.unit));
      return refusal ? 0 : whole(base_quantity);
    };
    const isTracked = (line: Row) => Boolean(items.get(line.item)!.batch_tracked);
    const hasShelves = Boolean(warehouse && (await ctx.api.object('erp_warehouse').findOne({ where: { id: warehouse }, fields: ['id', 'has_shelves'] }))?.has_shelves);
    // A line that names a hold takes what is held, from the shelf of the hold.
    const open = lines.filter((line) => leaving(line) && !line.hold && items.get(line.item)!.kind !== 'service' && ((!line.batch && isTracked(line)) || (hasShelves && !line.shelf)));
    // Lines that name a shelf take theirs first. All others in the order of their numbers, which they are in.
    const without = [...open.filter(({ shelf }) => shelf), ...open.filter(({ shelf }) => !shelf)];
    if (without.length) refuseWithout?.(movement);

    // What is free: usable here now (rule 204 of docs/stages/06-quality/design.md), less what the lines of this movement take that say all: batch and shelf.
    const balances = (await recordsOf(ctx, 'erp_stock_balance', 'item', without.map((line) => line.item), { warehouse, on_hand: { $gt: 0 } }))
      .filter((balance) => balance.batch || !items.get(balance.item)!.batch_tracked);
    const free = new Map(balances.map((balance) => [placeOf(balance.item, balance.batch, balance.shelf), whole(balance.on_hand) - whole(balance.waiting || 0) - whole(balance.held || 0)]));
    for (const line of lines) {
      const place = placeOf(line.item, line.batch, line.shelf);
      if (free.has(place) && leaving(line) && !line.hold && !open.includes(line)) free.set(place, free.get(place)! - baseOf(line));
    }
    // Within one warehouse nothing is taken from the shelf that the line puts it on.
    const stays = movement.from_warehouse && movement.from_warehouse === movement.to_warehouse;
    // Where each item and batch lies, in walking order.
    const shelves = await byId(ctx, 'erp_shelf', [...balances, ...open].map(({ shelf }) => shelf), ['place']);
    const walkTo = (shelf: string | null) => (shelf ? shelves.get(shelf)!.place! : NO_PLACE);
    const shelvesOf = new Map<string, (string | null)[]>();
    for (const { item, batch, shelf } of balances.sort((a, b) => compare(walkTo(a.shelf), walkTo(b.shelf)))) shelvesOf.set(item + '|' + (batch || ''), [...(shelvesOf.get(item + '|' + (batch || '')) || []), shelf || null]);

    // In which order it is taken: earliest expiry, earliest day on which any came in, batch number. A
    // draft may be dated back, and a batch has to be good on its day and today. Nothing is taken of a blocked one (rule 215).
    const [date, today] = [movement[dated], movement.today].map(dayText);
    const batches = (await recordsOf(ctx, 'erp_batch', 'id', balances.map((balance) => balance.batch)))
      .map((batch) => ({ ...batch, last_day: batch.expires_on ? dayText(batch.expires_on) : '9999-12-31' }))
      .filter((batch) => !batch.blocked_since && batch.last_day >= date && batch.last_day >= today);
    const cameIn = new Map<string, string>();
    for (const some of inChunks(batches, 100)) {
      const rows = await ctx.api.object('erp_stock_ledger').aggregate({
        where: { item: { $in: [...new Set(some.map((batch) => batch.item))] }, batch: { $in: some.map((batch) => batch.id) }, quantity: { $gt: 0 } },
        groupBy: ['batch'],
        aggregations: [{ function: 'min', field: 'ledger_date', alias: 'first_day' }],
      });
      for (const row of rows) cameIn.set(row.batch as string, dayText(row.first_day));
    }
    batches.sort((a, b) =>
      compare(a.last_day, b.last_day) || compare(cameIn.get(a.id)!, cameIn.get(b.id)!) || compare(a.batch_number!, b.batch_number!));
    const batchesOf = new Map<string, string[]>();
    for (const batch of batches) batchesOf.set(batch.item, [...(batchesOf.get(batch.item) || []), batch.id]);

    // Lines that did not come through the line hook may have a higher number than the last one it gave.
    let last = Math.max(movement.last_line_number || 0, ...lines.map((line) => line.line_number || 0));
    let left = 0;
    let filled = 0;
    // What the lines that are still to come want of a batch they name: a line that names none leaves it to them.
    const wanted = new Map<string, number>();
    const wants = (line: Row, more: number) => { if (line.batch && !line.shelf) wanted.set(line.batch, (wanted.get(line.batch) || 0) + more); };
    for (const line of without) wants(line, baseOf(line));
    const changed: { line: Row; first: Part }[] = [];
    const others: { line: Row; parts: Part[] }[] = [];
    for (const line of without) {
      let missing = baseOf(line);
      wants(line, -missing);
      const parts: { batch: string | null; shelf: string | null; quantity: number }[] = [];
      /** How much of each batch is not left to others. */
      const most = new Map<string | null, number>();
      const from = !missing ? [] : (line.batch || !isTracked(line) ? [line.batch || null] : batchesOf.get(line.item) || [])
        .flatMap((batch: string | null) => (shelvesOf.get(line.item + '|' + (batch || '')) || []).filter((shelf) => (line.shelf ? shelf === line.shelf : !stays || !shelf || shelf !== line.to_shelf)).map((shelf) => ({ batch, shelf })));
      for (const { batch } of from) {
        if (line.batch || !batch || most.has(batch)) continue;
        const there = shelvesOf.get(line.item + '|' + batch)!.reduce((sum, shelf) => sum + Math.max(free.get(placeOf(line.item, batch, shelf))!, 0), 0);
        most.set(batch, there - (wanted.get(batch) || 0));
      }
      for (const { batch, shelf } of from) {
        const place = placeOf(line.item, batch, shelf);
        const taken = Math.min(free.get(place)!, missing, most.get(batch) ?? Infinity);
        if (taken <= 0) continue;
        if (most.has(batch)) most.set(batch, most.get(batch)! - taken);
        parts.push({ batch, shelf, quantity: taken });
        free.set(place, free.get(place)! - taken);
        missing -= taken;
      }
      if (missing || !parts.length) left++;
      if (!parts.length) continue;
      if (missing) parts.push({ batch: line.batch || null, shelf: line.shelf || null, quantity: missing });
      // It says already where all of it lies: not on a shelf.
      if (parts.length === 1 && parts[0].batch === (line.batch || null) && parts[0].shelf === (line.shelf || null)) continue;
      filled++;
      const [first, ...further] = parts.map(({ batch, shelf, quantity }): Part => ({
        batch, shelf, shelf_place: walkTo(shelf), quantity: fromWhole(quantity), unit: items.get(line.item)!.base_unit, base_units_per_unit: 1, base_quantity: fromWhole(quantity),
      }));
      changed.push({ line, first });
      others.push({ line, parts: further });
    }
    // The new lines follow each other as the lines do that they were split off.
    const added: Record<string, unknown>[] = others.sort((a, b) => a.line.line_number - b.line.line_number).flatMap(({ line, parts }) =>
      parts.map((part) => ({ [field]: id, item: line.item, ...Object.fromEntries(keeps.map((name) => [name, line[name]])), line_number: ++last, ...part })));

    // Rule 10 for the lines there would be. Nothing is written yet but the status, which the refusal takes back.
    const total = lines.length + added.length;
    if (total > 500) throw { code: 'TOO_MANY_LINES', reason: hasShelves ? 'filled_shelves' : 'filled', params: { document, lines: String(total) } };

    // The line hook passes a line by only when its base quantity changes, and one that is taken from a single batch keeps it. Emptied
    // here in one write, such lines are passed by too: 500 of them took 24 seconds and take 8.
    const kept = changed.filter(({ line, first }) => line.base_units_per_unit === 1 && line.base_quantity === first.base_quantity);
    for (const some of inChunks(kept, 100))
      await Line.update({ base_units_per_unit: null, base_quantity: null }, { multi: true, where: { id: { $in: some.map(({ line }) => line.id) } } });
    for (const { line, first } of changed) await Line.update({ id: line.id, ...first });
    for (const some of inChunks(added, 100)) await Line.insert(some);
    if (added.length) await rowsOf(ctx, object).update({ id, last_line_number: last });
    return { outcome: left ? 'partly' : filled ? 'filled' : 'nothing', left };
  }, { require: true });
};

/** The button *Fill in Batches* of a movement. */
export const fillInMovement = (_input: unknown, ctx: ActionContext<'erp_stock_movement', unknown>) => fillIn(ctx, {
  object: 'erp_stock_movement',
  field: 'stock_movement',
  number: 'movement_number',
  date: 'movement_date',
  warehouse: 'from_warehouse',
  capability: 'erp_enter_stock',
  refuse: async (movement, _lines, asker) => {
    if (movement.movement_type === 'receipt') throw { code: 'NOTHING_TO_FILL' };
    await refuseHeld(asker, 'erp_stock_movement', movement, 'movement_number');
    // Whoever splits its lines changes it, and the hook of a line passes by what this writes.
    const values = changedBy(asker as Ctx & { user: { id: string } }, movement);
    if (values) await rowsOf(asker, 'erp_stock_movement').update({ id: movement.id, ...values });
  },
  kept: ['to_shelf'],
});

/** The same of a delivery. */
export const fillInDelivery = (_input: unknown, ctx: ActionContext<'erp_delivery', unknown>) => fillIn(ctx, {
  object: 'erp_delivery',
  field: 'delivery',
  number: 'delivery_number',
  date: 'delivery_date',
  warehouse: 'warehouse',
  capability: 'erp_enter_deliveries',
  // A delivery of services has no warehouse, and nothing on it needs a batch.
  refuse: ({ kind }, lines) => {
    if (kind !== 'delivery') throw { code: 'NOTHING_TO_FILL', reason: 'returned' };
    const nameless = lines.find((line) => !line.item);
    if (nameless) throw { code: 'ORDER_LINE_MISSING', params: { line: String(nameless.line_number) } };
  },
  refuseWithout: ({ warehouse, delivery_number }) => { if (!warehouse) throw { code: 'WAREHOUSE_MISSING', reason: 'filling', params: { document: delivery_number } }; },
  kept: ['order_line', 'sales_order', 'base_unit'],
});

/** The same of an issue of materials. */
export const fillInIssue = (_input: unknown, ctx: ActionContext<'erp_material_issue', unknown>) => fillIn(ctx, {
  object: 'erp_material_issue',
  field: 'material_issue',
  number: 'issue_number',
  date: 'issue_date',
  warehouse: 'warehouse',
  capability: 'erp_enter_issues',
  refuse: ({ kind }) => { if (kind !== 'issue') throw { code: 'NOTHING_TO_FILL' }; },
  kept: ['material', 'base_unit'],
});

/** The same of a conversion: rule 369 of docs/stages/07/design.md. What comes in gets its batch from Post, and whoever enters it says on which shelf it is put. */
export const fillInConversion = (_input: unknown, ctx: ActionContext<'erp_conversion', unknown>) => fillIn(ctx, {
  object: 'erp_conversion',
  field: 'conversion',
  number: 'conversion_number',
  date: 'conversion_date',
  warehouse: 'warehouse',
  capability: 'erp_enter_stock',
  leaving: ({ side }) => side === 'out',
  kept: ['side'],
});

/** The same of a return to a supplier, whose lines name their batch already: what comes back to them can lie on several shelves by now. */
export const fillInReturn = (_input: unknown, ctx: ActionContext<'erp_purchase_receipt', unknown>) => fillIn(ctx, {
  object: 'erp_purchase_receipt',
  field: 'purchase_receipt',
  number: 'receipt_number',
  date: 'receipt_date',
  warehouse: 'warehouse',
  capability: 'erp_enter_receipts',
  refuse: ({ kind }, lines) => {
    if (kind !== 'return') throw { code: 'NOTHING_TO_FILL', reason: 'received' };
    const nameless = lines.find((line) => !line.item);
    if (nameless) throw { code: 'ORDER_LINE_MISSING', params: { line: String(nameless.line_number) } };
  },
  refuseWithout: ({ warehouse, receipt_number }) => { if (!warehouse) throw { code: 'WAREHOUSE_MISSING', reason: 'filling', params: { document: receipt_number } }; },
  kept: ['order_line', 'purchase_order', 'base_unit', 'returned_line', 'replacement_wanted'],
});
