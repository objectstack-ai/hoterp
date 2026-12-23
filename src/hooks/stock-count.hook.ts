import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { refusals } from '../posting/refusals.js';

/**
 * Rules 8 and 12: a count changed or deleted while someone posts it is either posted as changed or the change is refused, and
 * *Counted At* is not later than now.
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
  refusals: refusals('JUST_POSTED', 'DATE_IN_FUTURE'),
  body: {
    language: 'js',
    source: `
      const id = ctx.previous?.id;
      if (id && ctx.user && !ctx.session?.isSystem) {
        const drafts = await ctx.api.object('erp_stock_count').update({ status: 'draft' }, { multi: true, where: { id, status: 'draft' } });
        if (drafts !== 1) throw { code: 'JUST_POSTED', params: { document: ctx.previous.count_number } };
      }
      if (ctx.event !== 'beforeDelete' && ctx.input.counted_at && Date.parse(ctx.input.counted_at) > Date.now())
        throw { code: 'DATE_IN_FUTURE', reason: 'counted_at' };
    `,
    capabilities: ['api.read', 'api.write'],
    // Somebody may be saving a hundred lines of the same count, for which this one waits.
    timeoutMs: 30_000,
  },
});
