import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { ISSUE_REASONS, OTHER_REASON, RECEIPT_REASONS } from '../../objects/stock-reasons.js';
import { refuseWaitingAtPress, takeAsShown, withApproval } from '../approvals/approve.js';
import { shownLines, type ShownLines } from '../approvals/lines-shown.js';
import { approvalOfMovement, STOCK_MOVEMENT } from '../approvals/movements.js';
import { callerMay } from '../context.js';
import { dayText } from '../days.js';
import { holdAtIssue } from '../money/credit-limit.js';
import { plainToBill } from '../money/to-bill.js';
import { refuseUnseen } from '../pressed.js';
import { decideLines, fromHolds, takeHeldLines } from '../quality/held.js';
import { makeInspections } from '../quality/inspecting.js';
import { inspectionsOf, plansFor, postedAnswer, waitsBy } from '../quality/what-is-inspected.js';
import { whole } from '../quantities.js';
import { checkShelvesOfLines } from '../shelves/shelf-on-line.js';
import { byId } from '../records.js';
import { checkLines, linesToPost, type LineToCheck } from './lines.js';
import { unusedOn, type MovementAsIs } from './movement-as-saved.js';
import { CORRECTIONS, createMissingBalances, postRows, refuseFuture, refuseInactive, type PostingRow } from './posting.js';

type Line = AppRecord<'erp_stock_movement_line'> & LineToCheck;
const valuesOf = (reasons: { value: string }[]) => [...reasons, OTHER_REASON].map(({ value }) => value);
/** The reasons that each type of movement can have. */
const REASONS = { receipt: valuesOf(RECEIPT_REASONS), issue: valuesOf(ISSUE_REASONS) };

/**
 * The button *Post* of a movement. Posts one movement. Whatever it refuses, it refuses by what it reads after the status has changed: a header or a line changed
 * before that is seen here, and one changed later is refused by the hooks (rule 8). For an issue and a transfer somebody else may have to agree: rule 343 of docs/stages/07/design.md.
 */
export const postMovement = async (input: ShownLines, ctx: ActionContext<'erp_stock_movement', unknown>) => {
  refuseUnseen(ctx);
  const id = ctx.recordId!;
  /** Reads the movement and checks all that needs no ledger. Answers its lines, their base quantities, and the ledger rows. */
  const read = async () => {
    const movement = await ctx.api.object('erp_stock_movement').findOne({ where: { id } });
    if (!movement) throw { code: 'DOCUMENT_NOT_FOUND' };
    const type = movement.movement_type!;
    const document = movement.movement_number!;
    // A transfer has none.
    const reason = movement.reason!;
    const date = dayText(movement.movement_date);
    const today = dayText(movement.today);
    if (type !== 'transfer' && !REASONS[type].includes(reason)) throw { code: 'REASON_NOT_OF_TYPE', params: { document } };
    if (type !== 'transfer' && CORRECTIONS[reason] && !callerMay(ctx, 'erp_post_correction'))
      throw { code: 'REASON_NOT_ALLOWED' };
    if (type !== 'transfer' && reason === 'other' && !(movement.note || '').trim()) throw { code: 'NOTE_MISSING', params: { document } };

    const from = type === 'receipt' ? null : movement.from_warehouse;
    const to = type === 'issue' ? null : movement.to_warehouse;
    if ((!from && type !== 'receipt') || (!to && type !== 'issue')) throw { code: 'WAREHOUSE_MISSING', params: { document } };
    const warehouses = await byId(ctx, 'erp_warehouse', [from, to]);
    const lines_ = await linesToPost(ctx, 'erp_stock_movement_line', { stock_movement: id }, document) as Line[];
    // Rule 383 of docs/stages/07/design.md: a transfer may stay in one warehouse when every line goes from one shelf to another, or onto or off one.
    const within = from === to;
    const stays = within ? lines_.find(({ shelf, to_shelf }) => (shelf || null) === (to_shelf || null)) : undefined;
    if (stays) throw { code: 'SAME_WAREHOUSE', ...(lines_.some(({ shelf, to_shelf }) => shelf || to_shelf) ? { reason: 'shelf' } : {}), params: { warehouse: warehouses.get(from!)!.code, line: String(stays.line_number) } };
    refuseInactive(warehouses);
    refuseFuture(date, today);

    const lines = await checkLines(ctx, lines_, {
      date, today, reason, issue: type === 'issue', activeItems: type === 'receipt', corrects: movement.corrects,
    });
    const plans = await plansFor(ctx, type === 'receipt' ? reason : null, movement.supplier, lines.map(({ item }) => item));
    await checkShelvesOfLines(ctx, lines_, { warehouse: from ?? to, comesIn: !from, ...(from && to ? { to } : {}) });
    const rows: PostingRow[] = [];
    for (const { line, item, base_quantity } of lines) {
      const row = {
        item: line.item, batch: line.batch!, unit: item.base_unit, date, reason: within ? 'moved_within' : type === 'transfer' ? 'transfer' : reason,
        source: { object: 'erp_stock_movement', record: id, line: line.id, line_number: line.line_number, document_number: document },
      };
      if (from) rows.push({ ...row, warehouse: from, shelf: line.shelf, quantity: -base_quantity, held: line.hold ? -base_quantity : 0 });
      if (to) rows.push({ ...row, warehouse: to, shelf: from ? line.to_shelf : line.shelf, quantity: base_quantity, ...waitsBy(plans, line.item, base_quantity) });
    }
    const inspections = inspectionsOf(rows, plans, movement);
    // Rule 214: what *Return to Supplier* made.
    const heldFrom = { stays: type === 'issue' && reason === 'returned_to_supplier', warehouse: from };
    return { movement, today, date, machine: movement.equipment, lines, rows, heldFrom, inspections, unused: unusedOn(movement as MovementAsIs).filter((field) => movement[field] != null) };
  };
  // Goods that come in may need a balance row. What goes out of a batch may need the lock row of its item, when the batch came in before there were such
  // rows. A movement that is refused gets none, or its item could not be deleted any more.
  const needsBalances = async () =>
    ctx.record!.movement_type !== 'issue' || Boolean(await ctx.api.object('erp_stock_movement_line').findOne({ where: { stock_movement: id, $or: [{ batch: { $ne: null } }, { shelf: { $ne: null } }] }, fields: ['id'] }));
  if (ctx.record!.status === 'draft' && (await needsBalances())) {
    const draft = await read().catch((refusal: { code?: string } | null) => { if (refusal && refusal.code) return null; throw refusal; });
    if (draft) await createMissingBalances(ctx, draft.rows);
  }
  return withApproval(ctx, STOCK_MOVEMENT, id, shownLines(input), (press) => ctx.api.transaction(async () => {
    const posted = await takeAsShown(press, async (where) => (await ctx.api.object('erp_stock_movement').update({ status: 'posted' }, { multi: true, where: { id, status: 'draft', ...where } })) === 1).catch(async (error: { code?: string } | null) => {
      // The platform checks reason and warehouse too, in words for a developer.
      if (error && error.code === 'VALIDATION_FAILED') await read();
      throw error;
    });
    if (!posted) {
      const movement = await ctx.api.object('erp_stock_movement').findOne({ where: { id } });
      throw movement ? { code: 'ALREADY_POSTED', params: { document: movement.movement_number! } } : { code: 'DOCUMENT_NOT_FOUND' };
    }
    const { movement, today, date, machine, lines, rows, heldFrom, inspections, unused } = await read();
    await refuseWaitingAtPress(ctx, press, STOCK_MOVEMENT, movement);
    let approval: Record<string, unknown> = {};
    await holdAtIssue(ctx, movement);
    const taken = await takeHeldLines(ctx, lines, heldFrom);
    fromHolds(rows, lines, taken);
    const overtaken = await postRows(ctx, { today, date, rows, atPosting: async (posted_at) => { await ctx.api.object('erp_stock_movement').update({ id, posted_at }); }, check: async () => {
      approval = await approvalOfMovement(ctx, press, movement, lines);
      await decideLines(ctx, taken, {
        decision: 'return_to_supplier', decided_on: date, note: movement.note,
        document_object: 'erp_stock_movement', document_record: id, document_number: movement.movement_number!,
      });
      await makeInspections(ctx, inspections);
    } });
    const also = { ...Object.fromEntries(unused.map((field) => [field, null])), ...approval };
    if (Object.keys(also).length) await ctx.api.object('erp_stock_movement').update({ id, ...also });
    // The line hook has computed them as the line was saved. Only a unit that holds something else by now makes a difference (rule 3).
    for (const { line, base_units_per_unit, base_quantity } of lines)
      if (whole(line.base_units_per_unit) !== whole(base_units_per_unit) || whole(line.base_quantity) !== whole(base_quantity))
        await ctx.api.object('erp_stock_movement_line').update({ id: line.id, base_units_per_unit, base_quantity });
    // Goods that are sold or bought without an order are to bill from now on. One statement for all lines with the same quantity.
    const toBill = new Map<number, { values: ReturnType<typeof plainToBill>; ids: string[] }>();
    for (const { line, base_quantity } of lines) {
      const values = plainToBill({ ...line, base_quantity }, movement);
      if (!values.to_bill_quantity) continue;
      if (!toBill.has(values.to_bill_quantity)) toBill.set(values.to_bill_quantity, { values, ids: [] });
      toBill.get(values.to_bill_quantity)!.ids.push(line.id);
    }
    for (const { values, ids } of toBill.values()) await ctx.api.object('erp_stock_movement_line').update(values, { multi: true, where: { id: { $in: ids } } });
    // For the reports of parts. In one statement, which only a movement for a machine needs.
    if (machine && !unused.includes('equipment')) await ctx.api.object('erp_stock_movement_line').update({ machine_date: date }, { multi: true, where: { stock_movement: id } });
    const answer = await postedAnswer(ctx, overtaken, inspections.length);
    // Only a receipt brings goods to inspect, and nobody approves one.
    return press.approvedByPressing ? { ...answer, outcome: answer.outcome ? 'approved_and_count_again' : 'approved', lines: String(lines.length) } : answer;
  }, { require: true }));
};
