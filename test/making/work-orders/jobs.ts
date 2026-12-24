import assert from 'node:assert/strict';
import { QUANTITIES } from '../../../src/posting/quantities';
import { ORDER_NUMBERS, type OrderNumbers } from '../../../src/production/order-numbers';
import type { Role } from '../../fixtures/stock-company';
import { BILL_OF_DESK, openWorkshop, type BillOf } from '../workshop';

export { BILL_OF_DESK };

/** The text about the numbers of an order as functions, to look at them alone. */
export const numbers = new Function(`${QUANTITIES}${ORDER_NUMBERS}return { plannedOf, plannedMinutesOf, reportedOf, usedAt, dueOf, numbersOf, whole, fromWhole };`)() as OrderNumbers & {
  whole(quantity: unknown): number;
  fromWhole(count: number): number;
};

type Row = Record<string, any>;
/** "MAIN is full" of docs/stages/04/examples.md. */
export const FULL = { TOP: 1000, LEG: 1000, SCREW: 1000, GLUE: 100 };

/**
 * Work orders as the examples write them: items, warehouses and operations by code and number. Activate, issues and reports are other cards: what they would leave
 * behind is written here beneath the app, a report with its ledger rows and with the numbers that `numbersOf` works out.
 */
export const openJobs = async () => {
  const room = await openWorkshop();
  const { stack, idOf, codeOf, rows, press, call } = room;
  const engine = () => stack.kernel.getService<any>('objectql');
  const system = { context: { isSystem: true } };
  const write = (object: string, values: Row) => engine().update(object, values, system);
  const seed = async (object: string, values: Row) => (await stack.seed(object, [values]))[0] as Row;
  const row = async (object: string, id: string) => (await rows(object, { id }))[0];
  const sorted = async (object: string, work_order: string, by: string) => (await rows(object, { work_order })).sort((a, b) => a[by] - b[by]);
  const materials = (order: string) => sorted('erp_work_order_material', order, 'line_number');
  const operations = (order: string) => sorted('erp_work_order_operation', order, 'operation_number');
  const decimals = async () => new Map((await rows('erp_item')).map((item) => [item.id, Number(item.decimals)]));
  const good = async (answer: Promise<{ ok: boolean; message?: string; data?: any }>) => {
    const { ok, message, data } = await answer;
    assert.ok(ok, message);
    return data?.result ?? data;
  };

  const jobs = {
    write, seed, row, materials, operations,
    /** A bill as Activate leaves it. `version` 1 is the first; the one that was active is retired. */
    async activeBill(bill: BillOf, version = 1) {
      const { id, lines } = await room.draftBill(bill);
      const units = await rows('erp_item_unit');
      for (const line of lines) {
        const { item, unit, base_unit, quantity } = await row('erp_bill_of_materials_line', line);
        const holds = unit === base_unit ? 1 : Number(units.find((other) => other.item === item && other.unit === unit)!.base_units_per_unit);
        await write('erp_bill_of_materials_line', { id: line, base_units_per_unit: holds, base_quantity: numbers.fromWhole(numbers.whole(Number(quantity) * holds)) });
      }
      for (const active of await rows('erp_bill_of_materials', { item: idOf(bill.item), status: 'active' })) await write('erp_bill_of_materials', { id: active.id, status: 'retired', active_key: null });
      await write('erp_bill_of_materials', { id, version, status: 'active', active_key: idOf(bill.item) });
      return id;
    },
    /** Puts goods into MAIN: "MAIN holds 12 TOP, 50 LEG". GLUE is of batch L1, which expires after 30 days. */
    async holds(stock: Record<string, number>) {
      if (stock.GLUE && !(await rows('erp_batch', { item: idOf('GLUE'), batch_number: 'L1' })).length) await room.batch('GLUE', 'L1', new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10));
      await room.receive('MAIN', Object.entries(stock).map(([item, quantity]) => ({ item, quantity, ...(item === 'GLUE' ? { batch: 'L1' } : {}) })));
    },
    /** A draft order with materials and operations that somebody enters. */
    async draft(product: string, quantity: number, { lines = [], steps = [], ...others }: { lines?: Row[]; steps?: Row[]; [field: string]: unknown } = {}) {
      const order = await room.draftWorkOrder({ product, quantity, ...others });
      for (const step of steps) await room.create('production', 'erp_work_order_operation', { work_order: order.id, ...step });
      for (const line of lines) await jobs.addMaterial(order.id, line);
      return order;
    },
    async addMaterial(work_order: string, { item, operation, warehouse, ...line }: Row) {
      const at = operation === undefined ? {} : { operation: (await operations(work_order)).find((step) => step.operation_number === operation)!.id };
      return room.create('production', 'erp_work_order_material', { work_order, item: idOf(item), ...at, ...(warehouse ? { warehouse: idOf(warehouse) } : {}), ...line });
    },
    tryRelease: (id: string, by: Role = 'production') => press('erp_work_order', 'erp_release_work_order', id, by),
    release: (id: string) => good(jobs.tryRelease(id)),
    /** "An order for 10 DESK". */
    async released(product: string, quantity: number, others: Row = {}) {
      const order = await jobs.draft(product, quantity, others);
      await jobs.release(order.id);
      return order;
    },
    tryReopen: (id: string) => press('erp_work_order', 'erp_reopen_work_order', id, 'production'),
    reopen: (id: string) => good(jobs.tryReopen(id)),
    tryFinish: (id: string, finish_anyway = false) => press('erp_work_order', 'erp_finish_work_order', id, 'production', { finish_anyway }),
    finish: (id: string, finish_anyway = false) => good(jobs.tryFinish(id, finish_anyway)),
    tryCancel: (id: string) => press('erp_work_order', 'erp_cancel_work_order', id, 'production'),
    tryLoadBill: (id: string) => press('erp_work_order', 'erp_load_bill', id, 'production'),
    copy: (id: string) => good(press('erp_work_order', 'erp_copy_work_order', id, 'production')),
    tryDates: (id: string, dates: Row) => press('erp_work_order', 'erp_change_work_order_dates', id, 'production', dates),
    edit: (object: 'erp_work_order' | 'erp_work_order_material' | 'erp_work_order_operation', id: string, values: Row, by: Role = 'production') =>
      call(by, 'PATCH', `/data/${object}/${id}`, values),
    remove: (object: 'erp_work_order' | 'erp_work_order_material' | 'erp_work_order_operation', id: string) => call('production', 'DELETE', `/data/${object}/${id}`),
    order: (id: string) => row('erp_work_order', id),
    /** The line of an item, or of the first with that item. */
    material: async (order: string, item: string) => (await materials(order)).find((line) => line.item === idOf(item))!,
    operation: async (order: string, number: number) => (await operations(order)).find((step) => step.operation_number === number)!,
    /** One number of every material, by item: `{ TOP: 10, LEG: 40 }`. */
    of: async (order: string, field: string) => Object.fromEntries((await materials(order)).map((line) => [codeOf(line.item), Number(line[field])])),
    /** What another card would post, written beneath the app: the ledger rows, the balances, the document and the numbers of the order. */
    async leaves(work_order: string, change: (now: { order: Row; operations: Row[]; materials: Row[] }) => Promise<void>) {
      const before = { order: await jobs.order(work_order), operations: await operations(work_order), materials: await materials(work_order) };
      const now = structuredClone(before);
      await change(now);
      const follows = numbers.numbersOf({ ...now, decimals: await decimals() } as never);
      const patches: [string, Row][] = [];
      for (const [object, was, is, more] of [
        ['erp_work_order_material', before.materials, now.materials, follows.materials], ['erp_work_order_operation', before.operations, now.operations, follows.operations],
        ['erp_work_order', [before.order], [now.order], [{ ...follows.order, id: work_order }]],
      ] as [string, Row[], Row[], Row[]][])
        for (const [i, record] of is.entries()) {
          const patch = { ...record, ...more.find(({ id }) => id === record.id) };
          const changed = Object.entries(patch).filter(([field, value]) => value !== was[i][field]);
          if (changed.length) patches.push([object, { id: record.id, ...Object.fromEntries(changed) }]);
        }
      for (const [object, patch] of patches) await write(object, patch);
    },
    async moves(item: string, quantity: number, source: Row, batch: string | null = null) {
      const place = { item, warehouse: idOf('MAIN'), batch };
      const balance = (await rows('erp_stock_balance')).find((held) => held.item === item && held.warehouse === place.warehouse && (held.batch ?? null) === batch);
      const { base_unit: unit, code: item_code } = await row('erp_item', item);
      if (balance) await write('erp_stock_balance', { id: balance.id, on_hand: numbers.fromWhole(numbers.whole(balance.on_hand) + numbers.whole(quantity)) });
      else await seed('erp_stock_balance', { ...place, item_code, unit, on_hand: quantity });
      const posted_by = (await rows('sys_user', { email: 'clerk@example.com' }))[0].id;
      await seed('erp_stock_ledger', {
        ...place, unit, quantity, ledger_date: new Date().toISOString().slice(0, 10), posted_at: new Date().toISOString(), posted_by, source_line_number: 0, ...source,
      });
    },
    /** "Assemble 6", "Check 9 + 1", with what it takes and brings. `there` lowers what it can take, as *Report anyway* does. */
    async reports(work_order: string, number: number, good_quantity: number, scrapped_quantity = 0, there: Record<string, number> = {}) {
      const step = await jobs.operation(work_order, number);
      const report = await seed('erp_production_report', { work_order, operation: step.id, good_quantity, scrapped_quantity, minutes: 0, status: 'posted' });
      const source = { source_object: 'erp_production_report', source_record: report.id, source_document_number: report.report_number };
      const places = await decimals();
      await jobs.leaves(work_order, async ({ order, operations: steps, materials: lines }) => {
        const mine = steps.find(({ id }) => id === step.id)!;
        mine.good_quantity = Number(mine.good_quantity) + good_quantity;
        mine.scrapped_quantity = Number(mine.scrapped_quantity) + scrapped_quantity;
        const reported = numbers.reportedOf(steps as never);
        for (const line of lines.filter((line) => line.how_taken === 'when_reported' && numbers.usedAt(line as never, reported)?.id === mine.id)) {
          const missing = numbers.dueOf(line as never, order as never, reported, places.get(line.item)!) - numbers.whole(line.taken_quantity);
          const takes = Math.max(0, Math.min(numbers.fromWhole(missing), there[codeOf(line.item)!] ?? Infinity));
          if (!takes) continue;
          line.taken_quantity = numbers.fromWhole(numbers.whole(line.taken_quantity) + numbers.whole(takes));
          await jobs.moves(line.item, -takes, { ...source, source_line: line.id, reason: 'used_in_making' });
        }
        if (reported.at(-1)!.id === mine.id && good_quantity) await jobs.moves(order.product, good_quantity, { ...source, source_line: report.id, reason: 'made' });
      });
      return report;
    },
    /** An issue of one material, posted. GLUE is of batch L1. */
    async issues(work_order: string, item: string, quantity: number, status: 'posted' | 'draft' = 'posted') {
      const line = await jobs.material(work_order, item);
      const issue = await seed('erp_material_issue', { work_order, warehouse: idOf('MAIN'), status });
      const batch = item === 'GLUE' ? idOf('L1') : null;
      const { id } = await seed('erp_material_issue_line', { material_issue: issue.id, line_number: 1, material: line.id, item: line.item, batch, unit: line.base_unit, base_unit: line.base_unit, quantity, base_quantity: quantity });
      if (status === 'posted')
        await jobs.leaves(work_order, async ({ materials: lines }) => {
          const mine = lines.find((other) => other.id === line.id)!;
          mine.issued_quantity = numbers.fromWhole(numbers.whole(mine.issued_quantity) + numbers.whole(quantity));
          await jobs.moves(line.item, -quantity, { source_object: 'erp_material_issue', source_record: issue.id, source_line: id, source_document_number: issue.issue_number, reason: 'used_in_making' }, batch);
        });
      return issue;
    },
  };
  return { ...room, ...jobs };
};
export type Jobs = Awaited<ReturnType<typeof openJobs>>;
