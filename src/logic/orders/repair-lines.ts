import type { JobContext } from '@objectstack/spec/system';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { whole } from '../quantities.js';
import { compare, inChunks, pagesOf, rowsById } from '../records.js';

/**
 * Two mistakes of 0.3.0 wrote what belongs to one row into others (#768): the job of fill-in-orders.ts gave lines of receipts and deliveries from before the update the item and the unit of another line of their order, and a receipt
 * of outside work gave its production reports the product of one of them. This puts both right, once.
 *
 * - **Item and base unit** of a line are those of its order line, always. Of a posted line the stock ledger has to say the same.
 * - **The unit** can be another than that of the order. The audit log has it from before: the job wrote the order into an empty field, and item and unit with it. That is taken back, unless somebody has worked with the wrong
 *   unit since: changed the draft, or posted it. Without the log, the unit of a posted line is the one that holds what the line was posted with, where there is only one.
 * - **Product and base unit** of a report are those of its work order.
 *
 * What none of this can tell is named and left as it is. ⛔ Never a guess: goods are counted by these lines when they are sent back.
 *
 * A run stops after eight minutes, and the next one goes on: the row of `erp_repair` says after which record, and what was found so far. Two servers may work at once: at worst they look at the same lines twice. So what was found is kept before a line is written, and
 * each server takes in what the other has kept.
 */
const KEY = 'lines_of_0_3_0';
const SIDES = [
  { document: 'erp_purchase_receipt', number: 'receipt_number', order: 'purchase_order' },
  { document: 'erp_delivery', number: 'delivery_number', order: 'sales_order' },
] as const;
const TIME = 480_000;
/** How long later runs repeat what has to be compared: as long as the platform keeps the list of runs. */
const REPEATED = 30 * 86_400_000;

/** By the id of a document: its number, and the lines to compare with the paper. */
type Findings = Record<string, { number: string; lines: number[] }>;

/** What the log keeps is text, or the object itself where the database has a type for it. */
const kept = (value: unknown): Record<string, any> => (typeof value === 'string' ? JSON.parse(value) : value) ?? {};
const at = (moment: unknown) => new Date(moment as string).getTime();

/**
 * What the job wrote over, by the line. `touched` says whether a person changed the line afterwards. And which lines have a log from their beginning: one that has, and no such write in it, is right. The platform removes entries by age
 * only where an archive is set up.
 */
const writtenOver = async (ctx: Ctx, object: string, order: string, ids: string[]) => {
  const logged = new Set<string>();
  const found = new Map<string, { was: Record<string, any>; became: Record<string, any>; when: number; touched: boolean; converted?: boolean }>();
  for (const some of inChunks(ids, 100)) {
    const entries = (await rowsOf(ctx, 'sys_audit_log').find({
      where: { object_name: object, record_id: { $in: some } }, fields: ['id', 'record_id', 'action', 'user_id', 'old_value', 'new_value', 'created_at'], orderBy: [{ field: 'created_at', order: 'asc' }], limit: 10_000,
    })) as Row[];
    for (const { record_id, action, user_id, old_value, new_value, created_at } of entries) {
      if (action === 'create') logged.add(record_id);
      if (action !== 'update') continue;
      const hit = found.get(record_id);
      if (hit && user_id) {
        hit.touched = true;
        // Somebody's button turned the quantity into another unit, by what the wrong unit holds.
        const now = kept(new_value);
        if ('unit' in now && now.base_units_per_unit != null) hit.converted = true;
      }
      if (hit || user_id) continue;
      const [was, became] = [kept(old_value), kept(new_value)];
      if (was[order] == null && became[order] != null && ('item' in became || 'unit' in became)) found.set(record_id, { was, became, when: at(created_at), touched: false });
    }
  }
  return { over: found, logged };
};

/** The units of these items. */
const unitsOf = async (ctx: Ctx, items: string[]) => {
  const found = new Map<string, Row[]>();
  for (const some of inChunks([...new Set(items)], 100))
    for await (const page of pagesOf(ctx, 'erp_item_unit', { item: { $in: some } }, ['item', 'unit', 'base_units_per_unit', 'updated_at'])) for (const row of page) found.set(row.item, [...(found.get(row.item) ?? []), row]);
  return found;
};

/** What the run says. Of many lines only the documents are named. */
const outcomeOf = (findings: Findings) => {
  const documents = Object.values(findings).sort((a, b) => compare(a.number, b.number));
  if (!documents.length) return;
  const lines = documents.flatMap(({ number, lines: its }) => [...its].sort((a, b) => a - b).map((line) => `${number} line ${line}`));
  const reason = lines.length > 200 ? `the lines of these documents with the paper: ${documents.map(({ number }) => number).join(', ')}` : `these lines with the paper: ${lines.join(', ')}`;
  return { outcome: 'degraded' as const, reason: `Compare the item, the unit and the quantity of ${reason}.` };
};

export const repairLines = async (ctx: JobContext) => {
  const started = Date.now();
  const Repair = ctx.api.object('erp_repair');
  const read = () => Repair.findOne({ where: { key: KEY } });
  // Of two servers that begin at the same time, the second one's row is refused.
  const place = (await read()) ?? (await Repair.insert({ key: KEY, part: 0 }).catch(read));
  if (!place) throw new Error('The row that says how far the repair has come cannot be written.');
  const findings: Findings = place.findings ? JSON.parse(place.findings) : {};
  if (place.done_at) return started - at(place.done_at) < REPEATED ? outcomeOf(findings) : undefined;
  const name = (document: Row, number: string, line: number) => {
    const { lines } = (findings[document.id] ??= { number: document[number], lines: [] });
    if (!lines.includes(line)) lines.push(line);
  };
  /** What was found, with what another server has kept meanwhile. */
  const found = async () => {
    const theirs: Findings = JSON.parse((await read())?.findings ?? '{}');
    for (const [id, { number, lines }] of Object.entries(theirs)) for (const line of lines) name({ id, number }, 'number', line);
    return Object.keys(findings).length ? JSON.stringify(findings) : null;
  };
  const keep = async (reached: { part?: number; last_id?: string | null; done_at?: string }) => Repair.update({ ...reached, findings: await found() }, { multi: true, where: { key: KEY, done_at: null } });

  /** All rows of one part from where the last run stopped, a thousand at a time. False when the time is over. */
  const allPages = async (part: number, object: string, where: object, fields: string[], each: (rows: Row[]) => Promise<void>) => {
    if (part < place.part) return true;
    for (let last = part === place.part ? (place.last_id ?? '') : ''; ;) {
      if (Date.now() - started > TIME) return false;
      const rows = (await rowsOf(ctx, object).find({ where: { ...where, id: { $gt: last } }, fields: ['id', ...fields], orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 })) as Row[];
      if (rows.length) await each(rows);
      if (rows.length < 1000) break;
      last = rows[rows.length - 1].id;
      await keep({ part, last_id: last });
    }
    await keep({ part: part + 1, last_id: null });
    return true;
  };

  const lines = (part: number) => {
    const { document, number, order } = SIDES[part]!;
    const object = `${document}_line`;
    const field = document.slice(4);
    return allPages(part, object, { order_line: { $ne: null } }, [field, 'line_number', 'order_line', 'item', 'unit', 'quantity', 'base_unit', 'base_units_per_unit', 'document_status'], async (page) => {
      const named = await rowsById(ctx, `erp_${order}_line`, page.map((line) => line.order_line), ['item', 'base_unit']);
      const { over, logged } = await writtenOver(ctx, object, order, page.map(({ id }) => id));
      const doubtful = page.filter((line) => {
        const right = named.get(line.order_line);
        return right && (line.item !== right.item || over.has(line.id) || !logged.has(line.id));
      });
      if (!doubtful.length) return;
      const documents = await rowsById(ctx, document, doubtful.map((line) => line[field]), [number, 'status', 'posted_at']);
      const units = await unitsOf(ctx, doubtful.filter(({ id }) => !over.has(id)).map((line) => named.get(line.order_line)!.item));
      const ledger = new Map<string, Row>();
      for (const some of inChunks(doubtful, 100))
        for (const row of (await rowsOf(ctx, 'erp_stock_ledger').find({ where: { source_object: document, source_line: { $in: some.map(({ id }) => id) } }, fields: ['id', 'source_line', 'item'], limit: 1000 })) as Row[]) ledger.set(row.source_line, row);
      const writes: { line: Row; its: Row; right: Record<string, unknown> }[] = [];
      const before = JSON.stringify(findings);
      for (const line of doubtful) {
        const { item, base_unit } = named.get(line.order_line)!;
        const its = documents.get(line[field]);
        if (!its) continue; // a draft that somebody deleted since
        const posted = its.status !== 'draft';
        const hit = over.get(line.id);
        let unit: string | undefined = line.unit;
        if (hit) {
          // Nobody can have chosen another unit since then but by changing the line.
          if (hit.converted) unit = undefined;
          else if ('unit' in hit.became && line.unit === hit.became.unit) unit = (posted ? at(its.posted_at) < hit.when : !hit.touched) ? hit.was.unit : undefined;
        } else if (posted && line.base_units_per_unit != null) {
          const holds = whole(line.base_units_per_unit);
          const all: Row[] = [{ id: '', unit: base_unit, base_units_per_unit: 1 }, ...(units.get(item) ?? [])];
          const fit = all.filter((one) => whole(one.base_units_per_unit) === holds);
          // What a unit holds can be changed. If that was after the posting, of the unit that the line says or of the one that fits, the line may be right.
          const changed = [...fit, ...all.filter((one) => one.unit === line.unit)].some((one) => one.updated_at && at(one.updated_at) > at(its.posted_at));
          unit = fit.some((one) => one.unit === line.unit) ? line.unit : fit.length === 1 && !changed ? fit[0]!.unit : undefined;
        } else unit = undefined;
        // A line that is named for its unit may have been split by Fill in Batches since: what was split off has a part of its quantity.
        if (hit && !unit)
          for (const other of (await rowsOf(ctx, object).find({ where: { [field]: line[field], order_line: line.order_line }, fields: ['id', 'line_number', 'created_at'], limit: 1000 })) as Row[])
            if (at(other.created_at) > hit.when) name(its, number, other.line_number);
        const inLedger = ledger.get(line.id);
        const sure = !inLedger || inLedger.item === item;
        if (!sure || !unit) name(its, number, line.line_number);
        const right = sure ? { item, base_unit, unit: unit ?? line.unit } : {};
        if (Object.entries(right).some(([key, value]) => line[key] !== value)) writes.push({ line, its, right });
      }
      // A line that is written looks right to the next run and to another server. So what was found is kept before anything is written.
      if (JSON.stringify(findings) !== before) await keep({});
      for (const { line, its, right } of writes) {
        const isWrong = (now: Row) => Object.entries(right).some(([key, value]) => now[key] !== value);
        // Somebody may have saved or posted it since it was read. Then it is left as it is, and named. fill-in-orders.ts may have written its status, which is that of the document.
        const { id, item: old, unit: said, quantity } = line;
        const written = await rowsOf(ctx, object).update(right, { multi: true, where: { id, item: old, unit: said, quantity, $or: [{ document_status: its.status }, { document_status: null }] } });
        if (written === 1) continue;
        // Another server at the same work may have put it right.
        const [now] = (await rowsOf(ctx, object).find({ where: { id }, fields: ['id', 'item', 'base_unit', 'unit'], limit: 1 })) as Row[];
        if (now && isWrong(now)) name(its, number, line.line_number);
      }
    });
  };
  const reports = () =>
    allPages(SIDES.length, 'erp_production_report', { receipt_line: { $ne: null } }, ['work_order', 'product', 'base_unit'], async (page) => {
      const orders = await rowsById(ctx, 'erp_work_order', page.map((report) => report.work_order), ['product', 'base_unit']);
      for (const { id, work_order, product } of page) {
        const order = orders.get(work_order);
        if (order && order.product !== product) await ctx.api.object('erp_production_report').update({ product: order.product, base_unit: order.base_unit }, { multi: true, where: { id, product } });
      }
    });

  if (!((await lines(0)) && (await lines(1)) && (await reports()))) return { outcome: 'degraded' as const, reason: 'Not finished yet. The next run goes on from here.' };
  await keep({ part: SIDES.length + 1, last_id: null, done_at: new Date().toISOString() });
  await found();
  return outcomeOf(findings);
};
