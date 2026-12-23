/**
 * The bodies the trials of docs/stages/01/trials.md were measured with: enough of posting to race and to time it, not its rules.
 * ⛔ Not part of the app. Delete this directory when the real posting routine passes the same tests.
 */
const ROUTINE = `
let last = Date.now();
const times = {};
const mark = (step) => { const now = Date.now(); times[step] = now - last; last = now; };
const round5 = (n) => Math.round(n * 1e5) / 1e5;
const keyOf = (row) => row.item + '|' + row.warehouse + '|' + (row.batch || '-');
const Balance = ctx.api.object('erp_stock_balance');
const balancesOf = async (rows) => {
  const items = [...new Set(rows.map((row) => row.item))], warehouses = [...new Set(rows.map((row) => row.warehouse))];
  const found = new Map();
  for (let i = 0; i < items.length; i += 100) {
    const some = await Balance.find({
      where: { item: { $in: items.slice(i, i + 100) }, warehouse: { $in: warehouses } },
      fields: ['id', 'item', 'warehouse', 'batch', 'batch_key', 'on_hand'],
      limit: 5000,
    });
    for (const balance of some) found.set(balance.item + '|' + balance.warehouse + '|' + balance.batch_key, balance);
  }
  return found;
};
const createMissingBalances = async (rows) => {
  const found = await balancesOf(rows);
  const missing = new Map(rows.filter((row) => !found.has(keyOf(row))).map((row) => [keyOf(row), row]));
  for (const row of missing.values()) {
    try { await Balance.insert({ item: row.item, warehouse: row.warehouse, batch: row.batch, on_hand: 0 }); }
    catch (error) { if (!(await balancesOf([row])).has(keyOf(row))) throw error; }
  }
};
const postRows = async ({ date, rows, check }) => {
  const found = await balancesOf(rows);
  mark('read');
  const change = new Map();
  for (const row of rows) change.set(keyOf(row), round5((change.get(keyOf(row)) || 0) + row.quantity));
  const targets = [...change].map(([key, delta]) => ({ balance: found.get(key), delta })).sort((a, b) => (a.balance.id < b.balance.id ? -1 : 1));
  const done = [], short = [];
  for (const { balance, delta } of targets) {
    let read = balance;
    for (let attempt = 0; ; attempt++) {
      if (attempt === 100) throw { code: 'STOCK_BUSY', params: { item: balance.item, warehouse: balance.warehouse } };
      const after = round5(Number(read.on_hand) + delta);
      if (after < 0) { short.push(balance.item + ' (' + -delta + ' asked, ' + read.on_hand + ' on hand)'); break; }
      if ((await Balance.update({ on_hand: after }, { multi: true, where: { id: balance.id, on_hand: read.on_hand } })) === 1) {
        done.push({ item: balance.item, warehouse: balance.warehouse, batch: balance.batch, before: Number(read.on_hand), after, delta });
        break;
      }
      read = await Balance.findOne({ where: { id: balance.id } });
    }
  }
  if (short.length) throw { code: 'NOT_ENOUGH_STOCK', reason: 'several', params: { warehouse: targets[0].balance.warehouse, items: short.join(', ') } };
  mark('balances');
  if (date < new Date().toISOString().slice(0, 10)) {
    for (const { item, warehouse, batch, after, delta } of done) {
      if (delta >= 0) continue;
      const later = await ctx.api.object('erp_stock_ledger').find({
        where: { item, warehouse, batch, ledger_date: { $gt: date } }, fields: ['ledger_date', 'quantity'], limit: 5000,
      });
      const days = new Map();
      for (const row of later) { const day = String(row.ledger_date).slice(0, 10); days.set(day, (days.get(day) || 0) + Number(row.quantity)); }
      let ending = after;
      for (const day of [...days.keys()].sort().reverse()) ending = Math.min(ending, round5(ending - days.get(day)));
      if (ending < 0) throw { code: 'NOT_ENOUGH_STOCK_THEN', params: { item, warehouse, date, ending: String(ending) } };
    }
  }
  if (check) await check(done);
  mark('dates');
  const posted_at = new Date().toISOString(), posted_by = ctx.user.id;
  for (let i = 0; i < rows.length; i += 100) {
    await ctx.api.object('erp_stock_ledger').insert(rows.slice(i, i + 100).map(({ source, ...row }) => ({
      ...row, ledger_date: date, posted_at, posted_by, source_object: source.object, source_record: source.record,
      source_line: source.line, source_line_number: source.line_number, source_document_number: source.document_number,
    })));
  }
  mark('ledger');
};
`;

/** Post for a movement. Answers how long each step took, in milliseconds. */
export const POST = `${ROUTINE}
const Movement = ctx.api.object('erp_stock_movement'), Line = ctx.api.object('erp_stock_movement_line');
const id = ctx.recordId;
const load = async () => {
  const movement = await Movement.findOne({ where: { id } });
  const lines = await Line.find({ where: { stock_movement: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 501 });
  if (!lines.length) throw { code: 'NO_LINES', params: { document: movement.movement_number } };
  if (lines.length > 500) throw { code: 'TOO_MANY_LINES', params: { document: movement.movement_number, lines: '501' } };
  const ids = [...new Set(lines.map((line) => line.item))];
  const items = new Map(), units = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const some = ids.slice(i, i + 100);
    for (const item of await ctx.api.object('erp_item').find({ where: { id: { $in: some } }, limit: 200 })) items.set(item.id, item);
    for (const unit of await ctx.api.object('erp_item_unit').find({ where: { item: { $in: some } }, limit: 2000 })) units.set(unit.item + '|' + unit.unit, unit);
  }
  const rows = [];
  for (const line of lines) {
    line.factor = line.unit === items.get(line.item).base_unit ? 1 : Number(units.get(line.item + '|' + line.unit).base_units_per_unit);
    line.base = round5(line.quantity * line.factor);
    const source = { object: 'erp_stock_movement', record: id, line: line.id, line_number: line.line_number, document_number: movement.movement_number };
    const row = { item: line.item, batch: line.batch, reason: movement.reason || 'transfer', source };
    if (movement.movement_type !== 'receipt') rows.push({ ...row, warehouse: movement.from_warehouse, quantity: -line.base });
    if (movement.movement_type !== 'issue') rows.push({ ...row, warehouse: movement.to_warehouse, quantity: line.base });
  }
  return { movement, lines, rows };
};
await createMissingBalances((await load()).rows);
await ctx.api.transaction(async () => {
  if ((await Movement.update({ status: 'posted' }, { multi: true, where: { id, status: 'draft' } })) !== 1)
    throw { code: 'ALREADY_POSTED', params: { document: ctx.record.movement_number } };
  const { movement, lines, rows } = await load();
  await postRows({ date: String(movement.movement_date).slice(0, 10), rows });
  for (const line of lines)
    if (Number(line.base_units_per_unit) !== line.factor || Number(line.base_quantity) !== line.base)
      await Line.update({ id: line.id, base_units_per_unit: line.factor, base_quantity: line.base });
  mark('lines');
}, { require: true });
mark('commit');
return times;
`;

/** On the movement, before an update and a delete. */
export const MOVEMENT_GUARD = `
if (!ctx.user || (ctx.session && ctx.session.isSystem)) return;
const changed = await ctx.api.object('erp_stock_movement')
  .update({ status: 'draft' }, { multi: true, where: { id: ctx.previous.id, status: 'draft' } });
if (changed !== 1) throw { code: 'JUST_POSTED', params: { document: ctx.previous.movement_number } };
`;

/** On a line, before an insert, an update and a delete: guards its movement, then fills in item, unit and base quantity. */
export const LINE_GUARD = `
if (!ctx.user || (ctx.session && ctx.session.isSystem)) return;
const movements = new Set([ctx.input && ctx.input.stock_movement, ctx.previous && ctx.previous.stock_movement].filter(Boolean));
for (const id of movements) {
  const changed = await ctx.api.object('erp_stock_movement').update({ status: 'draft' }, { multi: true, where: { id, status: 'draft' } });
  if (changed !== 1) throw { code: 'JUST_POSTED', params: { document: id } };
}
if (ctx.event === 'beforeDelete') return;
const line = { ...ctx.previous, ...ctx.input };
if (line.barcode) {
  const where = { barcode: line.barcode };
  const item = await ctx.api.object('erp_item').findOne({ where });
  const unit = item ? null : await ctx.api.object('erp_item_unit').findOne({ where });
  if (!item && !unit) throw { code: 'BARCODE_UNKNOWN', params: { line: String(line.line_number), barcode: line.barcode } };
  line.item = ctx.input.item = item ? item.id : unit.item;
  line.unit = ctx.input.unit = item ? item.base_unit : unit.unit;
  ctx.input.barcode = null;
}
if (!line.item) throw { code: 'ITEM_MISSING', params: { line: String(line.line_number) } };
const item = await ctx.api.object('erp_item').findOne({ where: { id: line.item } });
if (!line.unit) line.unit = ctx.input.unit = item.base_unit;
const unit = line.unit === item.base_unit ? { base_units_per_unit: 1 }
  : await ctx.api.object('erp_item_unit').findOne({ where: { item: line.item, unit: line.unit } });
ctx.input.base_units_per_unit = unit ? Number(unit.base_units_per_unit) : null;
ctx.input.base_quantity = unit ? Math.round(line.quantity * unit.base_units_per_unit * 1e5) / 1e5 : null;
`;

/** Keeps posting's own write of a line from running the line hook again. */
export const LINE_GUARD_CONDITION =
  'previous == null || (record.base_units_per_unit == previous.base_units_per_unit && record.base_quantity == previous.base_quantity)';
