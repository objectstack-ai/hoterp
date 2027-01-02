import type { AppRecord, HookContext } from '@objectstack/spec/data';
import { changedBy, refuseWaiting } from '../approvals/waiting.js';
import { isByPerson, type Saves } from '../context.js';
import { machineOfMovement } from '../maintenance/parts.js';
import { heldDocumentStays } from '../quality/held-line.js';
import { emptyShelves } from '../shelves/shelf-on-line.js';

/** What each type of movement has no use for. */
const UNUSED_FIELDS = {
  receipt: ['from_warehouse'],
  issue: ['to_warehouse'],
  transfer: ['reason', 'supplier', 'customer', 'party_document_number'],
} as const;
type Movement = AppRecord<'erp_stock_movement'>;
export type MovementAsIs = Pick<Movement, 'movement_type' | 'reason'>;
type Unused = (typeof UNUSED_FIELDS)[keyof typeof UNUSED_FIELDS][number] | 'equipment' | 'maintenance_job';

/**
 * The fields that a movement as it is has no use for: the hook empties them, and Post what two people left on a movement at once. Rule 173 adds the machine and the
 * maintenance job to those of its type, unless it is an issue for own use or a receipt of what was brought back.
 */
export const unusedOn = ({ movement_type: type, reason }: MovementAsIs): Unused[] => [
  ...(UNUSED_FIELDS[type!] || []),
  ...((type === 'issue' && reason === 'own_use') || (type === 'receipt' && reason === 'brought_back') ? [] : (['equipment', 'maintenance_job'] as const)),
];

/**
 * Rule 8 for the movement itself: a reason, date or warehouse changed while someone posts is either posted or refused (EX-01-50),
 * and a movement deleted while someone posts is either posted or gone.
 *
 * How it was measured, and the code that held: docs/stages/01/trials.md.
 *
 * It writes to the movement on condition that it is still a draft. That write waits for a posting under way, and because it is in one
 * transaction with the change, posting waits for the change. The write of an action passes: an action does this by itself.
 *
 * It also empties what the type of the movement has no use for, and what the form therefore no longer shows: a transfer that began as
 * a sale would keep the reason and the customer. And a receipt whose lines have a cost stays a receipt.
 */
/** *Screens* of docs/stages/07/design.md: when the goods go from or to another warehouse, the shelves of the lines are emptied. */
const shelvesOfOthers = async (ctx: HookContext<'erp_stock_movement', Saves>) => {
  if (ctx.event !== 'beforeUpdate' || !['movement_type', 'from_warehouse', 'to_warehouse'].some((field) => field in ctx.input)) return;
  const at = ({ movement_type, from_warehouse, to_warehouse }: Partial<Movement>) => ({ shelf: (movement_type === 'receipt' ? to_warehouse : from_warehouse) || null, to_shelf: (movement_type === 'transfer' && to_warehouse) || null });
  const [was, will] = [at(ctx.previous!), at({ ...ctx.previous!, ...ctx.input } as Movement)];
  await emptyShelves(ctx, 'erp_stock_movement_line', 'stock_movement', ctx.previous!.id, (['shelf', 'to_shelf'] as const).filter((field) => was[field] !== will[field]));
};

export const movementSaved = async (ctx: HookContext<'erp_stock_movement', Saves>) => {
  const id = ctx.previous?.id;
  if (id && isByPerson(ctx)) {
    const drafts = await ctx.api.object('erp_stock_movement').update({ status: 'draft' }, { multi: true, where: { id, status: 'draft' } });
    if (drafts !== 1) throw { code: 'JUST_POSTED', params: { document: ctx.previous!.movement_number } };
    if (ctx.event !== 'beforeDelete') {
      const now = (await ctx.api.object('erp_stock_movement').findOne({ where: { id } }))!;
      await refuseWaiting(ctx, 'erp_stock_movement', now, 'movement_number');
      Object.assign(ctx.input, changedBy(ctx, now));
    }
  }
  await heldDocumentStays(ctx, { object: 'erp_stock_movement_line', field: 'stock_movement', stays: ['movement_type', 'reason', 'from_warehouse'] });
  await shelvesOfOthers(ctx);
  // An action that writes the status alone changes nothing that a field could be unused for.
  if (ctx.event === 'beforeDelete' || !['movement_type', 'reason', 'equipment', 'maintenance_job'].some((field) => field in ctx.input)) return;
  const movement = { ...ctx.previous, ...ctx.input } as Movement;
  await machineOfMovement(ctx, movement);
  for (const field of unusedOn(movement)) if (movement[field] != null) ctx.input[field] = null;
  const type = ctx.input.movement_type;
  if (id && type && type !== 'receipt') {
    const [line] = await ctx.api.object('erp_stock_movement_line').find({ where: { stock_movement: id, unit_cost: { $ne: null } }, limit: 1 });
    if (line) throw { code: 'COST_NOT_ON_RECEIPT', params: { line: String(line.line_number) } };
  }
};
