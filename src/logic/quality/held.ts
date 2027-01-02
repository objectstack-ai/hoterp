import type { AppRecord, AppRecordWrite } from '@objectstack/spec/data';
import { rowsOf, type Ctx } from '../context.js';
import { fromWhole, inDecimals, whole } from '../quantities.js';
import { allOf, byId, inChunks } from '../records.js';
import { refuseAll, type Finding } from '../refusals.js';
import type { PostingRow } from '../stock/posting.js';
import { takeHold } from './locks.js';

/**
 * What takes goods off a hold and puts them back on it: rules 213, 214 and 216 of docs/stages/06-quality/design.md. For the decisions, for Post and Reverse of the documents that a
 * decision makes, and for Reverse of the document that goods came with.
 *
 * ⛔ Call them after the orders are taken and before `postRows`. *Held* on the balance is changed by the caller, in the rows it hands to `postRows`.
 */

export type Hold = AppRecord<'erp_hold'>;

/** The lines that may name a hold. */
export type LinesOfHolds = 'erp_purchase_receipt_line' | 'erp_stock_movement_line' | 'erp_material_issue_line';

/** Goods of a hold that a document takes. */
interface TakenOffHold {
  hold: Hold;
  /** As a whole number. */
  quantity: number;
  decided_by: string;
}

/** Refuses a hold about which there is nothing left to decide. */
export const refuseDecided = ({ status, hold_number: hold }: Pick<Hold, 'status' | 'hold_number'>): void => {
  if (status !== 'open') throw { code: 'HOLD_CLOSED', ...(status === 'cancelled' ? { reason: 'cancelled' } : {}), params: { hold } };
};

/** Takes this much, as a whole number, off a hold that was taken, and writes `more` with it. When nothing is left the hold is *decided*, and names no shelf any more (rule 389 of docs/stages/07/design.md). */
export const takeOff = async (ctx: Ctx, hold: Hold, count: number, more: AppRecordWrite<'erp_hold'> = {}): Promise<void> => {
  const left = whole(hold.left_quantity) - count;
  await ctx.api.object('erp_hold').update({ id: hold.id, left_quantity: fromWhole(left), ...(left ? {} : { status: 'decided', shelf: null }), ...more });
};

type Decision = Omit<AppRecordWrite<'erp_hold_decision'>, 'hold' | 'unit' | 'quantity' | 'taken_back'>;

/** Writes what was decided, in the `check` of `postRows`. `quantity` as a whole number. */
export const writeDecision = async (ctx: Ctx, hold: Hold, { quantity, ...decision }: Decision & { quantity: number }): Promise<void> => {
  await ctx.api.object('erp_hold_decision').insert({ hold: hold.id, unit: hold.unit!, quantity: fromWhole(quantity), taken_back: false, ...decision });
};

/** A line as `checkLines` answers it. */
interface HeldLine {
  line: { hold?: string | null; line_number: number | null; item: string; batch?: string | null; created_by?: string | null };
  item: { code: string; decimals: unknown };
  base_quantity: number;
}

/**
 * Rule 214, for Post: takes the holds that lines name, and off them what the lines take. Refuses with HELD_LINE_STAYS when a line or its document is not what the decision made
 * any more, and with HELD_GOODS_GONE when the hold has less. `lines` are those that `checkLines` answers. `stays` says whether type and reason of the document are still
 * those of the decision, `warehouse` is where the goods leave, and `reason` is the one of HELD_LINE_STAYS that says what stays of such a document.
 */
export const takeHeldLines = async (ctx: Ctx, lines: HeldLine[], { stays, warehouse, reason = 'document' }: { stays: boolean; warehouse: string | null; reason?: string }): Promise<TakenOffHold[]> => {
  const taken: TakenOffHold[] = [];
  const gone: Finding[] = [];
  for (const { line, item, base_quantity } of lines.filter(({ line }) => line.hold).sort((a, b) => (a.line.hold! < b.line.hold! ? -1 : 1))) {
    const hold = (await takeHold(ctx, line.hold!))!;
    const params = { line: String(line.line_number), hold: hold.hold_number! };
    if (!stays || hold.warehouse !== warehouse) throw { code: 'HELD_LINE_STAYS', reason, params };
    if (line.item !== hold.item || (line.batch || null) !== (hold.batch || null)) throw { code: 'HELD_LINE_STAYS', params };
    const [quantity, left] = [whole(base_quantity), whole(hold.left_quantity)];
    if (hold.status !== 'open') gone.push({ reason: hold.status!, params });
    else if (quantity > left) gone.push({ reason: 'less', params: { ...params, left: inDecimals(left, Number(item.decimals)), item: item.code } });
    else {
      await takeOff(ctx, hold, quantity);
      // Whoever made the draft has decided, whoever posts it.
      taken.push({ hold, quantity, decided_by: line.created_by || ctx.user!.id! });
    }
  }
  if (gone.length) refuseAll('HELD_GOODS_GONE', gone);
  return taken;
};

/** Rule 389 of docs/stages/07/design.md: goods of a hold go from the shelf that it names, read once it is taken and nobody moves it any more. */
export const fromHolds = (rows: PostingRow[], lines: { line: { id: string; hold?: string | null } }[], taken: TakenOffHold[]): void => {
  const shelves = new Map(taken.map(({ hold }) => [hold.id, hold.shelf]));
  const holdOf = new Map(lines.map(({ line }) => [line.id, line.hold]));
  for (const row of rows) if (holdOf.get(row.source.line)) row.shelf = shelves.get(holdOf.get(row.source.line)!);
};

/** Writes these decisions, in the `check` of `postRows`. `decision` says which it is, its date and its document. */
export const decideLines = async (ctx: Ctx, taken: TakenOffHold[], decision: Decision): Promise<void> => {
  for (const { hold, ...of } of taken) await writeDecision(ctx, hold, { ...decision, ...of });
};

/**
 * Rule 214, for Reverse: puts the goods of a document back on their holds, marks the decisions as taken back, and answers the ids of the lines whose goods are held again, each with
 * the shelf that its hold names now: there the goods come to, and not to the one they left (rule 389 of docs/stages/07/design.md).
 * `object` is that of the lines, `where` finds them.
 */
export const giveBack = async (ctx: Ctx, object: LinesOfHolds, where: Record<string, string>, document_record: string): Promise<Map<string, string | null>> => {
  const shelves = new Map<string, string | null>();
  const lines = await rowsOf(ctx, object).find({ where: { ...where, hold: { $ne: null } }, fields: ['id', 'hold', 'base_quantity'], orderBy: [{ field: 'hold', order: 'asc' }], limit: 500 });
  for (const { id: line, hold: id, base_quantity } of lines) {
    const hold = (await takeHold(ctx, id))!;
    shelves.set(line, hold.shelf || null);
    await ctx.api.object('erp_hold').update({ id, status: 'open', left_quantity: fromWhole(whole(hold.left_quantity) + whole(base_quantity)) });
  }
  if (lines.length) await ctx.api.object('erp_hold_decision').update({ taken_back: true }, { multi: true, where: { document_record } });
  return shelves;
};

type Taken = Pick<AppRecord<'erp_hold_decision'>, 'id' | 'hold' | 'quantity' | 'document_number' | 'taken_back'>;
/**
 * Of the documents that took goods from holds, those that nobody can reverse any more, whatever is reversed before them. A rework waits for every return that lowered its decision, and
 * a return is reversed as a whole, only while all that it brought is still left on the hold (rule 214). Together they put back on the hold what the rework took, less what its returns
 * brought, and that may free another one. Where the hold loses by it, because a return brought back goods of another rework too, it counts as nothing: somebody could reverse others
 * first, and nothing is called lost that can still be reversed.
 */
const neverReversed = async (ctx: Ctx, taken: Taken[]): Promise<Taken[]> => {
  const holds = [...new Set(taken.map(({ hold }) => hold))];
  /** What each return brought back to each hold, and which returns lowered a decision, and by how much. */
  const brought = new Map<string, Map<string, number>>();
  const lowered = new Map<string, { returns: Set<string>; quantity: number }>();
  for (const some of inChunks(holds, 100))
    for (const { material_issue, hold, base_quantity, taken_off } of await allOf(
      ctx, 'erp_material_issue_line', { hold: { $in: some }, material_issue: { kind: 'return', status: 'posted' } }, ['material_issue', 'hold', 'base_quantity', 'taken_off'],
    )) {
      const back = brought.get(material_issue) || new Map<string, number>();
      brought.set(material_issue, back.set(hold!, (back.get(hold!) || 0) + whole(base_quantity)));
      for (const { decision, quantity } of (taken_off || []) as { decision: string; quantity: number }[]) {
        const by = lowered.get(decision) || { returns: new Set<string>(), quantity: 0 };
        lowered.set(decision, { returns: by.returns.add(material_issue), quantity: by.quantity + whole(quantity) });
      }
    }
  if (!lowered.size) return [];
  const left = new Map([...(await byId(ctx, 'erp_hold', holds, ['left_quantity']))].map(([id, { left_quantity }]) => [id, whole(left_quantity)]));
  const done = new Set<string>();
  let rest = taken;
  for (let before = 0; before !== rest.length; ) {
    before = rest.length;
    rest = rest.filter(({ id, hold, quantity, taken_back }) => {
      const { returns = new Set<string>(), quantity: back = 0 } = lowered.get(id) || {};
      const needed = new Map<string, number>();
      for (const one of returns) if (!done.has(one)) for (const [from, some] of brought.get(one)!) needed.set(from, (needed.get(from) || 0) + some);
      if ([...needed].some(([from, some]) => some > left.get(from)!)) return true;
      for (const one of returns) done.add(one);
      left.set(hold, left.get(hold)! + Math.max(0, (taken_back ? 0 : whole(quantity)) + back - (needed.get(hold) || 0)));
      return false;
    });
  }
  return rest;
};

/**
 * One write takes all inspections of the source and one all its holds, in whatever order the database has them, so that a receipt of 500 inspected lines is reversed in few queries.
 * Nobody can meet it halfway: who decides, splits or finishes takes the source first, which the caller has reversed, and Start, a row that is filled in and a line that is posted hold no
 * more than one inspection or one hold.
 */

/**
 * Rule 389 of docs/stages/07/design.md: before the document is reversed, what waits or is held of it lies on the shelf of its line. What *Move* put on another one is moved back first. Asked once nobody can
 * move these any more.
 */
const refuseMoved = async (ctx: Ctx, object: 'erp_inspection' | 'erp_hold', source_record: string, where: Record<string, unknown>) => {
  const number = object === 'erp_hold' ? 'hold_number' : 'inspection_number';
  const some = await allOf(ctx, object as 'erp_hold', { source_record, ...where }, ['source_line', 'shelf', number as 'hold_number']);
  const came = await allOf(ctx, 'erp_stock_ledger', { source_record, quantity: { $gt: 0 } }, ['source_line', 'shelf']);
  if (![...some, ...came].some(({ shelf }) => shelf)) return;
  const cameTo = new Map(came.map(({ source_line, shelf }) => [source_line, shelf || null]));
  const moved = some.filter(({ source_line, shelf }) => (shelf || null) !== cameTo.get(source_line!)).sort((a, b) => ((a as never)[number] < (b as never)[number] ? -1 : 1));
  if (!moved.length) return;
  const shelves = await byId(ctx, 'erp_shelf', moved.flatMap(({ source_line, shelf }) => [shelf, cameTo.get(source_line!)]), ['code']);
  const codeOf = (id: string | null | undefined) => (id ? { code: shelves.get(id)!.code! } : null);
  refuseAll('GOODS_WERE_MOVED', moved.map((one) => {
    const [is, was] = [codeOf(one.shelf), codeOf(cameTo.get(one.source_line!))];
    return { reason: is && was ? 'moved' : is ? 'put_on' : 'taken_off', params: { document: String((one as never)[number]), ...(is ? { shelf: is.code } : {}), ...(was ? { was: was.code } : {}) } };
  }), {}, null);
};

/**
 * Rule 216, for Reverse of a receipt or a customer's return: cancels what is not done of its inspections, and its holds. Refuses with HELD_GOODS_TAKEN while a posted document
 * has goods from one of these holds. Answers what to add to a row of the reversal for `postRows`, by the line of the source: what waited and what was held of it.
 * `from` says what came in, for the way that is left where a document that took goods can never be reversed.
 */
export const endAllOf = async (ctx: Ctx, source_record: string, document: string, from: 'receipt' | 'movement' | 'customer' | 'customer_movement'): Promise<(source_line: string) => { waiting: number; held: number }> => {
  type Rows = 'erp_inspection' | 'erp_hold';
  const Holds = ctx.api.object('erp_hold');
  const all = (object: Rows, values: Record<string, unknown>, where: Record<string, unknown>) => rowsOf(ctx, object).update(values, { multi: true, where: { source_record, ...where } });
  const sums = async (object: Rows, field: string) => new Map((await rowsOf(ctx, object).aggregate({
    where: { source_record, status: 'cancelled' }, groupBy: ['source_line', 'unit'], aggregations: [{ function: 'sum', field, alias: 'sum' }],
  })).map(({ source_line, sum }) => [source_line as string, sum as number]));
  let [waits, holds] = [new Map<string, number>(), new Map<string, number>()];
  // Rule 219: one that is done does not count for the supplier any more. Without an inspection no hold names the source.
  if (await all('erp_inspection', { source_reversed: true }, {})) {
    if (await all('erp_inspection', { status: 'cancelled' }, { status: { $in: ['open', 'in_progress'] } })) {
      waits = await sums('erp_inspection', 'quantity');
      await refuseMoved(ctx, 'erp_inspection', source_record, { status: 'cancelled' });
    }
    if (await all('erp_hold', { status: 'cancelled' }, {})) {
      const numbers = new Map((await Holds.find({ where: { source_record }, fields: ['id', 'hold_number'], orderBy: [{ field: 'hold_number', order: 'asc' }], limit: 5000 }))
        .map(({ id, hold_number }) => [id, hold_number]));
      const found: Pick<AppRecord<'erp_hold_decision'>, 'id' | 'hold' | 'quantity' | 'document_number' | 'document_record' | 'decision' | 'taken_back'>[] = [];
      for (const some of inChunks([...numbers.keys()], 100))
        found.push(...(await ctx.api.object('erp_hold_decision').find({
          where: { hold: { $in: some }, document_record: { $ne: null }, $or: [{ taken_back: false }, { decision: 'rework' }] },
          fields: ['id', 'hold', 'quantity', 'document_number', 'document_record', 'decision', 'taken_back'], orderBy: [{ field: 'document_number', order: 'asc' }], limit: 5000,
        })));
      // The goods of a rework can all be back while its issue is still posted (rule 214). That one is reversed first too.
      const issues = await byId(ctx, 'erp_material_issue', found.filter(({ taken_back }) => taken_back).map(({ document_record }) => document_record), ['status']);
      const taken = found.filter(({ taken_back, document_record }) => !taken_back || issues.get(document_record!)?.status === 'posted');
      const stuck = await neverReversed(ctx, taken);
      if (stuck.length) {
        const listed = (all: (string | null)[]) => [...new Set(all)].join(', ');
        throw { code: 'HELD_GOODS_TAKEN', reason: 'decided_' + from, params: { document, other: listed(stuck.map(({ document_number }) => document_number)), hold: listed(stuck.map(({ hold }) => numbers.get(hold)!)) } };
      }
      if (taken.length) refuseAll('HELD_GOODS_TAKEN', taken.map(({ hold, document_number }) => ({ reason: 'taken', params: { other: document_number!, hold: numbers.get(hold)! } })), { document });
      holds = await sums('erp_hold', 'left_quantity');
      await refuseMoved(ctx, 'erp_hold', source_record, { left_quantity: { $gt: 0 } });
      await all('erp_hold', { left_quantity: 0, shelf: null }, {});
    }
  }
  return (source_line) => ({ waiting: 0 - (waits.get(source_line) || 0), held: 0 - (holds.get(source_line) || 0) });
};
