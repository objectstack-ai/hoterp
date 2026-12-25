/**
 * What takes goods off a hold and puts them back on it: rules 213, 214 and 216 of docs/stages/06-quality/design.md. For the decisions, for Post and Reverse of the documents that a
 * decision makes, and for Reverse of the document that goods came with. The source texts go behind the posting routine and `QUALITY_LOCKS`. ⛔ Never copy them by hand.
 *
 * ⛔ Call them after the orders are taken and before `postRows`. *Held* on the balance is changed by the caller, in the rows it hands to `postRows`.
 */
export interface Held {
  /** Takes this much, as a whole number, off a hold that was taken, and writes `more` with it. When nothing is left the hold is *decided*. */
  takeOff(hold: Record<string, unknown>, count: number, more?: Record<string, unknown>): Promise<void>;
  /** Writes what was decided, in the `check` of `postRows`. `quantity` as a whole number. */
  writeDecision(hold: Record<string, unknown>, decision: { quantity: number } & Record<string, unknown>): Promise<void>;
}

/** Goods of a hold that a document takes. */
export interface TakenOffHold {
  hold: Record<string, unknown>;
  /** As a whole number. */
  quantity: number;
  decided_by: string;
}
export interface HeldLines {
  /**
   * Rule 214, for Post: takes the holds that lines name, and off them what the lines take. Refuses with HELD_LINE_STAYS when a line or its document is not what the decision made
   * any more, and with HELD_GOODS_GONE when the hold has less. `lines` are those that `checkLines` answers. `stays` says whether type and reason of the document are still
   * those of the decision, `warehouse` is where the goods leave.
   */
  takeHeldLines(lines: unknown[], document: { stays: boolean; warehouse: string | null }): Promise<TakenOffHold[]>;
  /** Writes these decisions, in the `check` of `postRows`. `decision` says which it is, its date and its document. */
  decideLines(taken: TakenOffHold[], decision: Record<string, unknown>): Promise<void>;
}
export interface GiveBack {
  /**
   * Rule 214, for Reverse: puts the goods of a document back on their holds, marks the decisions as taken back, and answers the ids of the lines whose goods are held again.
   * `Line` is `ctx.api.object(…)` of the lines, `where` finds them.
   */
  giveBack(Line: unknown, where: Record<string, string>, document_record: string): Promise<Set<string>>;
}

export interface EndOfSource {
  /**
   * Rule 216, for Reverse of a receipt or a customer's return: cancels what is not done of its inspections, and its holds. Refuses with HELD_GOODS_TAKEN while a posted document
   * has goods from one of these holds. Answers what to add to a row of the reversal for `postRows`, by the line of the source: what waited and what was held of it.
   */
  endAllOf(source_record: string, document: string): Promise<(source_line: string) => { waiting: number; held: number }>;
}

export const HELD = `
const takeOff = (hold, count, more = {}) => {
  const left = whole(hold.left_quantity) - count;
  return ctx.api.object('erp_hold').update({ id: hold.id, left_quantity: fromWhole(left), ...(left ? {} : { status: 'decided' }), ...more });
};
const writeDecision = (hold, { quantity, ...decision }) =>
  ctx.api.object('erp_hold_decision').insert({ hold: hold.id, unit: hold.unit, quantity: fromWhole(quantity), taken_back: false, ...decision });
`;

export const HELD_LINES = `${HELD}
const takeHeldLines = async (lines, { stays, warehouse }) => {
  const taken = [];
  const gone = [];
  for (const { line, item, base_quantity } of lines.filter(({ line }) => line.hold).sort((a, b) => (a.line.hold < b.line.hold ? -1 : 1))) {
    const hold = await takeHold(line.hold);
    const params = { line: String(line.line_number), hold: hold.hold_number };
    if (!stays || hold.warehouse !== warehouse) throw { code: 'HELD_LINE_STAYS', reason: 'document', params };
    if (line.item !== hold.item || (line.batch || null) !== (hold.batch || null)) throw { code: 'HELD_LINE_STAYS', params };
    const [quantity, left] = [whole(base_quantity), whole(hold.left_quantity)];
    if (hold.status !== 'open') gone.push({ reason: hold.status, params });
    else if (quantity > left) gone.push({ reason: 'less', params: { ...params, left: inDecimals(left, Number(item.decimals)), item: item.code } });
    else {
      await takeOff(hold, quantity);
      // Whoever made the draft has decided, whoever posts it.
      taken.push({ hold, quantity, decided_by: line.created_by || ctx.user.id });
    }
  }
  if (gone.length) refuseAll('HELD_GOODS_GONE', gone);
  return taken;
};
const decideLines = async (taken, decision) => {
  for (const { hold, ...of } of taken) await writeDecision(hold, { ...decision, ...of });
};
`;

export const GIVE_BACK = `
const giveBack = async (Line, where, document_record) => {
  const lines = await Line.find({ where: { ...where, hold: { $ne: null } }, fields: ['id', 'hold', 'base_quantity'], orderBy: [{ field: 'hold', order: 'asc' }], limit: 500 });
  for (const { hold: id, base_quantity } of lines) {
    const hold = await takeHold(id);
    await ctx.api.object('erp_hold').update({ id, status: 'open', left_quantity: fromWhole(whole(hold.left_quantity) + whole(base_quantity)) });
  }
  if (lines.length) await ctx.api.object('erp_hold_decision').update({ taken_back: true }, { multi: true, where: { document_record } });
  return new Set(lines.map(({ id }) => id));
};
`;

/**
 * One write takes all inspections of the source and one all its holds, in whatever order the database has them, so that a receipt of 500 inspected lines is reversed in few queries.
 * Nobody can meet it halfway: who decides, splits or finishes takes the source first, which the caller has reversed, and Start, a row that is filled in and a line that is posted hold no
 * more than one inspection or one hold.
 */
export const END_OF_SOURCE = `
const endAllOf = async (source_record, document) => {
  const [Inspection, Hold] = [ctx.api.object('erp_inspection'), ctx.api.object('erp_hold')];
  const all = (Rows, values, where) => Rows.update(values, { multi: true, where: { source_record, ...where } });
  const sums = async (Rows, field) => new Map((await Rows.aggregate({
    where: { source_record, status: 'cancelled' }, groupBy: ['source_line', 'unit'], aggregations: [{ function: 'sum', field, alias: 'sum' }],
  })).map(({ source_line, sum }) => [source_line, sum]));
  let [waits, holds] = [new Map(), new Map()];
  // Rule 219: one that is done does not count for the supplier any more. Without an inspection no hold names the source.
  if (await all(Inspection, { source_reversed: true }, {})) {
    if (await all(Inspection, { status: 'cancelled' }, { status: { $in: ['open', 'in_progress'] } })) waits = await sums(Inspection, 'quantity');
    if (await all(Hold, { status: 'cancelled' }, {})) {
      const numbers = new Map((await Hold.find({ where: { source_record }, fields: ['id', 'hold_number'], orderBy: [{ field: 'hold_number', order: 'asc' }], limit: 5000 }))
        .map(({ id, hold_number }) => [id, hold_number]));
      const taken = [];
      for (const some of inChunks([...numbers.keys()], 100))
        taken.push(...(await ctx.api.object('erp_hold_decision').find({
          where: { hold: { $in: some }, taken_back: false, document_record: { $ne: null } }, fields: ['id', 'hold', 'document_number'], orderBy: [{ field: 'document_number', order: 'asc' }], limit: 5000,
        })));
      if (taken.length) refuseAll('HELD_GOODS_TAKEN', taken.map(({ hold, document_number }) => ({ reason: 'taken', params: { other: document_number, hold: numbers.get(hold) } })), { document });
      holds = await sums(Hold, 'left_quantity');
      await all(Hold, { left_quantity: 0 }, {});
    }
  }
  return (source_line) => ({ waiting: 0 - (waits.get(source_line) || 0), held: 0 - (holds.get(source_line) || 0) });
};
`;
