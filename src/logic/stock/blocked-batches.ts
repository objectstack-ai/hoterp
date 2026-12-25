import type { ActionContext } from '@objectstack/spec/ui';
import type { Ctx } from '../context.js';
import { dayOf } from '../days.js';
import { pressedBy } from '../pressed.js';
import { inDecimals } from '../quantities.js';
import { byId } from '../records.js';
import { lockBatch } from './posting.js';

/** Somebody else was faster. */
const refuse = async (ctx: Ctx, id: string, code: string) => {
  const batch = await ctx.api.object('erp_batch').findOne({ where: { id } });
  if (!batch) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { code: item } = (await ctx.api.object('erp_item').findOne({ where: { id: batch.item } }))!;
  throw { code, params: { batch: batch.batch_number, item, ...(batch.blocked_because ? { why: batch.blocked_because } : {}) } };
};

/**
 * The button *Block Batch*. The batch first and then every balance row of it (*Order of writes*). So this waits for the postings that hold one, which had the batch before it was blocked, and each
 * that comes after them reads the batch again when it holds the balance, and is refused.
 */
export const blockBatch = async (input: { why?: string }, ctx: ActionContext<'erp_batch', unknown>) => {
  pressedBy(ctx, 'erp_decide_on_held_goods');
  const id = ctx.recordId!;
  const why = String(input.why ?? '').trim();
  if (!why || why.length > 1000) throw { code: 'BLOCKING_NEEDS_REASON', ...(why ? { reason: 'too_long' } : {}) };
  return ctx.api.transaction(async () => {
    const blocked = await ctx.api.object('erp_batch').update(
      { blocked_since: new Date().toISOString(), blocked_because: why, blocked_by: ctx.user!.id }, { multi: true, where: { id, blocked_since: null } },
    );
    if (blocked !== 1) await refuse(ctx, id, 'BATCH_ALREADY_BLOCKED');
    const there = (await lockBatch(ctx, id, dayOf(ctx, new Date()))).filter(({ on_hand }) => on_hand > 0);
    if (!there.length) return { outcome: 'nothing_on_hand' };
    const { item } = (await ctx.api.object('erp_batch').findOne({ where: { id }, fields: ['id', 'item'] }))!;
    const decimals = Number((await ctx.api.object('erp_item').findOne({ where: { id: item } }))!.decimals);
    const warehouses = await byId(ctx, 'erp_warehouse', there.map(({ warehouse }) => warehouse), ['code']);
    const rows = there.map(({ warehouse, on_hand }) => ({ code: warehouses.get(warehouse)!.code, on_hand })).sort((a, b) => (a.code < b.code ? -1 : 1));
    return { on_hand: rows.map(({ code, on_hand }) => inDecimals(on_hand, decimals) + ' @ ' + code).join(', ') };
  }, { require: true });
};

/** The button *Unblock Batch*. What waits or is held of the batch stays so. */
export const unblockBatch = async (_input: unknown, ctx: ActionContext<'erp_batch', unknown>) => {
  pressedBy(ctx, 'erp_decide_on_held_goods');
  const id = ctx.recordId!;
  const unblocked = await ctx.api.object('erp_batch').update({ blocked_since: null, blocked_because: null, blocked_by: null }, { multi: true, where: { id, blocked_since: { $ne: null } } });
  if (unblocked !== 1) await refuse(ctx, id, 'BATCH_NOT_BLOCKED');
};
