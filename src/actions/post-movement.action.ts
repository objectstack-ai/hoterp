import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { UNUSED_ON } from '../hooks/stock-movement.hook.js';
import { HOLD_AT_ISSUE } from '../money/credit-limit.js';
import { TO_BILL } from '../money/to-bill.js';
import { ISSUE_REASONS, OTHER_REASON, RECEIPT_REASONS } from '../objects/stock-reasons.js';
import { LINE_CHECKS, LINE_REFUSALS } from '../posting/lines.js';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';
import { HELD_LINES } from '../quality/held.js';
import { QUALITY_LOCKS } from '../quality/locks.js';
import { MAKE_INSPECTIONS } from '../quality/inspecting.js';
import { toInspectMessages, WHAT_IS_INSPECTED } from '../quality/what-is-inspected.js';

const REASONS = {
  receipt: [...RECEIPT_REASONS, OTHER_REASON].map(({ value }) => value),
  issue: [...ISSUE_REASONS, OTHER_REASON].map(({ value }) => value),
};

/**
 * Posts one movement. Whatever it refuses, it refuses by what it reads after the status has changed: a header or a line changed
 * before that is seen here, and one changed later is refused by the hooks (rule 8).
 *
 * The body has the system's rights, so it checks for the caller that they may see the movement, which the platform read as the caller
 * for `ctx.record`, and that they may post its reason.
 */
const POST = `
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
const Movement = ctx.api.object('erp_stock_movement');
const Line = ctx.api.object('erp_stock_movement_line');
const id = ctx.recordId;
const REASONS = ${JSON.stringify(REASONS)};
${UNUSED_ON}

/** Reads the movement and checks all that needs no ledger. Answers its lines, their base quantities, and the ledger rows. */
const read = async () => {
  const movement = await Movement.findOne({ where: { id } });
  if (!movement) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { movement_type: type, movement_number: document, reason } = movement;
  const date = String(movement.movement_date).slice(0, 10);
  const today = String(movement.today).slice(0, 10);
  if (type !== 'transfer' && !REASONS[type].includes(reason)) throw { code: 'REASON_NOT_OF_TYPE', params: { document } };
  if (type !== 'transfer' && CORRECTIONS[reason] && !callerMay('erp_post_correction'))
    throw { code: 'REASON_NOT_ALLOWED' };
  if (type !== 'transfer' && reason === 'other' && !(movement.note || '').trim()) throw { code: 'NOTE_MISSING', params: { document } };

  const from = type === 'receipt' ? null : movement.from_warehouse;
  const to = type === 'issue' ? null : movement.to_warehouse;
  if ((!from && type !== 'receipt') || (!to && type !== 'issue')) throw { code: 'WAREHOUSE_MISSING', params: { document } };
  const warehouses = await byId('erp_warehouse', [from, to]);
  if (from === to) throw { code: 'SAME_WAREHOUSE', params: { warehouse: warehouses.get(from).code } };
  refuseInactive(warehouses);
  refuseFuture(date, today);

  const lines = await checkLines(await linesToPost(Line, { stock_movement: id }, document), {
    date, today, reason, issue: type === 'issue', activeItems: type === 'receipt',
  });
  const plans = await plansFor(type === 'receipt' ? reason : null, movement.supplier, lines.map(({ item }) => item));
  const rows = [];
  for (const { line, item, base_quantity } of lines) {
    const row = {
      item: line.item, batch: line.batch, unit: item.base_unit, date, reason: type === 'transfer' ? 'transfer' : reason,
      source: { object: 'erp_stock_movement', record: id, line: line.id, line_number: line.line_number, document_number: document },
    };
    if (from) rows.push({ ...row, warehouse: from, quantity: -base_quantity, held: line.hold ? -base_quantity : 0 });
    if (to) rows.push({ ...row, warehouse: to, quantity: base_quantity, ...waitsBy(plans, line.item, base_quantity) });
  }
  const inspections = inspectionsOf(rows, plans, movement);
  // Rule 214: what *Return to Supplier* made.
  const heldFrom = { stays: type === 'issue' && reason === 'returned_to_supplier', warehouse: from };
  return { movement, today, date, machine: movement.equipment, lines, rows, heldFrom, inspections, unused: unusedOn(movement).filter((field) => movement[field] != null) };
};

// Goods that come in may need a balance row. What goes out of a batch may need the lock row of its item, when the batch came in before there were such
// rows. A movement that is refused gets none, or its item could not be deleted any more.
const needsBalances = async () =>
  ctx.record.movement_type !== 'issue' || Boolean(await Line.findOne({ where: { stock_movement: id, batch: { $ne: null } }, fields: ['id'] }));
if (ctx.record.status === 'draft' && (await needsBalances())) {
  const draft = await read().catch((refusal) => { if (refusal && refusal.code) return null; throw refusal; });
  if (draft) await createMissingBalances(draft.rows);
}
return ctx.api.transaction(async () => {
  const posted = await Movement.update({ status: 'posted' }, { multi: true, where: { id, status: 'draft' } }).catch(async (error) => {
    // The platform checks reason and warehouse too, in words for a developer.
    if (error && error.code === 'VALIDATION_FAILED') await read();
    throw error;
  });
  if (posted !== 1) {
    const movement = await Movement.findOne({ where: { id } });
    throw movement ? { code: 'ALREADY_POSTED', params: { document: movement.movement_number } } : { code: 'DOCUMENT_NOT_FOUND' };
  }
  const { movement, today, date, machine, lines, rows, heldFrom, inspections, unused } = await read();${HOLD_AT_ISSUE}
  const taken = await takeHeldLines(lines, heldFrom);
  const overtaken = await postRows({ today, date, rows, atPosting: (posted_at) => Movement.update({ id, posted_at }), check: async () => {
    await decideLines(taken, {
      decision: 'return_to_supplier', decided_on: date, note: movement.note,
      document_object: 'erp_stock_movement', document_record: id, document_number: movement.movement_number,
    });
    await makeInspections(inspections);
  } });
  if (unused.length) await Movement.update({ id, ...Object.fromEntries(unused.map((field) => [field, null])) });
  // The line hook has computed them as the line was saved. Only a unit that holds something else by now makes a difference (rule 3).
  for (const { line, base_units_per_unit, base_quantity } of lines)
    if (whole(line.base_units_per_unit) !== whole(base_units_per_unit) || whole(line.base_quantity) !== whole(base_quantity))
      await Line.update({ id: line.id, base_units_per_unit, base_quantity });
  // Goods that are sold or bought without an order are to bill from now on.
  // One statement for all lines with the same quantity.
  const toBill = new Map();
  for (const { line, base_quantity } of lines) {
    const values = plainToBill({ ...line, base_quantity }, movement);
    if (!values.to_bill_quantity) continue;
    if (!toBill.has(values.to_bill_quantity)) toBill.set(values.to_bill_quantity, { values, ids: [] });
    toBill.get(values.to_bill_quantity).ids.push(line.id);
  }
  for (const { values, ids } of toBill.values()) await Line.update(values, { multi: true, where: { id: { $in: ids } } });
  // For the reports of parts. In one statement, which only a movement for a machine needs.
  if (machine && !unused.includes('equipment')) await Line.update({ machine_date: date }, { multi: true, where: { stock_movement: id } });
  return postedAnswer(overtaken, inspections.length);
}, { require: true });
`;

export const PostMovement = defineAction({
  name: 'erp_post_movement',
  label: 'Post',
  objectName: 'erp_stock_movement',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_post_movement'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Post {{ record.movement_number }}? A posted movement can no longer be changed, only reversed.',
  successMessage: '{{ record.movement_number }} is posted.',
  outcomeMessages: {
    count_again:
      '{{ record.movement_number }} is posted. What it moved may already have been part of a count, so count these again: {{ result.count_again }}.',
    ...toInspectMessages('movement_number'),
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Posts a draft stock movement (receipt, issue or transfer): changes what is on hand and writes the stock ledger. A posted movement cannot be edited, only reversed. When it answers `count_again`, the goods it names have to be counted again. `to_inspect` is the number of lines whose goods nobody can use before they are inspected.',
  },
  refusals: refusals(
    'DOCUMENT_NOT_FOUND',
    'REASON_NOT_ALLOWED',
    'REASON_NOT_OF_TYPE',
    'NOTE_MISSING',
    'WAREHOUSE_MISSING',
    'ALREADY_POSTED',
    'SAME_WAREHOUSE',
    'CUSTOMER_ON_HOLD',
    'DOCUMENT_BUSY',
    'HELD_LINE_STAYS',
    'HELD_GOODS_GONE',
    ...LINE_REFUSALS,
    ...POSTING_REFUSALS,
  ),
  body: postingBody(LINE_CHECKS + QUALITY_LOCKS + HELD_LINES + MAKE_INSPECTIONS + WHAT_IS_INSPECTED + TO_BILL + POST),
});
