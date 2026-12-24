import { defineHook } from '@objectstack/spec/data';
import { refusals } from '../posting/refusals.js';

/** What each type of movement has no use for. This hook empties it, and Post what two people left on a movement at once. */
export const UNUSED_FIELDS = {
  receipt: ['from_warehouse'],
  issue: ['to_warehouse'],
  transfer: ['reason', 'supplier', 'customer', 'party_document_number'],
};

/**
 * Rule 8 for the movement itself: a reason, date or warehouse changed while someone posts is either posted or refused (EX-01-50),
 * and a movement deleted while someone posts is either posted or gone.
 *
 * How it was measured, and the body that held: docs/stages/01/trials.md.
 *
 * It writes to the movement on condition that it is still a draft. That write waits for a posting under way, and because it is in one
 * transaction with the change, posting waits for the change. The write of an action passes: an action does this by itself.
 *
 * It also empties what the type of the movement has no use for, and what the form therefore no longer shows: a transfer that began as
 * a sale would keep the reason and the customer. And a receipt whose lines have a cost stays a receipt.
 */
export const KeepMovementWithDraft = defineHook({
  name: 'erp_movement_of_draft',
  label: 'A movement changes only while it is a draft',
  object: 'erp_stock_movement',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  refusals: refusals('JUST_POSTED', 'COST_NOT_ON_RECEIPT'),
  runAs: 'system', // the status is read-only for a person
  body: {
    language: 'js',
    source: `
      const id = ctx.previous?.id;
      if (id && ctx.user && !ctx.session?.isSystem) {
        const drafts = await ctx.api.object('erp_stock_movement')
          .update({ status: 'draft' }, { multi: true, where: { id, status: 'draft' } });
        if (drafts !== 1) throw { code: 'JUST_POSTED', params: { document: ctx.previous.movement_number } };
      }
      const type = ctx.input?.movement_type;
      if (ctx.event === 'beforeDelete' || !type) return;
      for (const field of ${JSON.stringify(UNUSED_FIELDS)}[type] || []) if (ctx.input[field] != null || ctx.previous?.[field] != null) ctx.input[field] = null;
      if (id && type !== 'receipt') {
        const [line] = await ctx.api.object('erp_stock_movement_line').find({ where: { stock_movement: id, unit_cost: { $ne: null } }, limit: 1 });
        if (line) throw { code: 'COST_NOT_ON_RECEIPT', params: { line: String(line.line_number) } };
      }
    `,
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 5_000,
  },
});
