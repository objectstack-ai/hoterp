import type { AppRecord, AppRecordWrite } from '@objectstack/spec/data';
import { rowsOf, type Ctx } from '../context.js';
import { fromWhole, inDecimals, whole } from '../quantities.js';
import { byId, inChunks } from '../records.js';
import { refuseAll, type Finding } from '../refusals.js';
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

/** Takes this much, as a whole number, off a hold that was taken, and writes `more` with it. When nothing is left the hold is *decided*. */
export const takeOff = async (ctx: Ctx, hold: Hold, count: number, more: AppRecordWrite<'erp_hold'> = {}): Promise<void> => {
  const left = whole(hold.left_quantity) - count;
  await ctx.api.object('erp_hold').update({ id: hold.id, left_quantity: fromWhole(left), ...(left ? {} : { status: 'decided' }), ...more });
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

/** Writes these decisions, in the `check` of `postRows`. `decision` says which it is, its date and its document. */
export const decideLines = async (ctx: Ctx, taken: TakenOffHold[], decision: Decision): Promise<void> => {
  for (const { hold, ...of } of taken) await writeDecision(ctx, hold, { ...decision, ...of });
};

/**
 * Rule 214, for Reverse: puts the goods of a document back on their holds, marks the decisions as taken back, and answers the ids of the lines whose goods are held again.
 * `object` is that of the lines, `where` finds them.
 */
export const giveBack = async (ctx: Ctx, object: LinesOfHolds, where: Record<string, string>, document_record: string): Promise<Set<string>> => {
  const lines = await rowsOf(ctx, object).find({ where: { ...where, hold: { $ne: null } }, fields: ['id', 'hold', 'base_quantity'], orderBy: [{ field: 'hold', order: 'asc' }], limit: 500 });
  for (const { hold: id, base_quantity } of lines) {
    const hold = (await takeHold(ctx, id))!;
    await ctx.api.object('erp_hold').update({ id, status: 'open', left_quantity: fromWhole(whole(hold.left_quantity) + whole(base_quantity)) });
  }
  if (lines.length) await ctx.api.object('erp_hold_decision').update({ taken_back: true }, { multi: true, where: { document_record } });
  return new Set(lines.map(({ id }) => id));
};

/**
 * One write takes all inspections of the source and one all its holds, in whatever order the database has them, so that a receipt of 500 inspected lines is reversed in few queries.
 * Nobody can meet it halfway: who decides, splits or finishes takes the source first, which the caller has reversed, and Start, a row that is filled in and a line that is posted hold no
 * more than one inspection or one hold.
 */

/**
 * Rule 216, for Reverse of a receipt or a customer's return: cancels what is not done of its inspections, and its holds. Refuses with HELD_GOODS_TAKEN while a posted document
 * has goods from one of these holds. Answers what to add to a row of the reversal for `postRows`, by the line of the source: what waited and what was held of it.
 */
export const endAllOf = async (ctx: Ctx, source_record: string, document: string): Promise<(source_line: string) => { waiting: number; held: number }> => {
  type Rows = 'erp_inspection' | 'erp_hold';
  const Holds = ctx.api.object('erp_hold');
  const all = (object: Rows, values: Record<string, unknown>, where: Record<string, unknown>) => rowsOf(ctx, object).update(values, { multi: true, where: { source_record, ...where } });
  const sums = async (object: Rows, field: string) => new Map((await rowsOf(ctx, object).aggregate({
    where: { source_record, status: 'cancelled' }, groupBy: ['source_line', 'unit'], aggregations: [{ function: 'sum', field, alias: 'sum' }],
  })).map(({ source_line, sum }) => [source_line as string, sum as number]));
  let [waits, holds] = [new Map<string, number>(), new Map<string, number>()];
  // Rule 219: one that is done does not count for the supplier any more. Without an inspection no hold names the source.
  if (await all('erp_inspection', { source_reversed: true }, {})) {
    if (await all('erp_inspection', { status: 'cancelled' }, { status: { $in: ['open', 'in_progress'] } })) waits = await sums('erp_inspection', 'quantity');
    if (await all('erp_hold', { status: 'cancelled' }, {})) {
      const numbers = new Map((await Holds.find({ where: { source_record }, fields: ['id', 'hold_number'], orderBy: [{ field: 'hold_number', order: 'asc' }], limit: 5000 }))
        .map(({ id, hold_number }) => [id, hold_number]));
      const found: Pick<AppRecord<'erp_hold_decision'>, 'hold' | 'document_number' | 'document_record' | 'decision' | 'taken_back'>[] = [];
      for (const some of inChunks([...numbers.keys()], 100))
        found.push(...(await ctx.api.object('erp_hold_decision').find({
          where: { hold: { $in: some }, document_record: { $ne: null }, $or: [{ taken_back: false }, { decision: 'rework' }] },
          fields: ['id', 'hold', 'document_number', 'document_record', 'decision', 'taken_back'], orderBy: [{ field: 'document_number', order: 'asc' }], limit: 5000,
        })));
      // The goods of a rework can all be back while its issue is still posted (rule 214). That one is reversed first too.
      const issues = await byId(ctx, 'erp_material_issue', found.filter(({ taken_back }) => taken_back).map(({ document_record }) => document_record), ['status']);
      const taken = found.filter(({ taken_back, document_record }) => !taken_back || issues.get(document_record!)?.status === 'posted');
      if (taken.length) refuseAll('HELD_GOODS_TAKEN', taken.map(({ hold, document_number }) => ({ reason: 'taken', params: { other: document_number!, hold: numbers.get(hold)! } })), { document });
      holds = await sums('erp_hold', 'left_quantity');
      await all('erp_hold', { left_quantity: 0 }, {});
    }
  }
  return (source_line) => ({ waiting: 0 - (waits.get(source_line) || 0), held: 0 - (holds.get(source_line) || 0) });
};
