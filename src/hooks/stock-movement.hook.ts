import { defineHook } from '@objectstack/spec/data';
import { machineOfMovement } from '../maintenance/parts.js';
import { refusals } from '../posting/refusals.js';
import { heldDocumentStays } from '../quality/held-line.js';

/** What each type of movement has no use for. This hook empties it, and Post what two people left on a movement at once. */
export const UNUSED_FIELDS = {
  receipt: ['from_warehouse'],
  issue: ['to_warehouse'],
  transfer: ['reason', 'supplier', 'customer', 'party_document_number'],
};

/**
 * `unusedOn(movement)`: the fields that a movement as it is has no use for. Rule 173 adds the machine and the maintenance job to those of its type, unless it is an
 * issue for own use or a receipt of what was brought back. The source text goes into this hook and into Post, because a body cannot import.
 */
export const UNUSED_ON = `
const unusedOn = ({ movement_type: type, reason }) => [
  ...(${JSON.stringify(UNUSED_FIELDS)}[type] || []),
  ...((type === 'issue' && reason === 'own_use') || (type === 'receipt' && reason === 'brought_back') ? [] : ['equipment', 'maintenance_job']),
];
`;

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
 *
 * ⛔ The machine of a movement that names a job is `machineOfMovement`, in src/maintenance/parts.ts, which card 6 of stage 6E-1 writes.
 */
export const KeepMovementWithDraft = defineHook({
  name: 'erp_movement_of_draft',
  label: 'A movement changes only while it is a draft',
  object: 'erp_stock_movement',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  refusals: refusals('JUST_POSTED', 'COST_NOT_ON_RECEIPT', 'HELD_LINE_STAYS'),
  runAs: 'system', // the status is read-only for a person
  body: {
    language: 'js',
    source: `${UNUSED_ON}
      const id = ctx.previous?.id;
      if (id && ctx.user && !ctx.session?.isSystem) {
        const drafts = await ctx.api.object('erp_stock_movement')
          .update({ status: 'draft' }, { multi: true, where: { id, status: 'draft' } });
        if (drafts !== 1) throw { code: 'JUST_POSTED', params: { document: ctx.previous.movement_number } };
      }
${heldDocumentStays({ object: 'erp_stock_movement_line', field: 'stock_movement', stays: ['movement_type', 'reason', 'from_warehouse'] })}
      // An action that writes the status alone changes nothing that a field could be unused for.
      if (ctx.event === 'beforeDelete' || !['movement_type', 'reason', 'equipment', 'maintenance_job'].some((field) => field in ctx.input)) return;
      const movement = { ...ctx.previous, ...ctx.input };
      ${machineOfMovement}
      for (const field of unusedOn(movement)) if (movement[field] != null) ctx.input[field] = null;
      const type = ctx.input.movement_type;
      if (id && type && type !== 'receipt') {
        const [line] = await ctx.api.object('erp_stock_movement_line').find({ where: { stock_movement: id, unit_cost: { $ne: null } }, limit: 1 });
        if (line) throw { code: 'COST_NOT_ON_RECEIPT', params: { line: String(line.line_number) } };
      }
    `,
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 5_000,
  },
});
