import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { BILLED_ON_MOVEMENT } from '../money/sales-bills.js';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';
import { END_OF_SOURCE, GIVE_BACK } from '../quality/held.js';
import { QUALITY_LOCKS } from '../quality/locks.js';

/**
 * Rule 18. Everything the reversal takes back is read from the original's ledger rows and not from its lines, so that a unit which
 * holds something else by now changes nothing. The balance rows are there, because the original wrote them. Only the lock row of an item
 * with batches may be missing, when the original brought it in.
 *
 * The body has the system's rights, so it checks for the caller that they may see the movement, which the platform read as the caller
 * for `ctx.record`, and that they may reverse and may post its reason.
 */
const REVERSE = `
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
const Movement = ctx.api.object('erp_stock_movement');
const Line = ctx.api.object('erp_stock_movement_line');
const id = ctx.recordId;
if (!callerMay('erp_reverse_movement')) throw { code: 'NOT_ALLOWED' };

const Ledger = ctx.api.object('erp_stock_ledger');
const taken = { source_object: 'erp_stock_movement', source_record: id };
const cameIn = await Ledger.find({ where: { ...taken, batch: { $ne: null }, quantity: { $gt: 0 } }, limit: 1000 });
await createMissingBalances(cameIn.map((row) => ({ ...row, quantity: -row.quantity })));

return ctx.api.transaction(async () => {
  const reversed = await Movement.update({ status: 'reversed' }, { multi: true, where: { id, status: 'posted' } });
  const original = await Movement.findOne({ where: { id } });
  if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { movement_type, reason, movement_number: document } = original;
  if (reversed !== 1)
    throw { code: original.status === 'reversal' ? 'IS_A_REVERSAL' : original.status === 'draft' ? 'NOT_POSTED' : 'ALREADY_REVERSED', params: { document } };
  // Rule 214. Who may post corrections does not matter for these: the decision about the goods was the right to it.
  const again = await giveBack(Line, { stock_movement: id }, id);
  if (CORRECTIONS[reason] && !again.size && !callerMay('erp_post_correction'))
    throw { code: 'REASON_NOT_ALLOWED', reason: 'reversing' };${BILLED_ON_MOVEMENT}

  const today = String(original.today).slice(0, 10);
  const document_date = String(original.movement_date).slice(0, 10);
  const date = input.movement_date || today;
  if (date < document_date) throw { code: 'REVERSED_TOO_EARLY', params: { document, document_date } };
  refuseFuture(date, today);

  const transfer = movement_type === 'transfer';
  const from_warehouse = transfer ? original.to_warehouse : original.from_warehouse;
  const to_warehouse = transfer ? original.from_warehouse : original.to_warehouse;
  refuseInactive(await byId('erp_warehouse', [from_warehouse, to_warehouse]), 'reversing');

  const endedOf = ['purchase', 'returned_by_customer'].includes(reason) ? await endAllOf(id, document) : () => ({});
  // At most 500 lines, and two rows for each line of a transfer.
  const posted = await Ledger.find({
    where: taken, orderBy: [{ field: 'source_line_number', order: 'asc' }], limit: 1000,
  });
  const rows = posted.map((row) => ({
    item: row.item, warehouse: row.warehouse, batch: row.batch, quantity: -row.quantity, unit: row.unit, date, reason: row.reason,
    ...(again.has(row.source_line) ? { held: -row.quantity } : endedOf(row.source_line)),
    reverses: { id: row.id, posted_at: row.posted_at },
  }));
  // The reversal is written after the balances, which take most of the time: from its number on, nobody else can save a new movement until
  // this transaction ends.
  let reversal;
  const write = async () => {
    const lines = [...new Map(posted.map((row) => [row.source_line_number, row])).values()];
    reversal = await Movement.insert({
      status: 'reversal', reverses: id, movement_type, reason, movement_date: date, from_warehouse, to_warehouse,
      supplier: original.supplier, customer: original.customer, party_document_number: original.party_document_number, note: original.note,
      last_line_number: lines[lines.length - 1].source_line_number,
    });
    const lineIds = new Map();
    for (const some of inChunks(lines, 100)) {
      const saved = await Line.insert(some.map(({ source_line_number, item, batch, quantity, unit }) => ({
        stock_movement: reversal.id, line_number: source_line_number, item, batch, unit,
        quantity: Math.abs(quantity), base_units_per_unit: 1, base_quantity: Math.abs(quantity),
      })));
      for (const line of saved) lineIds.set(line.line_number, line.id);
    }
    rows.forEach((row, i) => {
      const line_number = posted[i].source_line_number;
      row.source = { object: 'erp_stock_movement', record: reversal.id, line: lineIds.get(line_number), line_number, document_number: reversal.movement_number };
    });
  };
  const overtaken = await postRows({ today, date, rows, check: write, atPosting: (posted_at) => Movement.update({ id: reversal.id, posted_at }) });
  // Goods that were sold or bought without an order are not to bill any more. In one statement.
  await Line.update({ to_bill_quantity: 0 }, { multi: true, where: { stock_movement: id, to_bill_quantity: { $gt: 0 } } });
  return { id: reversal.id, movement_number: reversal.movement_number, ...(await countAgainAnswer(overtaken)) };
}, { require: true });
`;

export const ReverseMovement = defineAction({
  name: 'erp_reverse_movement',
  label: 'Reverse',
  objectName: 'erp_stock_movement',
  icon: 'undo-2',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_reverse_movement'],
  visible: P`record.status == 'posted'`,
  description: 'Posts a new movement with the opposite quantities. {{ record.movement_number }} stays as it is and is marked reversed.',
  submitText: 'Reverse',
  params: [
    {
      name: 'movement_date',
      label: 'Date',
      type: 'date',
      helpText: 'Leave empty for today. Not earlier than the movement and not later than today.',
    },
  ],
  successMessage: '{{ record.movement_number }} is reversed by {{ result.movement_number }}.',
  outcomeMessages: {
    count_again:
      '{{ record.movement_number }} is reversed by {{ result.movement_number }}. It may already have been part of a count, so count these again: {{ result.count_again }}.',
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Reverses a posted stock movement: posts a new movement with the opposite quantities and marks the original as reversed. Neither can be undone. When it answers `count_again`, the goods it names have to be counted again.',
  },
  refusals: refusals(
    'DOCUMENT_NOT_FOUND',
    'NOT_ALLOWED',
    'REASON_NOT_ALLOWED',
    'ALREADY_REVERSED',
    'NOT_POSTED',
    'IS_A_REVERSAL',
    'REVERSED_TOO_EARLY',
    'GOODS_ARE_BILLED',
    'DOCUMENT_BUSY',
    'HELD_GOODS_TAKEN',
    ...POSTING_REFUSALS,
  ),
  body: postingBody(QUALITY_LOCKS + GIVE_BACK + END_OF_SOURCE + REVERSE),
});
