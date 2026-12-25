import type { Ctx } from '../context.js';
import { take } from '../locks.js';

/**
 * How the bodies of this part take a row before they read what depends on it, by *Order of writes* of docs/stages/06-quality/design.md.
 * Read locks.ts, which says what `take` does, first.
 *
 * ⛔ **In this order: the source; its orders; inspections, then holds, each sorted by id; the balance rows, by the posting routine; then all else.** Whoever reverses
 * the receipt or the return begins with that row too, so a Finish and a reversal never see half of each other. What an inspection or a hold came from never changes,
 * so read it before anything is taken: an action finds it in `ctx.record`.
 */

export const takeInspection = (ctx: Ctx, id: string) => take(ctx, 'erp_inspection', id, 'status');

export const takeHold = (ctx: Ctx, id: string) => take(ctx, 'erp_hold', id, 'status');

/** What an inspection or a hold came with: a receipt or a customer's return. */
interface CameFrom {
  source_object?: string | null;
  source_record?: string | null;
}

/** The document that the goods of an inspection or a hold came with, or null: goods that were inspected or put aside by hand have none. */
export const takeSource = (ctx: Ctx, { source_object, source_record }: CameFrom) =>
  (source_record ? take(ctx, source_object as 'erp_purchase_receipt' | 'erp_delivery', source_record, 'status') : null);
