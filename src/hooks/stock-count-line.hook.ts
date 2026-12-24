import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { refusals } from '../posting/refusals.js';

/**
 * Rules 8, 19 and 20. A line's change writes to its count, on condition that the count is still a draft, in one transaction with the
 * line, so that a count and the ledger never differ when a line is changed while someone posts.
 *
 * - The line is numbered as a movement line is: a new line gets the number after the count's `last_line_number`.
 * - A line stays on its count. On another one its quantity would count for another warehouse or another time.
 * - The moment of counting is when the quantity is first saved. A corrected quantity keeps the moment, and so does a corrected item or
 *   batch; an emptied quantity loses it, and the next one takes a new moment.
 * - What the system held, once Work Out Differences has written it, belongs to that moment and that item and batch, and goes with them.
 *   It may have been written while this change waited for the count, after the platform read `previous`, so the line is read again.
 * - The platform works a stored formula out from `previous` and from what is written (objectstack#44638). So the hook always writes the two
 *   formulas of the line, the difference and `batch_key`, and everything they read.
 * - A barcode is looked up without the spaces around it, among the items and then their other units, sets the item, and is emptied. The
 *   line stays in the base unit. As on a movement line, a barcode of another item than the one that is entered with it is refused.
 * - A service is refused, because it is never in stock (rule 50).
 * - An item and batch is on a count once. The write to the count makes two people who add the same one wait for each other.
 *
 * Load Stock, Post and Work Out Differences write lines without this hook, which saves a sandbox of 30 ms for each: they set what its
 * `condition` looks for, the line's number and what the system held. A person cannot: both are read-only, and the platform takes them out of what a person
 * writes before it evaluates the condition.
 */
export const KeepCountingMoment = defineHook({
  name: 'erp_counting_moment',
  label: 'The moment of counting is when the quantity is first saved',
  object: 'erp_stock_count_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: P`previous == null ? (record.line_number == null || (record.counted_quantity != null && record.counted_on == null)) : record.system_quantity == previous.system_quantity`,
  runAs: 'system', // the status of the count is read-only for a person
  refusals: refusals('JUST_POSTED', 'LINE_STAYS', 'DOCUMENT_BUSY', 'LINE_WITHOUT_DOCUMENT', 'ITEM_MISSING', 'BARCODE_UNKNOWN', 'BARCODE_CONTRADICTS', 'ITEM_ALREADY_COUNTED', 'SERVICE_NOT_IN_STOCK'),
  body: {
    language: 'js',
    source: `
      const Count = ctx.api.object('erp_stock_count');
      let previous = ctx.previous;
      let line = { ...previous, ...ctx.input };
      const byPerson = ctx.user && !ctx.session?.isSystem;
      const id = line.stocktake;
      if (ctx.previous && id !== ctx.previous.stocktake) throw { code: 'LINE_STAYS' };
      for (let tries = 1; id && (!ctx.previous || byPerson); tries++) {
        const count = await Count.findOne({ where: { id } });
        if (!count) break; // the platform refuses a line without a count or of one that does not exist
        const { status, last_line_number, count_number: document } = count;
        if (byPerson && status !== 'draft') throw { code: 'JUST_POSTED', params: { document } };
        const last = (last_line_number || 0) + (ctx.previous ? 0 : 1);
        if ((await Count.update({ last_line_number: last }, { multi: true, where: { id, status, last_line_number } })) === 1) {
          if (!ctx.previous) ctx.input.line_number = line.line_number = last;
          break;
        }
        // Someone else was faster: they posted the count or added a line.
        if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document } };
      }
      if (ctx.event === 'beforeDelete') return;
      if (!id) throw { code: 'LINE_WITHOUT_DOCUMENT', reason: 'count' };
      if (previous) {
        previous = (await ctx.api.object('erp_stock_count_line').findOne({ where: { id: previous.id } })) || previous;
        line = { ...previous, ...ctx.input };
      }

      if (line.counted_quantity == null) ctx.input.counted_on = null;
      else if (!line.counted_on) ctx.input.counted_on = new Date().toISOString();

      const params = { line: String(line.line_number) };
      const barcode = (line.scanned_barcode || '').trim();
      if (line.scanned_barcode) ctx.input.scanned_barcode = null;
      if (barcode) {
        const where = { barcode };
        const Item = ctx.api.object('erp_item');
        const item = await Item.findOne({ where });
        const unit = item ? null : await ctx.api.object('erp_item_unit').findOne({ where });
        if (!item && !unit) throw { code: 'BARCODE_UNKNOWN', params: { ...params, barcode } };
        const found = item ? item.id : unit.item;
        if (line.item && line.item !== previous?.item && line.item !== found) {
          const named = await Item.findOne({ where: { id: line.item } });
          if (!named) return; // the platform refuses a line of an item that does not exist
          const { code } = item || (await Item.findOne({ where: { id: found } }));
          throw { code: 'BARCODE_CONTRADICTS', reason: 'item', params: { ...params, barcode, item: code, named_item: named.code } };
        }
        line.item = ctx.input.item = found;
      }
      if (!line.item) throw { code: 'ITEM_MISSING', params };
      const same = previous && ['item', 'batch'].every((field) => (line[field] || null) === (previous[field] || null));
      if (previous) {
        ctx.input.system_quantity = same && line.counted_quantity != null ? previous.system_quantity : null;
        // The platform replaces the two empty ones by what they are.
        const { counted_quantity = null, batch = null } = line;
        Object.assign(ctx.input, { counted_quantity, batch, difference: null, batch_key: null });
      }
      if (same) return;
      const item = await ctx.api.object('erp_item').findOne({ where: { id: line.item } });
      if (item?.kind === 'service') throw { code: 'SERVICE_NOT_IN_STOCK', reason: 'line', params: { ...params, item: item.code } };
      if (!id) return;
      const others = await ctx.api.object('erp_stock_count_line').find({ where: { stocktake: line.stocktake, item: line.item, batch_key: line.batch || '-' }, limit: 2 });
      const other = others.find(({ id }) => id !== ctx.previous?.id);
      if (!other) return;
      const batch = line.batch && (await ctx.api.object('erp_batch').findOne({ where: { id: line.batch } }));
      const twice = { line: String(other.line_number), item: item.code };
      throw { code: 'ITEM_ALREADY_COUNTED', ...(batch ? { reason: 'batch', params: { ...twice, batch: batch.batch_number } } : { params: twice }) };
    `,
    capabilities: ['api.read', 'api.write'],
    // Somebody may be saving a hundred lines of the same count, for which this one waits.
    timeoutMs: 30_000,
  },
});
