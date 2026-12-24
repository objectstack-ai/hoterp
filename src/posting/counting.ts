/**
 * What Post and Work Out Differences of a count share: rules 10, 12, 15, 19 to 22. The source text goes in front of their sources, after the
 * posting routine, whose functions it uses. ⛔ Never copy it by hand.
 *
 * - `readCount()` reads the count and checks all that needs no ledger. It answers the counted lines, each with the moment it was counted
 *   and that day as its `date`.
 * - `compareWithSystem(lines, balances)` writes on each line as `system` what the system held when it was counted. It answers the lines
 *   that rule 22 has counted again. `balances` has the `on_hand` and `last_counted_at` of now by `balanceKey`. The numbers of a line are
 *   whole, as in quantities.ts.
 * - `writeSystemQuantities(lines)` saves `system` on the lines where another number stands, and on no other: a line that is written with the
 *   number it has already would start the line hook, 30 ms for each.
 *
 * What the system held is what is on hand less what was posted since. The two are read one after the other, so they fit together only
 * when nobody can change these balances meanwhile.
 */
export const COUNTING = `
const Count = ctx.api.object('erp_stock_count');
const Line = ctx.api.object('erp_stock_count_line');
const id = ctx.recordId;
let dayOf;

const readCount = async () => {
  dayOf ??= await dayWhereTheCompanyIs();
  const asked = dayOf(new Date());
  const count = await Count.findOne({ where: { id } });
  if (!count) throw { code: 'DOCUMENT_NOT_FOUND' };
  // The platform's today, and the day by the time zone that dayOf knows. Midnight may pass between them.
  const today = String(count.today).slice(0, 10);
  if (today !== asked && today !== dayOf(new Date())) throw { code: 'TIME_ZONE_NOT_IN_SETTINGS' };
  const { count_number: document, counted_at } = count;
  const warehouse = await ctx.api.object('erp_warehouse').findOne({ where: { id: count.warehouse } });
  if (warehouse.active === false) throw { code: 'WAREHOUSE_INACTIVE', params: { warehouse: warehouse.code } };
  if (counted_at && Date.parse(counted_at) > Date.now()) throw { code: 'DATE_IN_FUTURE', reason: 'counted_at' };

  const all = await Line.find({ where: { stocktake: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 501 });
  if (!all.length) throw { code: 'NO_LINES', params: { document } };
  if (all.length > 500) throw { code: 'TOO_MANY_LINES', params: { document, lines: String(await Line.count({ where: { stocktake: id } })) } };
  const counted = all.filter((line) => line.counted_quantity != null);
  if (!counted.length) throw { code: 'NOTHING_COUNTED', params: { document } };

  const items = await byId('erp_item', counted.map((line) => line.item));
  const batches = await byId('erp_batch', counted.map((line) => line.batch));
  const lines = counted.map((line) => {
    const item = items.get(line.item);
    const batch = line.batch ? batches.get(line.batch) : null;
    const refuse = (code, params) => { throw { code, params: { line: String(line.line_number), item: item.code, ...params } }; };
    if (item.batch_tracked && !batch) refuse('BATCH_MISSING');
    if (!item.batch_tracked && batch) refuse('BATCH_NOT_USED');
    if (batch && batch.item !== line.item) refuse('BATCH_OF_ANOTHER_ITEM', { batch: batch.batch_number });
    // A count line is in the base unit, and none may have been there.
    const { refusal } = whole(line.counted_quantity) === 0 ? {} : baseQuantity({ line_number: line.line_number, quantity: line.counted_quantity }, item);
    if (refusal) throw refusal;
    const moment = Date.parse(counted_at || line.counted_on);
    return {
      id: line.id, item: line.item, warehouse: warehouse.id, batch: line.batch || null, unit: item.base_unit,
      name: item.code + (batch ? ' (' + batch.batch_number + ')' : ''),
      number: line.line_number, counted: whole(line.counted_quantity), moment, date: dayOf(moment),
      written: line.system_quantity == null ? null : whole(line.system_quantity),
    };
  });
  return { document, today, lines, warehouse: warehouse.code };
};

const compareWithSystem = async (lines, balances) => {
  const again = [];
  for (const some of inChunks(lines, 100)) {
    const first = Math.min(...some.map((line) => line.moment));
    const since = new Map(some.map((line) => [balanceKey(line), []]));
    for (let page; !page || page.length === 1000; ) {
      page = await ctx.api.object('erp_stock_ledger').find({
        where: {
          warehouse: some[0].warehouse, item: { $in: some.map((line) => line.item) }, posted_at: { $gt: new Date(first).toISOString() },
          ...(page ? { id: { $gt: page[page.length - 1].id } } : {}),
        },
        fields: ['id', 'item', 'warehouse', 'batch', 'quantity', 'ledger_date', 'posted_at', 'reason', 'reverses', 'source_object'],
        orderBy: [{ field: 'id', order: 'asc' }],
        limit: 1000,
      });
      for (const row of page) since.get(balanceKey(row))?.push(row);
    }
    for (const line of some) {
      const rows = since.get(balanceKey(line)).filter((row) => Date.parse(row.posted_at) > line.moment);
      const enteredLate = ({ posted_at, ledger_date }) => {
        const day = String(ledger_date).slice(0, 10);
        return dayOf(posted_at) > day && day <= line.date;
      };
      const { on_hand = 0, last_counted_at } = balances.get(balanceKey(line)) ?? {};
      // A later counting that found no difference has no row.
      const countedLater = last_counted_at && Date.parse(last_counted_at) > line.moment;
      if (countedLater || rows.some((row) => row.source_object === 'erp_stock_count' || row.reverses || CORRECTIONS[row.reason] || enteredLate(row)))
        again.push(line);
      line.system = whole(on_hand) - rows.reduce((sum, row) => sum + whole(row.quantity), 0);
    }
  }
  return again;
};

const namesOfLines = (lines) => lines.map((line) => line.name).join(', ');

const writeSystemQuantities = async (lines) => {
  // Many at once: a body that waits for one call after the other loses some milliseconds at each.
  for (const some of inChunks(lines.filter(({ system, written }) => system !== written), 100))
    await Promise.all(some.map(({ id, system }) => Line.update({ id, system_quantity: fromWhole(system) })));
};
`;
