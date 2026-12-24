import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { refusals } from '../posting/refusals.js';

/**
 * Rules 8, 12 and 20: a count changed or deleted while someone posts it is either posted as changed or the change is refused,
 * *Counted At* is not later than now, the warehouse stays once something was counted in it, and what the system held is worked out again
 * for another *Counted At*.
 *
 * It writes to the count on condition that it is still a draft. That write waits for a posting under way, and because it is in one
 * transaction with the change, posting waits for the change. The write of an action passes: an action does this by itself.
 *
 * The line hook writes a new last line number for every line that joins. The `condition` spares those a sandbox. A person cannot skip
 * the hook that way: the number is read-only, and the platform takes it out of what a person writes before it evaluates the condition.
 */
export const KeepCountWithDraft = defineHook({
  name: 'erp_count_of_draft',
  label: 'A count changes only while it is a draft',
  object: 'erp_stock_count',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: P`previous == null || record.last_line_number == previous.last_line_number`,
  runAs: 'system', // the status is read-only for a person
  refusals: refusals('JUST_POSTED', 'DATE_IN_FUTURE', 'WAREHOUSE_STAYS'),
  body: {
    language: 'js',
    source: `
      const Count = ctx.api.object('erp_stock_count');
      const id = ctx.previous?.id;
      if (id && ctx.user && !ctx.session?.isSystem) {
        const drafts = await Count.update({ status: 'draft' }, { multi: true, where: { id, status: 'draft' } });
        if (drafts !== 1) throw { code: 'JUST_POSTED', params: { document: ctx.previous.count_number } };
      }
      if (ctx.event !== 'beforeDelete' && ctx.input.counted_at && Date.parse(ctx.input.counted_at) > Date.now())
        throw { code: 'DATE_IN_FUTURE', reason: 'counted_at' };
      if (ctx.event === 'beforeUpdate' && (ctx.input.warehouse !== undefined || ctx.input.counted_at !== undefined)) {
        // Read now, after the write above: whoever was entering a quantity, changing these or working out the differences has finished.
        const { warehouse, counted_at, count_number: document } = await Count.findOne({ where: { id } });
        const Line = ctx.api.object('erp_stock_count_line');
        if (ctx.input.warehouse !== undefined && ctx.input.warehouse !== warehouse && (await Line.findOne({ where: { stocktake: id, counted_quantity: { $ne: null } } })))
          throw { code: 'WAREHOUSE_STAYS', params: { document } };
        const moment = (value) => (value ? Date.parse(value) : null);
        if (ctx.input.counted_at !== undefined && moment(ctx.input.counted_at) !== moment(counted_at))
          await Line.update({ system_quantity: null }, { multi: true, where: { stocktake: id, system_quantity: { $ne: null } } });
      }
    `,
    capabilities: ['api.read', 'api.write'],
    // Somebody may be saving a hundred lines of the same count, for which this one waits.
    timeoutMs: 30_000,
  },
});
