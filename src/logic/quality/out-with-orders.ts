import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { fromWhole, inDecimals, whole } from '../quantities.js';
import { allOf, byId, compare } from '../records.js';
import { refuseAll, type Finding } from '../refusals.js';
import { takeOff, type Hold } from './held.js';
import { takeHold } from './locks.js';

/**
 * What *Rework* gave out to a work order and the workshop brings back is held again: the end of rule 214 of docs/stages/06-quality/design.md. For *Return* of an order, and for Post
 * and Reverse of issues, returns and reports.
 *
 * What is *out* is counted from the posted issues and returns, by material of the order: the decisions *Rework* that are in force on the hold come to the same. A return that was posted
 * before it could name a hold brought nothing back to one, and stays as it is.
 *
 * ⛔ Call these after the order is taken, so that what is out stays as it is read, and before `postRows`, but for what says that it belongs in its `check`. *Held* on the
 * balance is changed by the caller, in the rows it hands to `postRows`. All counts are whole numbers.
 */

/** What a return took off a decision, as its line keeps it for its own reversal (`taken_off`). *Return* writes an empty list, by which a line that gives back is known before it is posted. */
interface TakenOff {
  decision: string;
  quantity: number;
}

/** What one hold has out with one material of the order. */
export interface OutOfHold {
  hold: string;
  hold_number: string;
  /** Of the hold. */
  warehouse: string;
  material: string;
  batch: string | null;
  count: number;
  /** The issues that gave it out. */
  issues: string[];
}

/** What a posted return brought back to a hold. */
interface BroughtBack {
  issue_number: string;
  taken_off: TakenOff[];
}

/** `except` is the document that is being posted: its status has changed already. What came back in full stays in the list, with a count of zero. */
export const outWith = async (ctx: Ctx, work_order: string, except?: string): Promise<{ out: OutOfHold[]; returns: BroughtBack[] }> => {
  const lines = (await allOf(
    ctx, 'erp_material_issue_line', { hold: { $ne: null }, material_issue: { work_order, status: 'posted' } }, ['material_issue', 'material', 'batch', 'base_quantity', 'hold', 'taken_off'],
  )).filter(({ material_issue }) => material_issue !== except);
  const documents = await byId(ctx, 'erp_material_issue', lines.map(({ material_issue }) => material_issue), ['kind', 'issue_number']);
  const holds = await byId(ctx, 'erp_hold', lines.map(({ hold }) => hold), ['hold_number', 'warehouse']);
  const found = new Map<string, OutOfHold>();
  const returns: BroughtBack[] = [];
  for (const { material_issue, material, batch, base_quantity, hold: id, taken_off } of lines) {
    const { kind, issue_number } = documents.get(material_issue)!;
    const { hold_number, warehouse } = holds.get(id!)!;
    const key = material + '|' + id;
    const one = found.get(key) || { hold: id!, hold_number: hold_number!, warehouse: warehouse!, material: material!, batch: batch || null, count: 0, issues: [] };
    found.set(key, one);
    if (kind === 'issue') {
      one.count += whole(base_quantity);
      one.issues.push(material_issue);
    } else {
      one.count -= whole(base_quantity);
      returns.push({ issue_number: issue_number!, taken_off: (taken_off || []) as TakenOff[] });
    }
  }
  return { out: [...found.values()].sort((a, b) => compare(a.hold_number, b.hold_number)), returns };
};

export const sumOut = (out: { count: number }[]): number => out.reduce((sum, { count }) => sum + count, 0);

/** The numbers of the holds that have something out, for a refusal. */
export const holdsOf = (out: OutOfHold[]): string => [...new Set(out.filter(({ count }) => count > 0).map(({ hold_number }) => hold_number))].join(', ');

/**
 * For a reversal: refuses when the order would have used less of a material, or of a batch of it, than holds have out with it. `used` is what is left of that. Ask only about what the
 * reversal itself lowers, so that an order whose goods came back before a return could name a hold is not stopped by it.
 */
export const refuseLessThanOut = (out: OutOfHold[], used: number, item: { code: string; decimals: unknown }, params: { document: string; order: string }): void => {
  const count = sumOut(out);
  const inWords = (some: number) => inDecimals(some, Number(item.decimals));
  if (used < count) throw { code: 'OUT_FROM_HOLD', reason: 'reversing', params: { ...params, item: item.code, used: inWords(used), out: inWords(count), holds: holdsOf(out) } };
};

/** For Reverse of an issue: refuses when a return has lowered one of its decisions, and names the return. */
export const refuseLowered = async (ctx: Ctx, document_record: string, document: string, returns: BroughtBack[]): Promise<void> => {
  if (!returns.length) return;
  const own = new Set((await allOf(ctx, 'erp_hold_decision', { document_record }, ['document_record'])).map(({ id }) => id));
  const lowered = returns.filter(({ taken_off }) => taken_off.some(({ decision }) => own.has(decision)));
  if (lowered.length) throw { code: 'OUT_FROM_HOLD', reason: 'returned', params: { document, returns: [...new Set(lowered.map(({ issue_number }) => issue_number))].sort().join(', ') } };
};

/** A line of a return as `checkLines` answers it, with the material that it comes back from. */
interface Returned {
  line: { id: string; hold?: string | null; line_number: number | null; item: string; batch?: string | null };
  item: { code: string; decimals: unknown };
  base_quantity: number;
  material: { id: string };
}
interface HeldAgain {
  hold: string;
  line: string;
  quantity: number;
  /** The shelf that the hold names now, or none when nothing was left of it: the goods come to it. */
  shelf: string | null;
  /** The issues whose decisions go down by it. */
  issues: string[];
}

/** For Post of a return: takes the holds that its lines name, and puts back on them what the lines bring. That no more comes back than is out, the caller has seen. */
export const takeBackToHolds = async (ctx: Ctx, lines: Returned[], out: OutOfHold[], warehouse: string | null): Promise<HeldAgain[]> => {
  const again: HeldAgain[] = [];
  for (const { line, material, base_quantity } of lines.filter(({ line }) => line.hold).sort((a, b) => compare(a.line.hold!, b.line.hold!))) {
    const hold = (await takeHold(ctx, line.hold!))!;
    const params = { line: String(line.line_number), hold: hold.hold_number! };
    if (hold.warehouse !== warehouse) throw { code: 'HELD_LINE_STAYS', reason: 'back_document', params };
    if (line.item !== hold.item || (line.batch || null) !== (hold.batch || null)) throw { code: 'HELD_LINE_STAYS', reason: 'back', params };
    // An issue that is posted keeps what it came with from being reversed: rule 216.
    if (hold.status === 'cancelled') throw { code: 'HELD_GOODS_GONE', reason: 'cancelled', params };
    const quantity = whole(base_quantity);
    await ctx.api.object('erp_hold').update({ id: hold.id, status: 'open', left_quantity: fromWhole(whole(hold.left_quantity) + quantity) });
    again.push({ hold: hold.id, line: line.id, quantity, shelf: hold.shelf || null, issues: out.find((one) => one.hold === hold.id && one.material === material.id)!.issues });
  }
  return again;
};

/** Lowers the decisions of these goods, the newest first, in the `check` of `postRows`. Answers by line what it took off each. */
export const lowerDecisions = async (ctx: Ctx, again: HeldAgain[]): Promise<Map<string, TakenOff[]>> => {
  const Decisions = ctx.api.object('erp_hold_decision');
  const taken = new Map<string, TakenOff[]>();
  for (const { hold, line, quantity, issues } of again) {
    const inForce = (await allOf(ctx, 'erp_hold_decision', { hold, decision: 'rework', taken_back: false }, ['quantity', 'document_record', 'document_number', 'created_at']))
      .filter(({ document_record }) => issues.includes(document_record!))
      .sort((a, b) => Number(new Date(b.created_at!)) - Number(new Date(a.created_at!)) || compare(b.document_number!, a.document_number!));
    const off: TakenOff[] = [];
    let rest = quantity;
    for (const { id, quantity: decided } of inForce) {
      const some = Math.min(rest, whole(decided));
      if (!some) break;
      const left = whole(decided) - some;
      await Decisions.update({ id, quantity: fromWhole(left), ...(left ? {} : { taken_back: true }) });
      off.push({ decision: id, quantity: fromWhole(some) });
      rest -= some;
    }
    if (rest) throw new Error('More comes back to a hold than its decisions gave out');
    taken.set(line, off);
  }
  return taken;
};

/** A line of a posted return that is reversed. */
type ReturnLine = Pick<AppRecord<'erp_material_issue_line'>, 'id' | 'line_number' | 'hold' | 'base_quantity' | 'taken_off'>;

/** For Reverse of a return: takes off the holds again what its lines brought. Refuses when less than that is left on one, and answers by line from which shelf they go. `itemOf` answers the item of a hold. */
export const takeOffAgain = async (ctx: Ctx, lines: ReturnLine[], itemOf: (hold: Hold) => { code: string; decimals: unknown }, document: string): Promise<Map<string, string | null>> => {
  const shelves = new Map<string, string | null>();
  const back = lines.filter(({ hold }) => hold).sort((a, b) => compare(a.hold!, b.hold!));
  const gone: Finding[] = [];
  for (const { id: line, hold: id, base_quantity } of back) {
    const hold = (await takeHold(ctx, id!))!;
    shelves.set(line, hold.shelf || null);
    const [left, quantity] = [whole(hold.left_quantity), whole(base_quantity)];
    if (hold.status === 'open' && quantity <= left) {
      await takeOff(ctx, hold, quantity);
      continue;
    }
    const item = itemOf(hold);
    const inWords = (count: number) => inDecimals(count, Number(item.decimals));
    gone.push({ reason: left ? 'reversing_less' : 'reversing', params: { hold: hold.hold_number!, item: item.code, quantity: inWords(quantity), left: inWords(left) } });
  }
  if (gone.length) refuseAll('HELD_GOODS_GONE', gone, { document });
  return shelves;
};

/** Puts back on the decisions what this return took off them, in the `check` of `postRows`. They are in force again. */
export const raiseDecisions = async (ctx: Ctx, lines: ReturnLine[]): Promise<void> => {
  const off = lines.flatMap(({ taken_off }) => (taken_off || []) as TakenOff[]);
  for (const { decision, quantity } of off) {
    const now = (await ctx.api.object('erp_hold_decision').findOne({ where: { id: decision } }))!;
    await ctx.api.object('erp_hold_decision').update({ id: decision, quantity: fromWhole(whole(now.quantity) + whole(quantity)), taken_back: false });
  }
};
