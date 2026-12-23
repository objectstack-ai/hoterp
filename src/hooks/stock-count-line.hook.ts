import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { refusals } from '../posting/refusals.js';

/**
 * Rules 8, 19 and 20. A line's change writes to its count, on condition that the count is still a draft, in one transaction with the
 * line, so that a count and the ledger never differ when a line is changed while someone posts.
 *
 * - The line is numbered as a movement line is: a line that joins a count gets the number after the count's `last_line_number`.
 * - The moment of counting is when the quantity is first saved. A corrected quantity keeps the moment, and so does a corrected item or
 *   batch; an emptied quantity loses it, and the next one takes a new moment.
 * - A barcode is looked up among the items and then their other units, sets the item, and is emptied. The line stays in the base unit.
 * - An item and batch is on a count once. The write to the count makes two people who add the same one wait for each other.
 *
 * Load Stock and Post write lines without this hook, which saves a sandbox of 30 ms for each: they set what its `condition` looks for,
 * the line's number and what the system held. A person cannot: both are read-only, and the platform takes them out of what a person
 * writes before it evaluates the condition.
 */
export const KeepCountingMoment = defineHook({
  name: 'erp_counting_moment',
  label: 'The moment of counting is when the quantity is first saved',
  object: 'erp_stock_count_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: P`previous == null ? (record.line_number == null || (record.counted_quantity != null && record.counted_on == null)) : record.system_quantity == previous.system_quantity`,
  runAs: 'system', // the status of the count is read-only for a person
  refusals: refusals('JUST_POSTED', 'DOCUMENT_BUSY', 'ITEM_MISSING', 'BARCODE_UNKNOWN', 'ITEM_ALREADY_COUNTED'),
  body: {
    language: 'js',
    source: `
      const Count = ctx.api.object('erp_stock_count');
      const line = { ...ctx.previous, ...ctx.input };
      const byPerson = ctx.user && !ctx.session?.isSystem;
      // In the order of their ids: lines moved both ways between two counts would block each other.
      for (const id of [...new Set([line.stocktake, ctx.previous?.stocktake].filter(Boolean))].sort()) {
        const joins = ctx.event !== 'beforeDelete' && id === line.stocktake && id !== ctx.previous?.stocktake;
        if (!joins && !byPerson) continue;
        for (let tries = 1; ; tries++) {
          const count = await Count.findOne({ where: { id } });
          if (!count) break; // the platform refuses a line of a count that does not exist
          const { status, last_line_number, count_number: document } = count;
          if (byPerson && status !== 'draft') throw { code: 'JUST_POSTED', params: { document } };
          const last = (last_line_number || 0) + (joins ? 1 : 0);
          if ((await Count.update({ last_line_number: last }, { multi: true, where: { id, status, last_line_number } })) === 1) {
            if (joins) ctx.input.line_number = line.line_number = last;
            break;
          }
          // Someone else was faster: they posted the count or added a line.
          if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document } };
        }
      }
      if (ctx.event === 'beforeDelete') return;

      if (line.counted_quantity == null) ctx.input.counted_on = null;
      else if (!line.counted_on) ctx.input.counted_on = new Date().toISOString();

      const params = { line: String(line.line_number) };
      if (line.barcode) {
        const where = { barcode: line.barcode };
        const item = await ctx.api.object('erp_item').findOne({ where });
        const unit = item ? null : await ctx.api.object('erp_item_unit').findOne({ where });
        if (!item && !unit) throw { code: 'BARCODE_UNKNOWN', params: { ...params, barcode: line.barcode } };
        line.item = ctx.input.item = item ? item.id : unit.item;
        ctx.input.barcode = null;
      }
      if (!line.item) throw { code: 'ITEM_MISSING', params };
      const same = ['stocktake', 'item', 'batch'].every((field) => (line[field] || null) === (ctx.previous?.[field] || null));
      if (same) return;
      const others = await ctx.api.object('erp_stock_count_line').find({ where: { stocktake: line.stocktake, item: line.item, batch_key: line.batch || '-' }, limit: 2 });
      const other = others.find(({ id }) => id !== ctx.previous?.id);
      if (!other) return;
      const item = await ctx.api.object('erp_item').findOne({ where: { id: line.item } });
      const batch = line.batch && (await ctx.api.object('erp_batch').findOne({ where: { id: line.batch } }));
      const twice = { line: String(other.line_number), item: item.code };
      throw { code: 'ITEM_ALREADY_COUNTED', ...(batch ? { reason: 'batch', params: { ...twice, batch: batch.batch_number } } : { params: twice }) };
    `,
    capabilities: ['api.read', 'api.write'],
    // Somebody may be saving a hundred lines of the same count, for which this one waits.
    timeoutMs: 30_000,
  },
});
