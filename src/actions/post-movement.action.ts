import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { ISSUE_REASONS, OTHER_REASON, RECEIPT_REASONS } from '../objects/stock-reasons.js';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';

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

const recordsOf = async (object, field, ids) => {
  const found = [];
  for (const some of inChunks([...new Set(ids.filter(Boolean))], 100))
    found.push(...(await ctx.api.object(object).find({ where: { [field]: { $in: some } }, limit: 5000 })));
  return found;
};
const byId = async (object, ids) => new Map((await recordsOf(object, 'id', ids)).map((record) => [record.id, record]));

/** Reads the movement and checks all that needs no ledger. Answers its lines, their base quantities, and the ledger rows. */
const read = async () => {
  const movement = await Movement.findOne({ where: { id } });
  if (!movement) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { movement_type: type, movement_number: document, reason } = movement;
  const date = String(movement.movement_date).slice(0, 10);
  const today = String(movement.today).slice(0, 10);
  if (type !== 'transfer' && !REASONS[type].includes(reason)) throw { code: 'REASON_NOT_OF_TYPE', params: { document } };
  if (type !== 'transfer' && ['opening_stock', 'found', 'scrap'].includes(reason) && !callerMay('erp_post_correction'))
    throw { code: 'REASON_NOT_ALLOWED', params: { reason: { opening_stock: 'Opening Stock', found: 'Found', scrap: 'Scrap' }[reason] } };

  const from = type === 'receipt' ? null : movement.from_warehouse;
  const to = type === 'issue' ? null : movement.to_warehouse;
  if ((!from && type !== 'receipt') || (!to && type !== 'issue')) throw { code: 'WAREHOUSE_MISSING', params: { document } };
  const warehouses = await byId('erp_warehouse', [from, to]);
  if (from === to) throw { code: 'SAME_WAREHOUSE', params: { warehouse: warehouses.get(from).code } };
  for (const warehouse of warehouses.values())
    if (warehouse.active === false) throw { code: 'WAREHOUSE_INACTIVE', params: { warehouse: warehouse.code } };
  if (date > today) throw { code: 'DATE_IN_FUTURE', params: { date, today } };

  const lines = await Line.find({ where: { stock_movement: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 501 });
  if (!lines.length) throw { code: 'NO_LINES', params: { document } };
  if (lines.length > 500) throw { code: 'TOO_MANY_LINES', params: { document, lines: String(await Line.count({ where: { stock_movement: id } })) } };

  const items = await byId('erp_item', lines.map((line) => line.item));
  const batches = await byId('erp_batch', lines.map((line) => line.batch));
  const inOtherUnits = lines.filter((line) => line.unit !== items.get(line.item).base_unit).map((line) => line.item);
  const units = new Map((await recordsOf('erp_item_unit', 'item', inOtherUnits)).map((unit) => [unit.item + '|' + unit.unit, unit]));

  const rows = [];
  for (const line of lines) {
    const item = items.get(line.item);
    const batch = line.batch ? batches.get(line.batch) : null;
    const refuse = (code, params) => { throw { code, params: { line: String(line.line_number), item: item.code, ...params } }; };
    if (type === 'receipt' && item.active === false) refuse('ITEM_INACTIVE');
    if (item.batch_tracked && !batch) refuse('BATCH_MISSING');
    if (!item.batch_tracked && batch) refuse('BATCH_NOT_USED');
    if (batch && batch.item !== line.item) refuse('BATCH_OF_ANOTHER_ITEM', { batch: batch.batch_number });
    const expires_on = batch && batch.expires_on && String(batch.expires_on).slice(0, 10);
    if (type === 'issue' && expires_on && date > expires_on && !['scrap', 'returned_to_supplier'].includes(reason))
      refuse('BATCH_EXPIRED', { batch: batch.batch_number, expires_on });

    const base = baseQuantity(line, item, units.get(line.item + '|' + line.unit));
    if (base.refusal) throw base.refusal;
    line.computed = base;
    const row = {
      item: line.item, batch: line.batch, unit: item.base_unit, reason: type === 'transfer' ? 'transfer' : reason,
      source: { object: 'erp_stock_movement', record: id, line: line.id, line_number: line.line_number, document_number: document },
    };
    if (from) rows.push({ ...row, warehouse: from, quantity: -base.base_quantity });
    if (to) rows.push({ ...row, warehouse: to, quantity: base.base_quantity });
  }
  return { date, lines, rows, unused: type === 'transfer' && reason ? { reason: null } : null };
};

// A spreadsheet may repeat a line number, and so may two people. The first line keeps it and the others go on after the last one. This
// comes before the transaction, so that a refusal names the number the user then sees.
const [{ lines, numbers }] = await Line.aggregate({
  where: { stock_movement: id },
  aggregations: [{ function: 'count', alias: 'lines' }, { function: 'count_distinct', field: 'line_number', alias: 'numbers' }],
});
if (numbers < lines && lines <= 500) {
  await ctx.api.transaction(async () => {
    if ((await Movement.update({ status: 'draft' }, { multi: true, where: { id, status: 'draft' } })) !== 1) return;
    const taken = new Set();
    const repeated = [];
    const orderBy = ['line_number', 'created_at', 'id'].map((field) => ({ field, order: 'asc' }));
    for (const line of await Line.find({ where: { stock_movement: id }, orderBy, limit: 500 }))
      if (taken.has(line.line_number)) repeated.push(line);
      else taken.add(line.line_number);
    let last = Math.max(...taken);
    for (const line of repeated) await Line.update({ id: line.id, line_number: ++last, position: last - 1 });
  }, { require: true });
}

// Goods that come in may need a balance row. A movement that is refused gets none, or its item could not be deleted any more.
if (ctx.record.status === 'draft' && ctx.record.movement_type !== 'issue') {
  const draft = await read().catch((refusal) => { if (refusal && refusal.code) return null; throw refusal; });
  if (draft) await createMissingBalances(draft.rows);
}
await ctx.api.transaction(async () => {
  const posted = await Movement.update({ status: 'posted' }, { multi: true, where: { id, status: 'draft' } }).catch(async (error) => {
    // The platform checks reason and warehouse too, in words for a developer.
    if (error && error.code === 'VALIDATION_FAILED') await read();
    throw error;
  });
  if (posted !== 1) {
    const movement = await Movement.findOne({ where: { id } });
    throw movement ? { code: 'ALREADY_POSTED', params: { document: movement.movement_number } } : { code: 'DOCUMENT_NOT_FOUND' };
  }
  const { date, lines, rows, unused } = await read();
  await postRows({ date, rows });
  if (unused) await Movement.update({ id, ...unused });
  // The line hook has computed them as the line was saved. Only a unit that holds something else by now makes a difference (rule 3).
  for (const { id, computed, ...line } of lines)
    if (whole(line.base_units_per_unit) !== whole(computed.base_units_per_unit) || whole(line.base_quantity) !== whole(computed.base_quantity))
      await Line.update({ id, ...computed });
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
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Posts a draft stock movement (receipt, issue or transfer): changes what is on hand and writes the stock ledger. A posted movement cannot be edited, only reversed.',
  },
  refusals: refusals(
    'DOCUMENT_NOT_FOUND',
    'REASON_NOT_ALLOWED',
    'REASON_NOT_OF_TYPE',
    'WAREHOUSE_MISSING',
    'QUANTITY_NOT_ABOVE_ZERO',
    'UNIT_NOT_OF_ITEM',
    'TOO_MANY_DECIMALS',
    'NOT_WHOLE',
    'ROUNDS_TO_ZERO',
    'ALREADY_POSTED',
    'SAME_WAREHOUSE',
    'NO_LINES',
    'TOO_MANY_LINES',
    'ITEM_INACTIVE',
    'WAREHOUSE_INACTIVE',
    'DATE_IN_FUTURE',
    'BATCH_MISSING',
    'BATCH_NOT_USED',
    'BATCH_OF_ANOTHER_ITEM',
    'BATCH_EXPIRED',
    ...POSTING_REFUSALS,
  ),
  body: postingBody(POST),
});
