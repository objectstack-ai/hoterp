import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { counted } from '../amounts.js';
import { callerMay } from '../context.js';
import { dayText } from '../days.js';
import { refuseUnseen } from '../pressed.js';
import { holdBatches } from '../production/report-plan.js';
import { whole } from '../quantities.js';
import { byId } from '../records.js';
import { checkShelvesOfLines } from '../shelves/shelf-on-line.js';
import { checkLines, linesToPost, type CheckedLine, type LineToCheck } from '../stock/lines.js';
import { countAgainAnswer, createMissingBalances, postRows, refuseFuture, refuseInactive, type PostingRow } from '../stock/posting.js';
import { batchKey, dateBatches, earliestExpiry, findBatches, makeBatches, wantedOf } from './batches.js';
import { codesOf, lossOf } from './loss.js';
import { keepConverted } from './pairs.js';

type Line = AppRecord<'erp_conversion_line'> & LineToCheck;
type Checked = CheckedLine<Line>;

/** Rule 363: how the cost is shared has to be said when more than one item comes in, and each way needs something of the lines. */
const checkShares = (document: string, share_by: string | null, came: Checked[]) => {
  if (share_by === 'shares') {
    const without = came.find(({ line }) => line.share == null);
    if (without) throw { code: 'SHARE_MISSING', params: { line: String(without.line.line_number), item: without.item.code } };
    if (!came.some(({ line }) => counted(line.share) > 0n)) throw { code: 'SHARE_MISSING', reason: 'all_zero', params: { document } };
    return;
  }
  const items = new Map(came.map(({ item }) => [item.id, item]));
  if (items.size < 2) return;
  if (!share_by) throw { code: 'SHARE_BY_MISSING', params: { document } };
  if (new Set([...items.values()].map(({ base_unit }) => base_unit)).size > 1) throw { code: 'SHARE_BY_MISSING', reason: 'units', params: { document, items: codesOf(came)! } };
};

/**
 * The button *Post* of a conversion: rules 361 to 363 and 366 of docs/stages/07/design.md. Both sides are rows of one posting, so either all of it is posted or nothing. An item stands on one side only, so the order
 * of the two does not matter for what is there.
 */
export const postConversion = async (_input: unknown, ctx: ActionContext<'erp_conversion', unknown>) => {
  refuseUnseen(ctx);
  const id = ctx.recordId!;
  const Conversions = ctx.api.object('erp_conversion');
  /** Reads the conversion and checks all that needs neither the ledger nor the batches that goods come into. */
  const read = async () => {
    const conversion = await Conversions.findOne({ where: { id } });
    if (!conversion) throw { code: 'DOCUMENT_NOT_FOUND' };
    const document = conversion.conversion_number!;
    const [date, today] = [dayText(conversion.conversion_date), dayText(conversion.today)];
    refuseInactive(await byId(ctx, 'erp_warehouse', [conversion.warehouse]));
    refuseFuture(date, today);
    const lines = (await linesToPost(ctx, 'erp_conversion_line', { conversion: id }, document)) as Line[];
    const [leaving, coming] = ['out', 'in'].map((side) => lines.filter((line) => line.side === side));
    if (!leaving.length || !coming.length) throw { code: 'CONVERSION_ONE_SIDED', reason: leaving.length ? 'no_in' : 'no_out', params: { document } };
    const goes = new Set(leaving.map(({ item }) => item));
    const twice = coming.find(({ item }) => goes.has(item));
    if (twice) throw { code: 'ITEM_ON_BOTH_SIDES', params: { line: String(twice.line_number), item: (await ctx.api.object('erp_item').findOne({ where: { id: twice.item } }))!.code } };
    const checks = { date, today, reason: 'converted' };
    const out = await checkLines(ctx, leaving, { ...checks, issue: true });
    // A line for goods with batches may name none: which it is, `wanted` says.
    const came = await checkLines(ctx, coming, { ...checks, activeItems: true, makesBatch: (line, item) => Boolean(item.batch_tracked && !line.batch) });
    await checkShelvesOfLines(ctx, lines, { warehouse: conversion.warehouse, comesIn: 'by side' });
    checkShares(document, conversion.share_by, came);
    const earliest = earliestExpiry(out);
    const wanted = wantedOf(came, { document, date, earliest });
    // Goods whose expiry nobody will know any more. What is worth nothing, such as an offcut or an empty drum, loses none where the expiry goes on with other goods.
    const isWorthNothing = ({ line }: Checked) => conversion.share_by === 'shares' && Number(line.share ?? 0) === 0;
    const goesOn = came.some((one) => one.item.batch_tracked && !isWorthNothing(one));
    const lost = earliest ? codesOf(came.filter((one) => !one.item.batch_tracked && !(goesOn && isWorthNothing(one)))) : null;
    if (lost && !callerMay(ctx, 'erp_post_correction')) throw { code: 'EXPIRY_IS_LOST', params: { document, items: lost, expires_on: earliest! } };
    return { conversion, document, date, today, out, came, wanted, lost: lost ? { lost, expires_on: earliest! } : undefined };
  };
  type Read = Awaited<ReturnType<typeof read>>;
  const rowsOfIt = ({ conversion, document, date, out, came }: Read, batches: Map<string, { id: string }>): { lines: (Checked & { batch_id: string | null })[]; rows: PostingRow[] } => {
    const lines = [...out, ...came].sort((a, b) => a.line.line_number - b.line.line_number)
      .map((checked) => ({ ...checked, batch_id: (checked.line.side === 'in' && checked.item.batch_tracked ? batches.get(batchKey(checked, document))!.id : checked.line.batch) ?? null }));
    return {
      lines,
      rows: lines.map(({ line, item, base_quantity, batch_id }) => ({
        item: line.item, warehouse: conversion.warehouse!, batch: batch_id, shelf: line.shelf, quantity: line.side === 'out' ? -base_quantity : base_quantity, unit: item.base_unit, date, reason: 'converted',
        source: { object: 'erp_conversion', record: id, line: line.id, line_number: line.line_number, document_number: document },
      })),
    };
  };

  /** What became what. What comes in with a share of 0 has nothing of what went out. */
  const pairsOf = ({ conversion, out, came }: Read) => ({ out: out.map(({ item }) => item.id), came: came.filter(({ line }) => conversion.share_by !== 'shares' || counted(line.share ?? 0) > 0n).map(({ item }) => item.id) });
  let kept: ReturnType<typeof pairsOf> = { out: [], came: [] };
  // Batches and balance rows are made before the transaction. A conversion that is refused by what is known now makes none.
  if (ctx.record!.status === 'draft') {
    const draft = await read().catch((refusal: { code?: string } | null) => { if (refusal && refusal.code) return null; throw refusal; });
    if (draft) {
      await createMissingBalances(ctx, rowsOfIt(draft, await makeBatches(ctx, draft.wanted)).rows);
      kept = pairsOf(draft);
      await keepConverted(ctx, kept.out, kept.came, draft.conversion.organization_id);
    }
  }
  return ctx.api.transaction(async () => {
    if ((await Conversions.update({ status: 'posted' }, { multi: true, where: { id, status: 'draft' } })) !== 1) {
      const conversion = await Conversions.findOne({ where: { id } });
      throw conversion ? { code: 'ALREADY_POSTED', params: { document: conversion.conversion_number! } } : { code: 'DOCUMENT_NOT_FOUND' };
    }
    const now = await read();
    const { conversion, document, date, today, wanted, lost } = now;
    const batches = await findBatches(ctx, wanted);
    // Somebody changed the draft in the same instant, so that it needs a batch only now, or a pair that the costing job is to know of.
    const pairs = pairsOf(now);
    if ([...wanted.keys()].some((key) => !batches.has(key)) || pairs.out.some((item) => !kept.out.includes(item)) || pairs.came.some((item) => !kept.came.includes(item))) throw { code: 'DOCUMENT_BUSY', params: { document } };
    await holdBatches(ctx, [...batches.values()]);
    const replaced = await dateBatches(ctx, wanted, batches);
    const { lines, rows } = rowsOfIt(now, batches);
    let posted_at!: string;
    const overtaken = await postRows(ctx, { today, date, rows, atPosting: async (at) => { posted_at = at; } });

    // The lines keep what was posted: the batch, what the unit held, and shares only where they count. Emptied first in one write, those that change are passed by by the hook, which would start for each.
    const Lines = ctx.api.object('erp_conversion_line');
    const shares = conversion.share_by === 'shares';
    const changed = lines.filter(({ line, batch_id, base_units_per_unit, base_quantity }) =>
      (line.batch ?? null) !== batch_id || (!shares && line.share != null) || whole(line.base_units_per_unit) !== whole(base_units_per_unit) || whole(line.base_quantity) !== whole(base_quantity));
    if (changed.length) await Lines.update({ base_units_per_unit: null, base_quantity: null }, { multi: true, where: { id: { $in: changed.map(({ line }) => line.id) } } });
    for (const { line, batch_id, base_units_per_unit, base_quantity } of changed)
      await Lines.update({ id: line.id, batch: batch_id, base_units_per_unit, base_quantity, ...(shares ? {} : { share: null }) });

    const [out, came] = ['out', 'in'].map((side) => lines.filter(({ line }) => line.side === side));
    await Conversions.update({ id, posted_at, items_out: codesOf(out), items_in: codesOf(came), ...(await lossOf(ctx, lines, conversion.compare_in)) });
    const again = await countAgainAnswer(ctx, overtaken);
    const told = [...(again.outcome ? [again.outcome] : []), ...(lost ? ['expiry_lost'] : []), ...(replaced ? ['expiry'] : [])];
    return { ...again, ...(replaced && { batch: replaced.batch, was: replaced.was, now_expires_on: replaced.expires_on }), ...lost, ...(told.length ? { outcome: told.join('_and_') } : {}) };
  }, { require: true });
};
