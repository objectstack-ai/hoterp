import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { dayText } from '../days.js';
import { pressedBy } from '../pressed.js';
import { byId, inChunks } from '../records.js';
import { NO_PLACE } from '../shelves/shelves.js';
import { countAgainAnswer, createMissingBalances, postRows, refuseFuture, refuseInactive, type PostingRow } from '../stock/posting.js';

/**
 * The button *Reverse* of a conversion: rule 370 of docs/stages/07/design.md, as a stock movement is reversed (reverse-movement.ts). The opposite of its ledger rows is posted, all or nothing, so it is refused
 * when something that came in is gone, reserved, waiting or held. Its lines keep their side and their number.
 */
export const reverseConversion = async (input: { conversion_date?: string }, ctx: ActionContext<'erp_conversion', unknown>) => {
  pressedBy(ctx, 'erp_reverse_movement');
  const id = ctx.recordId!;
  const Conversions = ctx.api.object('erp_conversion');
  const taken = { source_object: 'erp_conversion', source_record: id };
  const cameIn = await ctx.api.object('erp_stock_ledger').find({ where: { ...taken, $or: [{ batch: { $ne: null } }, { shelf: { $ne: null } }], quantity: { $gt: 0 } }, limit: 500 });
  await createMissingBalances(ctx, cameIn.map((row) => ({ ...row, quantity: -row.quantity! }) as unknown as PostingRow));
  return ctx.api.transaction(async () => {
    const reversed = await Conversions.update({ status: 'reversed' }, { multi: true, where: { id, status: 'posted' } });
    const original = await Conversions.findOne({ where: { id } });
    if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
    const document = original.conversion_number!;
    if (reversed !== 1)
      throw original.status === 'reversal' ? { code: 'IS_A_REVERSAL', reason: 'conversion', params: { document } } : { code: original.status === 'draft' ? 'NOT_POSTED' : 'ALREADY_REVERSED', params: { document } };
    const [today, document_date] = [dayText(original.today), dayText(original.conversion_date)];
    const date = input.conversion_date || today;
    if (date < document_date) throw { code: 'REVERSED_TOO_EARLY', params: { document, document_date } };
    refuseFuture(date, today);
    refuseInactive(await byId(ctx, 'erp_warehouse', [original.warehouse]), 'reversing');

    const posted = await ctx.api.object('erp_stock_ledger').find({ where: taken, orderBy: [{ field: 'source_line_number', order: 'asc' }], limit: 500 });
    const lines = await byId(ctx, 'erp_conversion_line', posted.map((row) => row.source_line));
    const rows = posted.map((row) => ({
      item: row.item, warehouse: row.warehouse, batch: row.batch, shelf: row.shelf, quantity: -row.quantity, unit: row.unit, date, reason: row.reason, reverses: { id: row.id, posted_at: row.posted_at },
    })) as PostingRow[]; // their `source` is written with the reversal
    const shelves = await byId(ctx, 'erp_shelf', posted.map(({ shelf }) => shelf), ['place']);
    let reversal!: AppRecord<'erp_conversion'>;
    const write = async () => {
      const { warehouse, share_by, compare_in, note, items_out, items_in } = original;
      reversal = await Conversions.insert({ status: 'reversal', reverses: id, conversion_date: date, warehouse, share_by, compare_in, note, items_out, items_in, last_line_number: posted[posted.length - 1].source_line_number });
      const lineIds = new Map<number, string>();
      for (const some of inChunks(posted, 100)) {
        const saved = await ctx.api.object('erp_conversion_line').insert(some.map(({ source_line, source_line_number, item, batch, shelf, quantity, unit }) => {
          const base_quantity = Math.abs(quantity);
          return { conversion: reversal.id, line_number: source_line_number, side: quantity < 0 ? 'out' as const : 'in' as const, item, batch, shelf, shelf_place: shelf ? shelves.get(shelf)!.place : NO_PLACE, unit, quantity: base_quantity, base_units_per_unit: 1, base_quantity, share: lines.get(source_line)?.share };
        }));
        for (const line of saved) lineIds.set(line.line_number!, line.id);
      }
      rows.forEach((row, i) => {
        const line_number = posted[i].source_line_number!;
        row.source = { object: 'erp_conversion', record: reversal.id, line: lineIds.get(line_number)!, line_number, document_number: reversal.conversion_number! };
      });
    };
    const overtaken = await postRows(ctx, { today, date, rows, check: write, atPosting: async (posted_at) => { await Conversions.update({ id: reversal.id, posted_at }); } });
    return { id: reversal.id, conversion_number: reversal.conversion_number, ...(await countAgainAnswer(ctx, overtaken)) };
  }, { require: true });
};
