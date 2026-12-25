import { MOVING } from '../posting/moving.js';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import type { RefusalCode } from '../posting/refusals.js';
import { ASKED } from './asked.js';
import { HOLDING } from './holding.js';
import { INSPECTING } from './inspecting.js';
import { QUALITY_LOCKS } from './locks.js';
import { USABLE_AGAIN } from './usable-again.js';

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
  /** Rule 205, on an inspection that was taken and is open: sets the inspector and copies the checks of its plan. Answers the rows. */
  start(inspection: Record<string, unknown>): Promise<Record<string, any>[]>;
}

export const INSPECTIONS = `
const Inspections = ctx.api.object('erp_inspection');
const Rows = ctx.api.object('erp_inspection_check');
const Plans = ctx.api.object('erp_inspection_plan');
const PlanChecks = ctx.api.object('erp_inspection_plan_check');
const pressedBy = (capability) => {
  if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!callerMay(capability)) throw { code: 'NOT_ALLOWED' };
};
const isEmpty = (text) => !String(text ?? '').trim();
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
const start = async (inspection) => {
  const plan = await Plans.findOne({ where: { id: inspection.plan } });
  const { decimals } = (await byId('erp_item', [inspection.item], ['decimals'])).get(inspection.item);
  const checks = await PlanChecks.find({ where: { inspection_plan: plan.id }, orderBy: [{ field: 'position', order: 'asc' }], limit: 50 });
  const rows = checks.flatMap(({ what, kind, how_to, picture, pieces, unit, lowest, highest, device_needed }) => {
    const row = { inspection: inspection.id, what, kind, how_to, how_to_picture: picture };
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
    only?: (inspection: Record<string, unknown>) => Promise<unknown>,
  ): Promise<unknown>;
}

export const FINISHING = `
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
  if (rejected && !reason) missing.push({ reason: 'reason' });
  if (!rejected && notOk.length) missing.push({ reason: 'nothing_rejected', params: { checks: rowNames(notOk) } });
  else if (!rejected && (reason || !isEmpty(what_is_wrong) || pictures.length)) missing.push({ reason: 'quantity' });
  return missing;
};
const finish = async (seen, { rejected = 0, reason, what_is_wrong, pictures } = {}, only) => {
  const given = [pictures ?? []].flat().filter(Boolean);
  // What was bought for a sales order is reserved for it as soon as it can be used.
  const promised = await promisedTo(seen);
  await createMissingBalances([], promised.locks);
  return ctx.api.transaction(async () => {
    const inspection = await takeUnfinished(seen, promised.take);
    const instead = only && (await only(inspection));
    if (instead !== undefined) return instead;
    const { id, inspection_number, item, warehouse, batch, unit, quantity, plan } = inspection;
    const { code, decimals } = (await byId('erp_item', [item], ['code', 'decimals'])).get(item);
    const bad = refuseAsked(rejected ?? 0, { code, decimals }, { zero: true });
    const good = whole(quantity) - bad;
    const inWords = (count) => inDecimals(count, Number(decimals));
    if (good < 0) throw { code: 'QUANTITY_NOT_POSSIBLE', reason: 'rejected', params: { quantity: inWords(bad), item: code, most: inWords(whole(quantity)), document: inspection_number } };
    const rows = inspection.status === 'open' ? await start(inspection) : await Rows.find({ where: { inspection: id }, orderBy: [{ field: 'position', order: 'asc' }], limit: 1000 });
    const missing = missingOn(rows, bad, good === 0, { reason, what_is_wrong, pictures: given });
    if (missing.length) throw { code: 'INSPECTION_INCOMPLETE', reasons: missing, params: { inspection: inspection_number } };

    await Inspections.update({
      id, status: 'done', finished_at: new Date().toISOString(), accepted_quantity: fromWhole(good), rejected_quantity: fromWhole(bad), not_ok_quantity: fromWhole(bad),
    });
    const today = dayOf(new Date());
    let hold;
    // Nothing comes in or goes out, so no closed day refuses it (rule 13): the date of the document is null, and the ledger gets no row.
    await postRows({
      today, date: null, locks: promised.locks,
      rows: [{ item, warehouse, batch, unit, date: today, quantity: 0, waiting: fromWhole(0 - whole(quantity)), held: fromWhole(bad), source: {} }],
      check: async () => {
        if (bad)
          hold = await makeHold({
            goods: inspection, quantity: fromWhole(bad), reason, what_is_wrong, inspection: id,
            pictures: [...rows.filter(({ result, picture }) => result === 'not_ok' && picture).map(({ picture }) => picture), ...given],
          });
        if (good) await promised.reserve(fromWhole(good));
      },
    });
    return hold ? { outcome: 'held', hold: hold.hold_number, hold_id: hold.id } : {};
  }, { require: true });
};
`;

/** What `INSPECTIONS` and the locks may refuse with. */
export const INSPECTION_BUTTON_REFUSALS = ['DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'INSPECTION_CLOSED', 'INSPECTION_STARTED'] satisfies RefusalCode[];
export const FINISHING_REFUSALS = [...POSTING_REFUSALS, 'QUANTITY_NOT_POSSIBLE', 'INSPECTION_INCOMPLETE'] satisfies RefusalCode[];

/** The body of a button of an inspection. `finishing` adds what Finish and Accept need. */
export const inspectionButtonBody = (source: string, finishing = false) =>
  postingBody(`${finishing ? MOVING : ''}${QUALITY_LOCKS}${INSPECTING}${ASKED}${finishing ? HOLDING + USABLE_AGAIN : ''}${INSPECTIONS}${finishing ? FINISHING : ''}${source}`);
