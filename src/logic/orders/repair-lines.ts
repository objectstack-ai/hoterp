import type { JobContext } from '@objectstack/spec/system';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { whole } from '../quantities.js';
import { inChunks, rowsById } from '../records.js';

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
 */
const JOB = 'erp_repair_lines';
const SIDES = [
  { document: 'erp_purchase_receipt', number: 'receipt_number', order: 'purchase_order' },
  { document: 'erp_delivery', number: 'delivery_number', order: 'sales_order' },
] as const;
const TIME = 480_000;

/** What the log keeps is text, or the object itself where the database has a type for it. */
const kept = (value: unknown): Record<string, any> => (typeof value === 'string' ? JSON.parse(value) : value) ?? {};
const at = (moment: unknown) => new Date(moment as string).getTime();

/** All rows of an object, a thousand at a time. */
const allPages = async (ctx: Ctx, object: string, where: object, fields: string[], each: (rows: Row[]) => Promise<void>) => {
  for (let last = ''; ;) {
    const rows = (await rowsOf(ctx, object).find({ where: { ...where, id: { $gt: last } }, fields: ['id', ...fields], orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 })) as Row[];
    if (rows.length) await each(rows);
    if (rows.length < 1000) return;
    last = rows[rows.length - 1].id;
  }
};

/** What the job wrote over, by the line. `touched` says whether a person changed the line afterwards. And which lines have a log at all: one that has, and no such write in it, is right. The platform removes entries by age only where an archive is set up. */
const writtenOver = async (ctx: Ctx, object: string, order: string, ids: string[]) => {
  const logged = new Set<string>();
  const found = new Map<string, { was: Record<string, any>; became: Record<string, any>; when: number; touched: boolean }>();
  for (const some of inChunks(ids, 100)) {
    const entries = (await rowsOf(ctx, 'sys_audit_log').find({
      where: { object_name: object, record_id: { $in: some } }, fields: ['id', 'record_id', 'action', 'user_id', 'old_value', 'new_value', 'created_at'], orderBy: [{ field: 'created_at', order: 'asc' }], limit: 10_000,
    })) as Row[];
    for (const { record_id, action, user_id, old_value, new_value, created_at } of entries) {
      logged.add(record_id);
      if (action !== 'update') continue;
      const hit = found.get(record_id);
      if (hit && user_id) hit.touched = true;
      if (hit || user_id) continue;
      const [was, became] = [kept(old_value), kept(new_value)];
      if (was[order] == null && became[order] != null && ('item' in became || 'unit' in became)) found.set(record_id, { was, became, when: at(created_at), touched: false });
    }
  }
  return { over: found, logged };
};

export const repairLines = async (ctx: JobContext) => {
  // One run that came to its end is enough. Later ones only ask for it here.
  if (await rowsOf(ctx, 'sys_job_run').count({ where: { job_name: JOB, status: { $in: ['success', 'degraded'] } } })) return;
  const started = Date.now();
  const inTime = () => { if (Date.now() - started > TIME) throw new Error('There was not enough time to look at all lines. The next run begins again.'); };
  const unsure: string[] = [];

  for (const { document, number, order } of SIDES) {
    const object = `${document}_line`;
    const field = document.slice(4);
    await allPages(ctx, object, { order_line: { $ne: null } }, [field, 'line_number', 'order_line', 'item', 'unit', 'quantity', 'base_unit', 'base_units_per_unit', 'document_status'], async (lines) => {
      inTime();
      const named = await rowsById(ctx, `erp_${order}_line`, lines.map((line) => line.order_line), ['item', 'base_unit']);
      const { over, logged } = await writtenOver(ctx, object, order, lines.map(({ id }) => id));
      const wrong = lines.filter((line) => {
        const right = named.get(line.order_line);
        // Posted by the piece and it says a box, or the other way round: that shows without the log too. Of a draft without one nothing shows.
        const otherUnit = () => line.base_units_per_unit != null && (line.unit === right!.base_unit) !== (whole(line.base_units_per_unit) === whole(1));
        return right && (line.item !== right.item || over.has(line.id) || (!logged.has(line.id) && (line.base_units_per_unit == null || otherUnit())));
      });
      if (!wrong.length) return;
      const documents = await rowsById(ctx, document, wrong.map((line) => line[field]), [number, 'status', 'posted_at']);
      const ledger = new Map<string, Row>();
      for (const some of inChunks(wrong, 100))
        for (const row of (await rowsOf(ctx, 'erp_stock_ledger').find({ where: { source_object: document, source_line: { $in: some.map(({ id }) => id) } }, fields: ['id', 'source_line', 'item'], limit: 1000 })) as Row[]) ledger.set(row.source_line, row);
      for (const line of wrong) {
        const { item, base_unit } = named.get(line.order_line)!;
        const its = documents.get(line[field])!;
        const posted = its.status !== 'draft';
        const hit = over.get(line.id);
        let unit: string | undefined = line.unit;
        if (hit) {
          // Nobody can have chosen another unit since then but by changing the line.
          if ('unit' in hit.became && line.unit === hit.became.unit) unit = (posted ? at(its.posted_at) < hit.when : !hit.touched) ? hit.was.unit : undefined;
        } else if (posted && line.base_units_per_unit != null) {
          const holds = whole(line.base_units_per_unit);
          const units = (await ctx.api.object('erp_item_unit').find({ where: { item }, fields: ['id', 'unit', 'base_units_per_unit'], limit: 100 })).filter((one) => whole(one.base_units_per_unit) === holds).map((one) => one.unit);
          if (holds === whole(1)) units.push(base_unit);
          unit = units.includes(line.unit) ? line.unit : units.length === 1 ? units[0] : undefined;
        } else unit = undefined;
        const inLedger = ledger.get(line.id);
        const sure = !inLedger || inLedger.item === item;
        if (!sure || !unit) unsure.push(`${its[number]} line ${line.line_number}`);
        const right = sure ? { item, base_unit, unit: unit ?? line.unit } : {};
        if (!Object.entries(right).some(([name, value]) => line[name] !== value)) continue;
        // Somebody may have saved or posted it since it was read. Then it is left as it is, and named.
        const written = await rowsOf(ctx, object).update(right, { multi: true, where: { id: line.id, item: line.item, unit: line.unit, quantity: line.quantity, document_status: line.document_status ?? null } });
        if (written === 1 || !sure || !unit) continue;
        // Another server at the same work may have put it right.
        const [now] = (await rowsOf(ctx, object).find({ where: { id: line.id }, fields: ['id', 'item', 'base_unit', 'unit'], limit: 1 })) as Row[];
        if (now && Object.entries(right).some(([name, value]) => now[name] !== value)) unsure.push(`${its[number]} line ${line.line_number}`);
      }
    });
  }

  await allPages(ctx, 'erp_production_report', { receipt_line: { $ne: null } }, ['work_order', 'product', 'base_unit'], async (reports) => {
    inTime();
    const orders = await rowsById(ctx, 'erp_work_order', reports.map((report) => report.work_order), ['product', 'base_unit']);
    for (const { id, work_order, product } of reports) {
      const order = orders.get(work_order);
      if (order && order.product !== product) await ctx.api.object('erp_production_report').update({ product: order.product, base_unit: order.base_unit }, { multi: true, where: { id, product } });
    }
  });

  if (!unsure.length) return;
  unsure.sort();
  const more = unsure.length > 50 ? ` and ${unsure.length - 50} more` : '';
  return { outcome: 'degraded' as const, reason: `Compare the item and the unit of these lines with the paper: ${unsure.slice(0, 50).join(', ')}${more}.` };
};
