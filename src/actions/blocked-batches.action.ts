import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';

// Rule 215 of docs/stages/06-quality/design.md. The two buttons are the quality manager's alone, and so is the capability to decide on held goods.

/** An action body has the system's rights. So it checks for the caller that they may see the batch, which the platform read as the caller for `ctx.record`, and what they may do. */
const PRESSED = `
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!callerMay('erp_decide_on_held_goods')) throw { code: 'NOT_ALLOWED' };
const id = ctx.recordId;
const Batch = ctx.api.object('erp_batch');
/** Somebody else was faster. */
const refuse = async (code) => {
  const batch = await Batch.findOne({ where: { id } });
  if (!batch) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { code: item } = await ctx.api.object('erp_item').findOne({ where: { id: batch.item } });
  throw { code, params: { batch: batch.batch_number, item, ...(batch.blocked_because ? { why: batch.blocked_because } : {}) } };
};
`;

/**
 * The batch first and then every balance row of it (*Order of writes*). So this waits for the postings that hold one, which had the batch before it was blocked, and each
 * that comes after them reads the batch again when it holds the balance, and is refused.
 */
const BLOCK = `${PRESSED}
const why = String(input.why ?? '').trim();
if (!why || why.length > 1000) throw { code: 'BLOCKING_NEEDS_REASON', ...(why ? { reason: 'too_long' } : {}) };
return ctx.api.transaction(async () => {
  const blocked = await Batch.update(
    { blocked_since: new Date().toISOString(), blocked_because: why, blocked_by: ctx.user.id }, { multi: true, where: { id, blocked_since: null } },
  );
  if (blocked !== 1) await refuse('BATCH_ALREADY_BLOCKED');
  const there = (await lockBatch(id, dayOf(new Date()))).filter(({ on_hand }) => on_hand > 0);
  if (!there.length) return { outcome: 'nothing_on_hand' };
  const { item } = await Batch.findOne({ where: { id }, fields: ['id', 'item'] });
  const decimals = Number((await ctx.api.object('erp_item').findOne({ where: { id: item } })).decimals);
  const warehouses = await byId('erp_warehouse', there.map(({ warehouse }) => warehouse), ['code']);
  const rows = there.map(({ warehouse, on_hand }) => ({ code: warehouses.get(warehouse).code, on_hand })).sort((a, b) => (a.code < b.code ? -1 : 1));
  return { on_hand: rows.map(({ code, on_hand }) => inDecimals(on_hand, decimals) + ' @ ' + code).join(', ') };
}, { require: true });
`;

/** What waits or is held of the batch stays so. */
const UNBLOCK = `${PRESSED}
const unblocked = await Batch.update({ blocked_since: null, blocked_because: null, blocked_by: null }, { multi: true, where: { id, blocked_since: { $ne: null } } });
if (unblocked !== 1) await refuse('BATCH_NOT_BLOCKED');
`;

export const BlockBatch = defineAction({
  name: 'erp_block_batch',
  label: 'Block Batch',
  objectName: 'erp_batch',
  icon: 'ban',
  type: 'script',
  variant: 'danger',
  locations: ['record'],
  requiredPermissions: ['erp_decide_on_held_goods'],
  visible: P`!has(record.blocked_since) || record.blocked_since == null`,
  description: 'Nobody can use anything of it in any warehouse, also what comes in later. It can still be scrapped, or returned to the supplier.',
  submitText: 'Block',
  params: [{ name: 'why', label: 'Why', type: 'textarea', required: true, helpText: 'Whoever is refused goods of this batch reads it.' }],
  successMessage: 'Batch {{ record.batch_number }} is blocked. On hand: {{ result.on_hand }}. Where Did It Go shows what has already been used or sold.',
  outcomeMessages: { nothing_on_hand: 'Batch {{ record.batch_number }} is blocked. Nothing of it is on hand. Where Did It Go shows what has already been used or sold.' },
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'BLOCKING_NEEDS_REASON', 'BATCH_ALREADY_BLOCKED', ...POSTING_REFUSALS),
  body: postingBody(BLOCK),
});

export const UnblockBatch = defineAction({
  name: 'erp_unblock_batch',
  label: 'Unblock Batch',
  objectName: 'erp_batch',
  icon: 'circle-check',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_decide_on_held_goods'],
  visible: P`has(record.blocked_since) && record.blocked_since != null`,
  confirmText: 'Unblock {{ record.batch_number }}? What of it waits for inspection or is held stays so.',
  successMessage: 'Batch {{ record.batch_number }} can be used again.',
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'BATCH_NOT_BLOCKED', ...POSTING_REFUSALS),
  body: postingBody(UNBLOCK),
});
