import { MOVING } from '../posting/moving.js';
import { DAYS } from '../posting/days.js';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { QUANTITIES } from '../posting/quantities.js';
import type { RefusalCode } from '../posting/refusals.js';
import { WORK_ORDER_REFUSALS } from '../production/work-orders.js';
import { ASKED, PICTURES_ASKED } from './asked.js';
import { HOLDING } from './holding.js';
import { INSPECTING } from './inspecting.js';
import { QUALITY_LOCKS } from './locks.js';
import { USABLE_AGAIN } from './usable-again.js';
import { FINISH_PIECES } from './workshop/finish.js';

/**
 * The buttons of an inspection: rules 205 to 209 of docs/stages/06-quality/design.md. The source texts go behind the posting routine. ⛔ Never copy them by hand.
 *
 * All of them take their rows in the order of src/quality/locks.ts, and read again what they took. What `ctx.record` says is used only for what never changes: the
 * goods and what they came from.
 */
export interface Inspections {
  /** For a button on one record: refuses when the caller may not see the record or does not hold the capability, because the body has the system's rights. */
  pressedBy(capability: string): void;
  /** Takes what the goods came with, then the inspection, and refuses one that is done or cancelled. `between` takes what stands between the two in the order of writes. */
  takeUnfinished(seen: Record<string, unknown>, between?: () => Promise<unknown>): Promise<Record<string, any>>;
  /** Refuses an inspection that is not open any more, with who started it, or with the reason `split`. */
  refuseStarted(inspection: Record<string, unknown>, reason?: 'split'): Promise<void>;
  /** Rule 201: how much of a quantity to look at. */
  lookAt(quantity: number, plan: Record<string, unknown>): number;
  /** Rule 212: how much more is reserved in the place of these goods than anybody can use there, as a text, or null. Call it when the balances are written. */
  reservedBeyond(goods: { item: string; warehouse: string }, decimals: number, today: string): Promise<string | null>;
  /** Rule 205, on an inspection that was taken and is open: sets the inspector and copies the checks of its plan. Answers the rows. */
  start(inspection: Record<string, unknown>): Promise<Record<string, any>[]>;
}

const PRESSED = `
const Inspections = ctx.api.object('erp_inspection');
const Rows = ctx.api.object('erp_inspection_check');
const Plans = ctx.api.object('erp_inspection_plan');
const PlanChecks = ctx.api.object('erp_inspection_plan_check');
const pressedBy = (capability) => {
  if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!callerMay(capability)) throw { code: 'NOT_ALLOWED' };
};
const isEmpty = (text) => !String(text ?? '').trim();
`;

/** Behind the posting routine. */
export const RESERVED_BEYOND = `
const reservedBeyond = async ({ item, warehouse }, decimals, today) => {
  const free = (await freeIn([{ item, warehouse }], today, [])).get(placeOf({ item, warehouse }));
  return free < 0 ? inDecimals(0 - free, Number(decimals)) : null;
};
`;

const UNFINISHED = `
const refuseClosed = ({ status, inspection_number: inspection }) => {
  if (status === 'cancelled') throw { code: 'INSPECTION_CLOSED', reason: 'cancelled', params: { inspection } };
  if (status === 'done') throw { code: 'INSPECTION_CLOSED', params: { inspection } };
};
const takeUnfinished = async (seen, between = async () => {}) => {
  const source = await takeSource(seen);
  await between();
  const inspection = await takeInspection(seen.id);
  if (!inspection) throw { code: 'DOCUMENT_NOT_FOUND' };
  refuseClosed(source && source.status !== 'posted' ? { ...inspection, status: 'cancelled' } : inspection);
  return inspection;
};
const refuseStarted = async ({ status, inspection_number: inspection, inspector }, reason) => {
  if (status === 'open') return;
  if (reason) throw { code: 'INSPECTION_STARTED', reason, params: { inspection } };
  const who = (await byId('sys_user', [inspector], ['name'])).get(inspector);
  throw who ? { code: 'INSPECTION_STARTED', params: { inspection, inspector: who.name } } : { code: 'INSPECTION_STARTED', reason: 'nobody', params: { inspection } };
};
const lookAt = (quantity, plan) => {
  // In whole base units, rounded up. The product of the two needs more digits than a number has.
  const share = BigInt(whole(quantity)) * BigInt(Math.round(Number(plan.look_at_percent) * 100));
  const units = Number((share + 999999999n) / 1000000000n);
  return fromWhole(Math.min(whole(quantity), whole(Math.max(units, Number(plan.look_at_least) || 0))));
};
`;

export const STARTING = `
/** A body reads a picture as a record, and writes its id. */
const pictureId = (picture) => picture?.id ?? picture ?? null;
const start = async (inspection) => {
  const plan = await Plans.findOne({ where: { id: inspection.plan } });
  const { decimals } = (await byId('erp_item', [inspection.item], ['decimals'])).get(inspection.item);
  const checks = await PlanChecks.find({ where: { inspection_plan: plan.id }, orderBy: [{ field: 'position', order: 'asc' }], limit: 50 });
  const rows = checks.flatMap(({ what, kind, how_to, picture, pieces, unit, lowest, highest, device_needed }) => {
    const row = { inspection: inspection.id, what, kind, how_to, how_to_picture: pictureId(picture) };
    if (kind !== 'measured') return [row];
    const most = Number(decimals) === 0 ? Number(inspection.quantity) : 20;
    return Array.from({ length: Math.min(Number(pieces) || 1, most) }, (_, i) => ({ ...row, unit, lowest, highest, device_needed: Boolean(device_needed), piece: i + 1 }));
  });
  rows.forEach((row, position) => Object.assign(row, { position }));
  for (const some of inChunks(rows, 100)) await Rows.insert(some);
  await Inspections.update({
    id: inspection.id, status: 'in_progress', inspector: ctx.user.id, started_at: new Date().toISOString(), look_at_quantity: lookAt(inspection.quantity, plan),
  });
  return rows;
};
`;

/** Rule 207, for Finish and for Accept. */
export interface Finishing {
  /**
   * Finishes one inspection in a transaction of its own and answers its number and that of the new hold, if something was rejected. `seen` is the inspection as it was
   * read before. `only` looks at it once it is taken, and what it answers, other than undefined, is the answer and nothing is changed.
   */
  finish(
    seen: Record<string, unknown>,
    found?: { rejected?: number; reason?: string; what_is_wrong?: string; pictures?: string[] },
    only?: (inspection: Record<string, any>) => Promise<unknown>,
  ): Promise<unknown>;
}

const FINISHING = `
/** Rows for people: 'Surface, Thickness 2'. */
const rowNames = (rows) => [...rows.slice(0, 10).map(({ what, piece }) => (piece ? what + ' ' + piece : what)), ...(rows.length > 10 ? ['…'] : [])].join(', ');
/** Everything that keeps this inspection from being finished so. */
const missingOn = (rows, rejected, all, { reason, what_is_wrong, pictures }) => {
  const missing = [];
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
 * What was found on an inspection that is taken: refuses what is not possible, starts it when nobody has, and writes that it is done. Answers what is good and what is not, as whole
 * numbers, and holdBad, which makes the hold of what is not, if anything, once the balances are held.
 */
const conclude = async (inspection, { rejected, reason, what_is_wrong }, given) => {
  const { id, inspection_number, item, quantity } = inspection;
  const { code, decimals } = (await byId('erp_item', [item], ['code', 'decimals'])).get(item);
  const bad = quantityAsked(rejected ?? 0, { code, decimals }, { zero: true });
  const good = whole(quantity) - bad;
  const inWords = (count) => inDecimals(count, Number(decimals));
  if (good < 0) throw { code: 'QUANTITY_NOT_POSSIBLE', reason: 'rejected', params: { quantity: inWords(bad), item: code, most: inWords(whole(quantity)), document: inspection_number } };
  const rows = inspection.status === 'open' ? await start(inspection) : await Rows.find({ where: { inspection: id }, orderBy: [{ field: 'position', order: 'asc' }], limit: 1000 });
  const missing = missingOn(rows, bad, good === 0, { reason, what_is_wrong, pictures: given });
  if (missing.length) refuseAll('INSPECTION_INCOMPLETE', missing, { inspection: inspection_number });
  await Inspections.update({
    id, status: 'done', finished_at: new Date().toISOString(), accepted_quantity: fromWhole(good), rejected_quantity: fromWhole(bad), not_ok_quantity: fromWhole(bad),
  });
  const holdBad = async () => (!bad ? undefined : makeHold({
    goods: inspection, quantity: fromWhole(bad), reason, what_is_wrong, inspection: id,
    pictures: [...rows.filter(({ result, picture }) => result === 'not_ok' && picture).map(({ picture }) => pictureId(picture)), ...given],
  }));
  return { good, bad, holdBad };
};
const heldAnswer = (hold) => (hold ? { outcome: 'held', hold: hold.hold_number, hold_id: hold.id } : {});
const finish = async (seen, found = {}, only) => {
  // Pieces at an operation are in no stock yet (rule 211).
  if (seen.operation) return finishPieces(seen, found, only);
  const given = await picturesAsked(found.pictures);
  // What was bought for a sales order or a work order is reserved for it as soon as it can be used.
  const promised = await promisedTo(seen);
  await createMissingBalances([], promised.locks);
  return ctx.api.transaction(async () => {
    const inspection = await takeUnfinished(seen, promised.take);
    const instead = only && (await only(inspection));
    if (instead !== undefined) return instead;
    const { item, warehouse, batch, unit, quantity } = inspection;
    const { good, bad, holdBad } = await conclude(inspection, found, given);
    const today = dayOf(new Date());
    let hold;
    // Nothing comes in or goes out, so no closed day refuses it (rule 13): the date of the document is null, and the ledger gets no row.
    await postRows({
      today, date: null, locks: promised.locks,
      rows: [{ item, warehouse, batch, unit, date: today, quantity: 0, waiting: fromWhole(0 - whole(quantity)), held: fromWhole(bad), source: {} }],
      check: async () => {
        hold = await holdBad();
        if (good) await promised.reserve(fromWhole(good));
      },
    });
    return heldAnswer(hold);
  }, { require: true });
};
`;

/** What each of these buttons may refuse with. */
export const PRESSED_REFUSALS = ['DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY'] satisfies RefusalCode[];
export const UNFINISHED_REFUSALS = [...PRESSED_REFUSALS, 'INSPECTION_CLOSED', 'INSPECTION_STARTED'] satisfies RefusalCode[];
export const FINISHING_REFUSALS = [
  ...UNFINISHED_REFUSALS, ...POSTING_REFUSALS, ...WORK_ORDER_REFUSALS, 'QUANTITY_NOT_POSSIBLE', 'INSPECTION_INCOMPLETE', 'PICTURE_NOT_FOUND', 'HOLD_REASON_NOT_POSSIBLE',
] satisfies RefusalCode[];

/** What the posting routine has too, for a button that moves nothing: with the routine it would have to declare all that a posting refuses. */
const WITHOUT_POSTING = `${QUANTITIES}${DAYS}
const callerMay = (capability) => (ctx.user?.systemPermissions ?? []).includes(capability);
const inChunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
const byId = async (object, ids, fields) => new Map((await ctx.api.object(object).find({
  where: { id: { $in: ids.filter(Boolean) } }, limit: 100, ...(fields ? { fields: ['id', ...fields] } : {}),
})).map((record) => [record.id, record]));
`;
/** The body of a button that moves nothing: Start, Split, Choose Another Plan. It brings only the texts it needs, for the same reason. */
export const inspectionButtonBody = (source: string, ...needs: string[]) => ({
  ...postingBody(''),
  source: WITHOUT_POSTING + PRESSED + QUALITY_LOCKS + UNFINISHED + needs.join('') + source,
});
/** Behind the posting routine, for Finish and Accept. */
export const FINISH_INSPECTION = MOVING + PRESSED + QUALITY_LOCKS + UNFINISHED + STARTING + ASKED + PICTURES_ASKED + HOLDING + USABLE_AGAIN + FINISH_PIECES + FINISHING;
/** Behind the posting routine. */
export const INSPECT_GOODS = PRESSED + QUALITY_LOCKS + INSPECTING + ASKED + RESERVED_BEYOND;
