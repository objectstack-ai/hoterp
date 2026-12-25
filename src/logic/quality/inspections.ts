import type { AppRecord, AppRecordWrite } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { dayOf } from '../days.js';
import { isEmpty } from '../pressed.js';
import { fromWhole, inDecimals, whole } from '../quantities.js';
import { byId, inChunks, rowsById } from '../records.js';
import { refuseAll, type Finding } from '../refusals.js';
import { createMissingBalances, NOT_IN_LEDGER, postRows } from '../stock/posting.js';
import { freeIn, placeOf } from '../stock/reserved.js';
import { picturesAsked, quantityAsked } from './asked.js';
import { makeHold } from './holding.js';
import { takeInspection, takeSource } from './locks.js';
import { promisedTo } from './usable-again.js';
import { finishPieces } from './workshop/finish.js';

/**
 * What the buttons of an inspection have in common: rules 205 to 209 of docs/stages/06-quality/design.md.
 *
 * All of them take their rows in the order of locks.ts, and read again what they took. What `ctx.record` says is used only for what never changes: the
 * goods and what they came from.
 */

/** Rule 207, for Finish and for Accept. */

/** Rule 212: how much more is reserved in the place of these goods than anybody can use there, as a text, or null. Call it when the balances are written. */
export const reservedBeyond = async (ctx: Ctx, { item, warehouse }: { item: string; warehouse: string }, decimals: number, today: string): Promise<string | null> => {
  const free = (await freeIn(ctx, [{ item, warehouse }], today, [])).get(placeOf({ item, warehouse }))!;
  return free < 0 ? inDecimals(0 - free, Number(decimals)) : null;
};

const refuseClosed = ({ status, inspection_number: inspection }: Inspection) => {
  if (status === 'cancelled') throw { code: 'INSPECTION_CLOSED', reason: 'cancelled', params: { inspection } };
  if (status === 'done') throw { code: 'INSPECTION_CLOSED', params: { inspection } };
};

type Inspection = AppRecord<'erp_inspection'>;

/** Takes what the goods came with, then the inspection, and refuses one that is done or cancelled. `between` takes what stands between the two in the order of writes. */
export const takeUnfinished = async (ctx: Ctx, seen: Pick<Inspection, 'id' | 'source_object' | 'source_record'>, between: () => Promise<unknown> = async () => {}): Promise<Inspection> => {
  const source = await takeSource(ctx, seen);
  await between();
  const inspection = await takeInspection(ctx, seen.id);
  if (!inspection) throw { code: 'DOCUMENT_NOT_FOUND' };
  refuseClosed(source && source.status !== 'posted' ? { ...inspection, status: 'cancelled' } : inspection);
  return inspection;
};

/** Refuses an inspection that is not open any more, with who started it, or with the reason `split`. */
export const refuseStarted = async (ctx: Ctx, { status, inspection_number: inspection, inspector }: Inspection, reason?: 'split'): Promise<void> => {
  if (status === 'open') return;
  if (reason) throw { code: 'INSPECTION_STARTED', reason, params: { inspection } };
  const who = (await rowsById(ctx, 'sys_user', [inspector], ['name'])).get(inspector!);
  throw who ? { code: 'INSPECTION_STARTED', params: { inspection, inspector: who.name } } : { code: 'INSPECTION_STARTED', reason: 'nobody', params: { inspection } };
};

/** Rule 201: how much of a quantity to look at. */
const lookAt = (quantity: number, plan: AppRecord<'erp_inspection_plan'>): number => {
  // In whole base units, rounded up. The product of the two needs more digits than a number has.
  const share = BigInt(whole(quantity)) * BigInt(Math.round(Number(plan.look_at_percent) * 100));
  const units = Number((share + 999999999n) / 1000000000n);
  return fromWhole(Math.min(whole(quantity), whole(Math.max(units, Number(plan.look_at_least) || 0))));
};

/** A body reads a picture as a record, and writes its id. */
const pictureId = (picture: unknown) => ((picture as { id?: string } | null)?.id ?? picture ?? null) as string | null;

/** A check of an inspection, as the program reads it or has just made it. */
type CheckRow = Pick<AppRecord<'erp_inspection_check'>, 'what'> & Partial<AppRecord<'erp_inspection_check'>>;

/** Rule 205, on an inspection that was taken and is open: sets the inspector and copies the checks of its plan. Answers the rows. */
export const start = async (ctx: Ctx, inspection: Inspection): Promise<CheckRow[]> => {
  const plan = (await ctx.api.object('erp_inspection_plan').findOne({ where: { id: inspection.plan } }))!;
  const { decimals } = (await byId(ctx, 'erp_item', [inspection.item], ['decimals'])).get(inspection.item)!;
  const checks = await ctx.api.object('erp_inspection_plan_check').find({ where: { inspection_plan: plan.id }, orderBy: [{ field: 'position', order: 'asc' }], limit: 50 });
  const rows = checks.flatMap(({ what, kind, how_to, picture, pieces, unit, lowest, highest, device_needed }): CheckRow[] => {
    const row = { inspection: inspection.id, what, kind, how_to, how_to_picture: pictureId(picture) };
    if (kind !== 'measured') return [row];
    const most = Number(decimals) === 0 ? Number(inspection.quantity) : 20;
    return Array.from({ length: Math.min(Number(pieces) || 1, most) }, (_, i) => ({ ...row, unit, lowest, highest, device_needed: Boolean(device_needed), piece: i + 1 }));
  });
  rows.forEach((row, position) => Object.assign(row, { position }));
  for (const some of inChunks(rows, 100)) await ctx.api.object('erp_inspection_check').insert(some as AppRecordWrite<'erp_inspection_check'>[]);
  await ctx.api.object('erp_inspection').update({
    id: inspection.id, status: 'in_progress', inspector: ctx.user!.id, started_at: new Date().toISOString(), look_at_quantity: lookAt(inspection.quantity, plan),
  });
  return rows;
};

/** Rows for people: 'Surface, Thickness 2'. */
const rowNames = (rows: CheckRow[]) => [...rows.slice(0, 10).map(({ what, piece }) => (piece ? what + ' ' + piece : what)), ...(rows.length > 10 ? ['…'] : [])].join(', ');

/** What a person says of what is rejected. */
export interface Rejected {
  rejected?: number | null;
  reason?: string | null;
  what_is_wrong?: string | null;
  pictures?: string[] | null;
}

/** Everything that keeps this inspection from being finished so. */
const missingOn = (rows: CheckRow[], rejected: number, all: boolean, { reason, what_is_wrong, pictures }: Rejected & { pictures: string[] }) => {
  const missing: Finding[] = [];
  const without = all ? [] : rows.filter(({ result }) => !result);
  if (without.length) missing.push({ reason: 'result', params: { checks: rowNames(without) } });
  const notOk = rows.filter(({ result }) => result === 'not_ok');
  const silent = notOk.filter(({ note }) => isEmpty(note));
  if (silent.length) missing.push({ reason: 'note', params: { checks: rowNames(silent) } });
  if (rejected && !reason) missing.push({ reason: 'reason', params: {} });
  if (!rejected && notOk.length) missing.push({ reason: 'nothing_rejected', params: { checks: rowNames(notOk) } });
  else if (!rejected && (reason || !isEmpty(what_is_wrong) || pictures.length)) missing.push({ reason: 'quantity', params: {} });
  return missing;
};

/**
 * Finishes one inspection in a transaction of its own and answers its number and that of the new hold, if something was rejected. `seen` is the inspection as it was
 * read before. `only` looks at it once it is taken, and what it answers, other than undefined, is the answer and nothing is changed.
 */
export const finish = async <Instead = never>(
  ctx: Ctx, seen: Inspection, found: Rejected = {}, only?: (inspection: Inspection) => Promise<Instead | undefined>,
): Promise<Instead | { outcome?: 'held'; hold?: string | null; hold_id?: string }> => {
  // Pieces at an operation are in no stock yet (rule 211).
  if (seen.operation) return finishPieces(ctx, seen, found, only);
  const { rejected = 0, reason, what_is_wrong, pictures } = found;
  const given = await picturesAsked(ctx, pictures);
  // What was bought for a sales order or a work order is reserved for it as soon as it can be used.
  const promised = await promisedTo(ctx, seen);
  await createMissingBalances(ctx, [], promised.locks);
  return ctx.api.transaction(async () => {
    const inspection = await takeUnfinished(ctx, seen, promised.take);
    const instead = only && (await only(inspection));
    if (instead !== undefined) return instead;
    const { id, inspection_number, item, warehouse, batch, unit, quantity, plan } = inspection;
    const { code, decimals } = (await byId(ctx, 'erp_item', [item], ['code', 'decimals'])).get(item)!;
    const bad = quantityAsked(rejected ?? 0, { code, decimals: Number(decimals) }, { zero: true });
    const good = whole(quantity) - bad;
    const inWords = (count: number) => inDecimals(count, Number(decimals));
    if (good < 0) throw { code: 'QUANTITY_NOT_POSSIBLE', reason: 'rejected', params: { quantity: inWords(bad), item: code, most: inWords(whole(quantity)), document: inspection_number } };
    const rows: CheckRow[] = inspection.status === 'open' ? await start(ctx, inspection) : await ctx.api.object('erp_inspection_check').find({ where: { inspection: id }, orderBy: [{ field: 'position', order: 'asc' }], limit: 1000 });
    const missing = missingOn(rows, bad, good === 0, { reason, what_is_wrong, pictures: given });
    if (missing.length) refuseAll('INSPECTION_INCOMPLETE', missing, { inspection: inspection_number! });

    await ctx.api.object('erp_inspection').update({
      id, status: 'done', finished_at: new Date().toISOString(), accepted_quantity: fromWhole(good), rejected_quantity: fromWhole(bad), not_ok_quantity: fromWhole(bad),
    });
    const today = dayOf(ctx, new Date());
    let hold: Awaited<ReturnType<typeof makeHold>> | undefined;
    // Nothing comes in or goes out, so no closed day refuses it (rule 13): the date of the document is null, and the ledger gets no row.
    await postRows(ctx, {
      today, date: null, locks: promised.locks,
      rows: [{ item, warehouse: warehouse!, batch, unit: unit!, date: today, quantity: 0, waiting: fromWhole(0 - whole(quantity)), held: fromWhole(bad), ...NOT_IN_LEDGER }],
      check: async () => {
        if (bad)
          hold = await makeHold(ctx, {
            goods: inspection, quantity: fromWhole(bad), reason, what_is_wrong, inspection: id,
            pictures: [...rows.filter(({ result, picture }) => result === 'not_ok' && picture).map(({ picture }) => pictureId(picture)!), ...given],
          });
        if (good) await promised.reserve(fromWhole(good));
      },
    });
    return hold ? { outcome: 'held' as const, hold: hold.hold_number, hold_id: hold.id } : {};
  }, { require: true });
};

