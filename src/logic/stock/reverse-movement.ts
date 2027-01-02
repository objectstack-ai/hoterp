import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { refuseHeld } from '../approvals/waiting.js';
import { callerMay } from '../context.js';
import { dayText } from '../days.js';
import { billedOnMovement } from '../money/sales-bills.js';
import type { AfterReverse } from '../correct/correcting.js';
import { pressedBy } from '../pressed.js';
import { endAllOf, giveBack } from '../quality/held.js';
import { byId, inChunks } from '../records.js';
import { NO_PLACE } from '../shelves/shelves.js';
import { CORRECTIONS, countAgainAnswer, createMissingBalances, postRows, refuseFuture, refuseInactive, type PostingRow } from './posting.js';
import { reversedAnswer } from './right-receipt.js';

/**
 * The button *Reverse* of a movement: rule 18. Everything the reversal takes back is read from the original's ledger rows and not from its lines, so that a unit which
 * holds something else by now changes nothing. The balance rows are there, because the original wrote them. Only the lock row of an item
 * with batches may be missing, when the original brought it in.
 */
export const reverseMovement = (input: { movement_date?: string }, ctx: ActionContext<'erp_stock_movement', unknown>) => takeBackMovement(input, ctx);
/** `after` is what *Correct* does then, in the same transaction. */
export const takeBackMovement = async (input: { movement_date?: string }, ctx: ActionContext<'erp_stock_movement', unknown>, after?: AfterReverse) => {
  pressedBy(ctx, 'erp_reverse_movement');
  const id = ctx.recordId!;
  const taken = { source_object: 'erp_stock_movement', source_record: id };
  const cameIn = await ctx.api.object('erp_stock_ledger').find({ where: { ...taken, $or: [{ batch: { $ne: null } }, { shelf: { $ne: null } }], quantity: { $gt: 0 } }, limit: 1000 });
  await createMissingBalances(ctx, cameIn.map((row) => ({ ...row, quantity: -row.quantity! }) as unknown as PostingRow));
  return ctx.api.transaction(async () => {
    const reversed = await ctx.api.object('erp_stock_movement').update({ status: 'reversed' }, { multi: true, where: { id, status: 'posted' } });
    const original = await ctx.api.object('erp_stock_movement').findOne({ where: { id } });
    if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
    const { movement_type } = original;
    // A transfer has none.
    const reason = original.reason!;
    const document = original.movement_number!;
    if (reversed !== 1)
      throw { code: original.status === 'reversal' ? 'IS_A_REVERSAL' : original.status === 'draft' ? 'NOT_POSTED' : 'ALREADY_REVERSED', params: { document } };
    await refuseHeld(ctx, 'erp_stock_movement', original, 'movement_number');
    // Rule 214. Who may post corrections does not matter for these: the decision about the goods was the right to it.
    const again = await giveBack(ctx, 'erp_stock_movement_line', { stock_movement: id }, id);
    if (CORRECTIONS[reason] && !again.size && !callerMay(ctx, 'erp_post_correction'))
      throw { code: 'REASON_NOT_ALLOWED', reason: 'reversing' };

    const today = dayText(original.today);
    const document_date = dayText(original.movement_date);
    const date = input.movement_date || today;
    if (date < document_date) throw { code: 'REVERSED_TOO_EARLY', params: { document, document_date } };
    refuseFuture(date, today);
    await billedOnMovement(ctx, original, { date, today, document });

    const transfer = movement_type === 'transfer';
    const from_warehouse = transfer ? original.to_warehouse : original.from_warehouse;
    const to_warehouse = transfer ? original.from_warehouse : original.to_warehouse;
    refuseInactive(await byId(ctx, 'erp_warehouse', [from_warehouse, to_warehouse]), 'reversing');

    const endedOf = ['purchase', 'returned_by_customer'].includes(reason) ? await endAllOf(ctx, id, document, reason === 'purchase' ? 'movement' : 'customer_movement') : () => ({});
    // At most 500 lines, and two rows for each line of a transfer.
    const posted = await ctx.api.object('erp_stock_ledger').find({
      where: taken, orderBy: [{ field: 'source_line_number', order: 'asc' }], limit: 1000,
    });
    const rows = posted.map((row) => ({
      item: row.item, warehouse: row.warehouse, batch: row.batch, shelf: again.has(row.source_line) ? again.get(row.source_line) : row.shelf, quantity: -row.quantity, unit: row.unit, date, reason: row.reason,
      ...(again.has(row.source_line) ? { held: -row.quantity } : endedOf(row.source_line)),
      reverses: { id: row.id, posted_at: row.posted_at },
    })) as PostingRow[]; // their `source` is written with the reversal
    // The reversal is written after the balances, which take most of the time: from its number on, nobody else can save a new movement until
    // this transaction ends.
    let reversal!: AppRecord<'erp_stock_movement'>;
    // Shelf for shelf: a transfer goes back from where it had put the goods. For the prints each line gets the place too.
    const shelfOf = new Map(rows.map((row, i) => [posted[i].source_line_number + (row.quantity > 0 && transfer ? ' to' : ''), row.shelf || null]));
    const shelves = await byId(ctx, 'erp_shelf', [...shelfOf.values()], ['place']);
    const shelvesOf = (line: number) => {
      const shelf = shelfOf.get(String(line)) ?? null;
      return { shelf, shelf_place: shelf ? shelves.get(shelf)!.place : NO_PLACE, to_shelf: shelfOf.get(line + ' to') ?? null };
    };
    const write = async () => {
      const lines = [...new Map(posted.map((row) => [row.source_line_number, row])).values()];
      reversal = await ctx.api.object('erp_stock_movement').insert({
        status: 'reversal', reverses: id, movement_type, reason, movement_date: date, from_warehouse, to_warehouse,
        supplier: original.supplier, customer: original.customer, party_document_number: original.party_document_number, note: original.note,
        last_line_number: lines[lines.length - 1].source_line_number,
      });
      const lineIds = new Map<number, string>();
      for (const some of inChunks(lines, 100)) {
        const saved = await ctx.api.object('erp_stock_movement_line').insert(some.map(({ source_line_number, item, batch, quantity, unit }) => ({
          stock_movement: reversal.id, line_number: source_line_number, item, batch, unit,
          quantity: Math.abs(quantity), base_units_per_unit: 1, base_quantity: Math.abs(quantity), ...shelvesOf(source_line_number!),
        })));
        for (const line of saved) lineIds.set(line.line_number!, line.id);
      }
      rows.forEach((row, i) => {
        const line_number = posted[i].source_line_number;
        row.source = { object: 'erp_stock_movement', record: reversal.id, line: lineIds.get(line_number!)!, line_number: line_number!, document_number: reversal.movement_number! };
      });
    };
    const overtaken = await postRows(ctx, { today, date, rows, check: write, atPosting: async (posted_at) => { await ctx.api.object('erp_stock_movement').update({ id: reversal.id, posted_at }); } });
    // Goods that were sold or bought without an order are not to bill any more. In one statement.
    await ctx.api.object('erp_stock_movement_line').update({ to_bill_quantity: 0 }, { multi: true, where: { stock_movement: id, to_bill_quantity: { $gt: 0 } } });
    // Nor is what a supplier billed of them here any more (rule 70).
    if (original.reason === 'purchase' && original.supplier)
      for (const line of await ctx.api.object('erp_stock_movement_line').find({ where: { stock_movement: id, billed_quantity: { $gt: 0 } }, orderBy: [{ field: 'id', order: 'asc' }], limit: 500 }))
        await ctx.api.object('erp_stock_movement_line').update({ not_here_quantity: line.billed_quantity }, { where: { id: line.id } });
    const again_counted = await countAgainAnswer(ctx, overtaken);
    const said = await reversedAnswer(ctx, movement_type === 'receipt' ? { ...taken, day: document_date } : null, again_counted);
    if (after) return after({ original, lines: await linesOf(ctx, id), date, today, reversal: reversal.movement_number!, ...said });
    return { id: reversal.id, movement_number: reversal.movement_number, ...said };
  }, { require: true });
};

const linesOf = (ctx: ActionContext<'erp_stock_movement', unknown>, id: string) =>
  ctx.api.object('erp_stock_movement_line').find({ where: { stock_movement: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 500 });
