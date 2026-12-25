import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { QUANTITIES } from '../posting/quantities.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 17 of docs/stages/01/design.md: splits the lines of a draft issue or transfer that have no batch over the batches on hand.
 *
 * It starts with a write to the movement on condition that it is a draft, as every change of a line does (rule 8). Post and other
 * people's changes wait for that write, so the movement stays as it was read until the lines are written. Stock is not held: Post
 * checks it again.
 *
 * It gives the lines it writes their base quantity, so that the line hook passes them by, and numbers them itself
 * (src/posting/posting.ts).
 *
 * A draft delivery is filled in the same way: rule 37 of docs/stages/02/design.md, and its new lines name the same order line. Which document it is
 * comes from `Filled`.
 *
 * The body has the system's rights, so it checks for the caller that they may see the document, which the platform read as the caller
 * for `ctx.record`, and that they may enter such documents. What else is read here belongs to that document.
 */
interface Filled {
  object: string;
  /** The line's field for its document. */
  field: string;
  /** The fields of the document with its number, its date, and the warehouse that the goods leave. */
  number: string;
  date: string;
  warehouse: string;
  /** What the caller needs to enter such documents. */
  capability: string;
  /** What is refused about the document, as source: `movement` is its record and `lines` are its lines. */
  refuse: string;
  /** What is refused when something needs a batch: `without` are those lines. */
  refuseWithout?: string;
  /** Fields that a new line has from the line it was split off. */
  kept?: string[];
}
const fillIn = ({ object, field, number, date, warehouse, capability, refuse, refuseWithout = '', kept = [] }: Filled) => `
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!(ctx.user.systemPermissions ?? []).includes('${capability}')) throw { code: 'NOT_ALLOWED' };
const Movement = ctx.api.object('${object}');
const Line = ctx.api.object('${object}_line');
const id = ctx.recordId;

const inChunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
/** Every record that has one of these values in a field, read page by page: nothing limits how many batches an item has. */
const recordsOf = async (object, field, values, where = {}) => {
  const found = [];
  for (const some of inChunks([...new Set(values)], 100)) {
    let page;
    do {
      const after = page ? [{ id: { $gt: page[page.length - 1].id } }] : [];
      page = await ctx.api.object(object).find({
        where: { $and: [where, { [field]: { $in: some } }, ...after] }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
      });
      found.push(...page);
    } while (page.length === 1000);
  }
  return found;
};
const placeOf = (item, batch) => item + '|' + batch;
/** By UTF-16 code unit, never by the collation of the database. */
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

return await ctx.api.transaction(async () => {
  const drafts = await Movement.update({ status: 'draft' }, { multi: true, where: { id, status: 'draft' } });
  const movement = await Movement.findOne({ where: { id } });
  if (!movement) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { ${number}: document, ${warehouse}: warehouse } = movement;
  if (drafts !== 1) throw { code: 'ALREADY_POSTED', params: { document } };
  const lines = await Line.find({ where: { ${field}: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 501 });
  ${refuse}
  if (lines.length > 500) throw { code: 'TOO_MANY_LINES', params: { document, lines: String(await Line.count({ where: { ${field}: id } })) } };

  const items = new Map((await recordsOf('erp_item', 'id', lines.map((line) => line.item))).map((item) => [item.id, item]));
  const inOtherUnits = lines.filter((line) => line.unit !== items.get(line.item).base_unit).map((line) => line.item);
  const units = new Map((await recordsOf('erp_item_unit', 'item', inOtherUnits)).map((unit) => [unit.item + '|' + unit.unit, unit]));
  /** The base quantity in hundred-thousandths, 0 for a line that breaks rule 1 or 2. */
  const baseOf = (line) => {
    const { refusal, base_quantity } = baseQuantity(line, items.get(line.item), units.get(line.item + '|' + line.unit));
    return refusal ? 0 : whole(base_quantity);
  };
  const without = lines.filter((line) => !line.batch && items.get(line.item).batch_tracked);
  ${refuseWithout}

  // What is free: usable here now (rule 204 of docs/stages/06-quality/design.md), less what the lines of this movement that name a batch take.
  const balances = (await recordsOf('erp_stock_balance', 'item', without.map((line) => line.item), { warehouse, on_hand: { $gt: 0 } }))
    .filter((balance) => balance.batch);
  const free = new Map(balances.map((balance) => [placeOf(balance.item, balance.batch), whole(balance.on_hand) - whole(balance.waiting || 0) - whole(balance.held || 0)]));
  for (const line of lines) {
    const place = placeOf(line.item, line.batch);
    // A line that names a hold takes what is held.
    if (free.has(place) && !line.hold) free.set(place, free.get(place) - baseOf(line));
  }

  // In which order it is taken: earliest expiry, earliest day on which any came in, batch number. A
  // draft may be dated back, and a batch has to be good on its day and today. Nothing is taken of a blocked one (rule 215).
  const [date, today] = [movement.${date}, movement.today].map((day) => String(day).slice(0, 10));
  const batches = (await recordsOf('erp_batch', 'id', balances.map((balance) => balance.batch)))
    .map((batch) => ({ ...batch, last_day: batch.expires_on ? String(batch.expires_on).slice(0, 10) : '9999-12-31' }))
    .filter((batch) => !batch.blocked_since && batch.last_day >= date && batch.last_day >= today);
  const cameIn = new Map();
  for (const some of inChunks(batches, 100)) {
    const rows = await ctx.api.object('erp_stock_ledger').aggregate({
      where: { item: { $in: [...new Set(some.map((batch) => batch.item))] }, batch: { $in: some.map((batch) => batch.id) }, quantity: { $gt: 0 } },
      groupBy: ['batch'],
      aggregations: [{ function: 'min', field: 'ledger_date', alias: 'first_day' }],
    });
    for (const row of rows) cameIn.set(row.batch, String(row.first_day).slice(0, 10));
  }
  batches.sort((a, b) =>
    compare(a.last_day, b.last_day) || compare(cameIn.get(a.id), cameIn.get(b.id)) || compare(a.batch_number, b.batch_number));
  const batchesOf = new Map();
  for (const batch of batches) batchesOf.set(batch.item, [...(batchesOf.get(batch.item) || []), batch.id]);

  // Lines that did not come through the line hook may have a higher number than the last one it gave.
  let last = Math.max(movement.last_line_number || 0, ...lines.map((line) => line.line_number || 0));
  let left = 0;
  const changed = [];
  const added = [];
  for (const line of without) {
    let missing = baseOf(line);
    const parts = [];
    for (const batch of missing ? batchesOf.get(line.item) || [] : []) {
      const place = placeOf(line.item, batch);
      const taken = Math.min(free.get(place), missing);
      if (taken <= 0) continue;
      parts.push([batch, taken]);
      free.set(place, free.get(place) - taken);
      missing -= taken;
    }
    if (missing || !parts.length) left++;
    if (!parts.length) continue;
    if (missing) parts.push([null, missing]);
    const [first, ...others] = parts.map(([batch, quantity]) => ({
      batch, quantity: fromWhole(quantity), unit: items.get(line.item).base_unit, base_units_per_unit: 1, base_quantity: fromWhole(quantity),
    }));
    changed.push({ line, first });
    for (const other of others) added.push({ ${field}: id, item: line.item, ${kept.map((name) => `${name}: line.${name}, `).join('')}line_number: ++last, ...other });
  }

  // Rule 10 for the lines there would be. Nothing is written yet but the status, which the refusal takes back.
  const total = lines.length + added.length;
  if (total > 500) throw { code: 'TOO_MANY_LINES', reason: 'filled', params: { document, lines: String(total) } };

  // The line hook passes a line by only when its base quantity changes, and one that is taken from a single batch keeps it. Emptied
  // here in one write, such lines are passed by too: 500 of them took 24 seconds and take 8.
  const kept = changed.filter(({ line, first }) => line.base_units_per_unit === 1 && line.base_quantity === first.base_quantity);
  for (const some of inChunks(kept, 100))
    await Line.update({ base_units_per_unit: null, base_quantity: null }, { multi: true, where: { id: { $in: some.map(({ line }) => line.id) } } });
  for (const { line, first } of changed) await Line.update({ id: line.id, ...first });
  for (const some of inChunks(added, 100)) await Line.insert(some);
  if (added.length) await Movement.update({ id, last_line_number: last });
  return { outcome: !without.length ? 'nothing' : left ? 'partly' : 'filled', left };
}, { require: true });
`;

export const fillInBody = (filled: Filled) => ({
  language: 'js' as const,
  source: `${QUANTITIES}${fillIn(filled)}`,
  capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const],
  // The platform's ceiling, as for Post.
  timeoutMs: 30_000,
});

export const FillInBatches = defineAction({
  name: 'erp_fill_in_batches',
  label: 'Fill in Batches',
  objectName: 'erp_stock_movement',
  icon: 'layers',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_enter_stock'],
  visible: P`record.status == 'draft' && record.movement_type in ['issue', 'transfer']`,
  description: 'Splits each line without a batch over the batches on hand, the one that expires first coming first.',
  successMessage: 'Batches are filled in.',
  outcomeMessages: {
    partly: 'Not every line has a batch. Lines still without one: {{ result.left }}.',
    nothing: 'No line needs a batch.',
  },
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'ALREADY_POSTED', 'NOTHING_TO_FILL', 'TOO_MANY_LINES'),
  body: fillInBody({
    object: 'erp_stock_movement',
    field: 'stock_movement',
    number: 'movement_number',
    date: 'movement_date',
    warehouse: 'from_warehouse',
    capability: 'erp_enter_stock',
    refuse: "if (movement.movement_type === 'receipt') throw { code: 'NOTHING_TO_FILL' };",
  }),
});
