import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { day, UNITS, type Role } from '../../fixtures/stock-company';
import type { Answer } from '../../kit/app';
import type { MakingStep } from '../../oracle/making-story';
import { createModel, type Model } from '../../oracle/model';
import { play, settle, story, world, type AnyStep } from '../../oracle/story';
import { openJobs, type Jobs } from './jobs';

/** `STORIES=20 FROM_SEED=100 pnpm vitest run test/making/work-orders/stories.test.ts` tells others. */
const SEEDS = Array.from({ length: Number(process.env.STORIES ?? 2) }, (_, i) => Number(process.env.FROM_SEED ?? 1) + i);
const LENGTH = 130;
const ROLES: Record<string, Role> = { production: 'production', 'shop floor': 'shopFloor', 'fetches materials': 'fetchesMaterials', clerk: 'clerk', manager: 'manager' };
/** The second calculation takes an operation without a name, and the app does not. */
const NAMELESS = 'Step';
const BASE_UNITS: Record<string, string> = { piece: UNITS.piece, litre: UNITS.litre, kilogram: UNITS.kilogram, metre: 'MTR', gram: 'GRM' };

type Shown = ReturnType<Model['making']['order']>;
type Row = Record<string, any>;
const OURS = ['save work order', 'load bill', 'release work order', 'reopen work order', 'finish', 'cancel work order', 'delete work order', 'copy work order', 'change work dates', 'reserve for work order', 'free materials'];
const isOurs = (step: AnyStep): step is Extract<MakingStep, { order: any }> => OURS.includes(step.do);

/**
 * Random stories of work orders, told to the app and to the second calculation (test/oracle/README.md). What belongs to a work order is pressed and saved in the
 * app, and compared after every step. Stock, bills, issues and reports are other cards: what they did in the second calculation is written beneath the app, and so
 * is what the orders have reserved. ⛔ So the app's own reservations are not compared here: test/making/issues and test/making/reports do that.
 */
describe('Stories of work orders', () => {
  const today = day();
  const places = world(today, false, true);
  let shop: Jobs;
  /** Record ids of what the story made, by the name it gives it. */
  let made: Map<string, string>;
  /** Of each operation of an order, by order and the number that the second calculation knows it by. */
  let steps: Map<string, string>;

  const seedAs = async (object: string, code: string, values: Row) => shop.know(code, (await shop.seed(object, values)).id);
  beforeAll(async () => {
    shop = await openJobs();
    const [{ id: keeper }] = await shop.rows('sys_user', { email: 'manager@example.com' });
    for (const code of [...places.warehouses, places.inactiveWarehouse]) await seedAs('erp_warehouse', code, { code, name: code, keeper, active: code !== places.inactiveWarehouse });
    for (const { code, unit, decimals, batches = false } of places.items) await seedAs('erp_item', code, { code, name: code, kind: 'stock', base_unit: BASE_UNITS[unit], decimals, batch_tracked: batches, active: true });
  });
  afterAll(() => shop?.close());
  afterEach(() => vi.useRealTimers());

  const opKey = (order: string, line: number) => `${order} ${line}`;
  const batchId = async (item: string, number: string | null | undefined) => {
    if (number == null) return null;
    const code = `${item} ${number}`;
    const [there] = await shop.rows('erp_batch', { item: shop.idOf(item), batch_number: number });
    const id = there?.id ?? (await shop.seed('erp_batch', { item: shop.idOf(item), batch_number: number })).id;
    shop.know(code, id);
    return id as string;
  };
  const materialRows = (order: string) => shop.materials(made.get(order)!);

  // ---- What other cards did ----

  const mirrorBills = async (model: Model) => {
    const wanted = model.making.bills().map((id) => ({ ...model.making.bill(id), id })).sort((a, b) => Number(a.status === 'active') - Number(b.status === 'active'));
    for (const bill of wanted) {
      const item = shop.idOf(bill.item);
      let id = made.get(bill.id);
      if (!id) made.set(bill.id, (id = (await shop.seed('erp_bill_of_materials', { item, item_code: bill.item, base_unit: (await shop.row('erp_item', item)).base_unit, makes: 1, status: 'draft', version: bill.version })).id));
      const there = await shop.row('erp_bill_of_materials', id!);
      if (there.status === bill.status) continue;
      if (there.status === 'draft') {
        const operations = new Map<number, string>();
        for (const one of bill.operations)
          operations.set(one.number, (await shop.seed('erp_bill_of_materials_operation', {
            bill: id, operation_number: one.number, name: one.name || NAMELESS, setup_minutes: Number(one.setup), minutes: Number(one.minutes), reported: one.reported, work_center: one.workCenter ? shop.idOf(one.workCenter) : null,
          })).id);
        for (const [i, line] of bill.lines.entries()) {
          const unit = (await shop.row('erp_item', shop.idOf(line.item))).base_unit;
          await shop.seed('erp_bill_of_materials_line', {
            bill: id, line_number: i + 1, item: shop.idOf(line.item), unit, base_unit: unit, base_units_per_unit: 1, quantity: Number(line.baseQuantity), base_quantity: Number(line.baseQuantity),
            waste_percent: Number(line.waste), how_taken: line.how.replace(' ', '_'), operation: line.operation === null ? null : operations.get(line.operation),
          });
        }
      }
      await shop.write('erp_bill_of_materials', { id, makes: Number(bill.makes), may_exceed_percent: Number(bill.mayExceed), status: bill.status, active_key: bill.status === 'active' ? item : null });
    }
  };
  const mirrorStock = async (model: Model) => {
    // A batch that a report made got its expiry from that.
    for (const { item, batch } of model.balances())
      if (batch !== null) await shop.write('erp_batch', { id: await batchId(item, batch), expires_on: model.making.batch(item, batch).expires ?? null });
    const balances = new Map(model.balances().map((one) => [[one.item, one.warehouse, one.batch ?? ''].join('|'), one]));
    const there = await shop.rows('erp_stock_balance');
    const known = new Set<string>();
    for (const balance of there) {
      const key = [shop.codeOf(balance.item), shop.codeOf(balance.warehouse), balance.batch ? shop.codeOf(balance.batch)!.split(' ')[1] : ''].join('|');
      known.add(key);
      const on_hand = Number(balances.get(key)?.onHand ?? 0);
      if (Number(balance.on_hand) !== on_hand) await shop.write('erp_stock_balance', { id: balance.id, on_hand });
    }
    for (const [key, one] of balances)
      if (!known.has(key))
        await shop.seed('erp_stock_balance', {
          item: shop.idOf(one.item), item_code: one.item, warehouse: shop.idOf(one.warehouse), batch: await batchId(one.item, one.batch), unit: (await shop.row('erp_item', shop.idOf(one.item))).base_unit, on_hand: Number(one.onHand),
        });
  };
  /** Issues, returns and reports, with the materials that only an issue added and the quantities they left on their orders. */
  const mirrorDocuments = async (model: Model) => {
    const { making } = model;
    const touched = new Set<string>();
    for (const id of making.orders()) {
      const known = await materialRows(id);
      for (const line of making.order(id).materials.slice(known.length)) {
        const base_unit = (await shop.row('erp_item', shop.idOf(line.item))).base_unit;
        const line_number = Number((await shop.order(made.get(id)!)).last_line_number) + 1;
        await shop.seed('erp_work_order_material', { work_order: made.get(id), line_number, item: shop.idOf(line.item), base_unit, base_quantity: 0, planned_quantity: 0, required_quantity: 0, how_taken: 'by_hand', released: true, warehouse: line.warehouse && shop.idOf(line.warehouse) });
        await shop.write('erp_work_order', { id: made.get(id), last_line_number: line_number });
      }
    }
    const materialId = async (order: string, line: number) => (await materialRows(order))[making.order(order).materials.findIndex((one) => one.line === line)]?.id ?? null;
    for (const [object, ids] of [['erp_material_issue', making.issues()], ['erp_production_report', making.reports()]] as const)
      for (const row of await shop.rows(object)) {
        const name = [...made].find(([, id]) => id === row.id)?.[0];
        if (name && ids.includes(name)) continue;
        if (object === 'erp_material_issue') await shop.stack.kernel.getService<any>('objectql').delete('erp_material_issue_line', { multi: true, where: { material_issue: row.id }, context: { isSystem: true } });
        await shop.stack.kernel.getService<any>('objectql').delete(object, { where: { id: row.id }, context: { isSystem: true } });
        if (name) made.delete(name);
      }
    for (const id of making.issues()) {
      const issue = making.issue(id);
      if (!made.has(id)) made.set(id, (await shop.seed('erp_material_issue', { kind: issue.kind, work_order: made.get(issue.order), warehouse: shop.idOf(issue.warehouse), status: 'draft' })).id);
      const there = await shop.row('erp_material_issue', made.get(id)!);
      if (there.status !== 'draft' && there.status === issue.status) continue;
      const engine = shop.stack.kernel.getService<any>('objectql');
      if (there.status === 'draft') {
        await engine.delete('erp_material_issue_line', { multi: true, where: { material_issue: there.id }, context: { isSystem: true } });
        for (const [i, line] of issue.lines.entries()) {
          const unit = (await shop.row('erp_item', shop.idOf(line.item))).base_unit;
          await shop.seed('erp_material_issue_line', {
            material_issue: there.id, line_number: i + 1, item: shop.idOf(line.item), unit, base_unit: unit, quantity: 1, material: line.material === undefined ? null : await materialId(issue.order, line.material),
          });
        }
      }
      if (there.status !== issue.status) await shop.write('erp_material_issue', { id: there.id, status: issue.status });
      touched.add(issue.order);
    }
    for (const id of making.reports()) {
      const report = making.reportOf(id);
      const operation = making.order(report.order).operations.find((one) => one.number === report.operation)!;
      if (!made.has(id)) {
        const started = report.startedAt === null ? {} : { started_at: new Date(report.startedAt).toISOString(), started_key: id };
        const row = await shop.seed('erp_production_report', { work_order: made.get(report.order), operation: steps.get(opKey(report.order, operation.line)), status: 'draft', good_quantity: Number(report.good), scrapped_quantity: Number(report.scrapped), ...started });
        made.set(id, row.id);
      }
      const there = await shop.row('erp_production_report', made.get(id)!);
      if (there.status === report.status) continue;
      await shop.write('erp_production_report', { id: there.id, status: report.status });
      if (there.status === 'draft' && 'takes' in report)
        for (const take of report.takes) {
          const material = (await shop.row('erp_work_order_material', (await materialId(report.order, take.material))!))!;
          const [{ id: posted_by }] = await shop.rows('sys_user', { email: 'clerk@example.com' });
          await shop.seed('erp_stock_ledger', {
            item: material.item, warehouse: material.warehouse, unit: material.base_unit, quantity: -Number(take.quantity) || 1, reason: 'used_in_making', ledger_date: today, posted_at: new Date().toISOString(), posted_by,
            source_object: 'erp_production_report', source_record: there.id, source_line: material.id, source_line_number: 0, source_document_number: there.report_number,
          });
        }
      touched.add(report.order);
    }
    for (const id of touched)
      await shop.leaves(made.get(id)!, async ({ operations, materials }) => {
        const shown = making.order(id);
        for (const one of shown.operations) Object.assign(operations.find((row) => row.id === steps.get(opKey(id, one.line)))!, { good_quantity: Number(one.good), scrapped_quantity: Number(one.scrapped) });
        for (const [i, one] of shown.materials.entries()) Object.assign(materials[i], { issued_quantity: Number(one.issued), returned_quantity: Number(one.returned), taken_quantity: Number(one.taken) });
      });
  };

  /** What the job of rule 43 and those documents left reserved, and links of an order whose save was refused half-way. */
  const mirrorReserving = async ({ making }: Model) => {
    for (const name of making.orders()) {
      const shown = making.order(name);
      const rows = await materialRows(name);
      for (const [i, { reserved }] of shown.materials.entries()) if (Number(rows[i].reserved_quantity ?? 0) !== Number(reserved)) await shop.write('erp_work_order_material', { id: rows[i].id, reserved_quantity: Number(reserved) });
      const work_order_material = await madeFor(making, shown.for);
      if (((await shop.order(made.get(name)!)).work_order_material ?? null) !== work_order_material) await shop.write('erp_work_order', { id: made.get(name), work_order_material });
    }
  };
  /** The material that an order is made for. */
  const madeFor = async (making: Model['making'], ref: Shown['for']) =>
    ref ? ((await materialRows(ref.order))[making.order(ref.order).materials.findIndex(({ line }) => line === ref.line)].id as string) : null;

  // ---- What this card does ----

  /** The operations of the order by the numbers of the second calculation, after it made or filled an order. */
  const learnSteps = async (name: string, shown: Shown) => {
    const rows = await shop.operations(made.get(name)!);
    for (const [i, one] of [...shown.operations].sort((a, b) => a.number - b.number).entries()) if (rows[i]) steps.set(opKey(name, one.line), rows[i].id);
  };
  type Saved = Extract<MakingStep, { do: 'save work order' }>;
  /** Saves an order the way a form with its two lists does, one record after the other, until one is refused. */
  const save = async ({ order, by }: Saved, before: Shown | undefined, after: Shown | undefined, madeForId: string | null | undefined): Promise<Answer> => {
    const role = ROLES[by];
    let last = { ok: true, status: 200 } as Answer;
    const call = async (method: string, path: string, values?: Row) => {
      if (last.ok) last = await shop.call(role, method, `/data/${path}`, values);
      return last;
    };
    const head = {
      ...(order.bill === undefined ? {} : { bill: order.bill === null ? null : (made.get(order.bill) ?? null) }), quantity: Number(order.quantity), material_warehouse: order.from && shop.idOf(order.from), product_warehouse: shop.idOf(order.to),
      ...(order.mayExceed === undefined ? {} : { may_exceed_percent: Number(order.mayExceed) }), ...(order.start === undefined ? {} : { start_on: order.start }), ...(order.due === undefined ? {} : { due_on: order.due }),
      ...(order.reserve ? { reserve_stock: order.reserve.replace(' ', '_') } : {}), ...(madeForId === undefined ? {} : { work_order_material: madeForId }),
    };
    if (!made.has(order.id)) {
      await call('POST', 'erp_work_order', { product: shop.idOf(order.product), ...head });
      if (!last.ok) return last;
      made.set(order.id, (last.data.record ?? last.data).id);
      if (after) await learnSteps(order.id, after);
    } else await call('PATCH', `erp_work_order/${made.get(order.id)}`, { product: shop.idOf(order.product), ...head });
    const work_order = made.get(order.id)!;
    const wasOperations = before?.operations ?? [];
    const numbered = new Map<number, string>();
    const later: (() => Promise<unknown>)[] = [];
    if (order.operations) {
      const taken = after ? after.operations.map(({ line }) => line).filter((line) => !wasOperations.some((one) => one.line === line)).sort((a, b) => a - b) : [];
      for (const one of order.operations) {
        const values = {
          operation_number: one.number, name: one.name || NAMELESS, setup_minutes: Number(one.setup ?? 0), minutes: Number(one.minutes ?? 0), reported: one.reported ?? false, work_center: one.workCenter ? shop.idOf(one.workCenter) : null,
        };
        const old = one.line === undefined ? undefined : wasOperations.find(({ line }) => line === one.line);
        if (old) {
          const id = steps.get(opKey(order.id, old.line))!;
          numbered.set(one.number, id);
          const row = (await shop.row('erp_work_order_operation', id))!;
          const changed = Object.fromEntries(Object.entries(values).filter(([field, value]) => (typeof value === 'number' ? Number(row[field] ?? 0) : typeof value === 'boolean' ? Boolean(row[field]) : (row[field] ?? null)) !== value));
          // A mark is taken off only after the materials have left the operation.
          if (Object.keys(changed).length) later.push(() => call('PATCH', `erp_work_order_operation/${id}`, changed));
        } else {
          const { ok, data } = await call('POST', 'erp_work_order_operation', { work_order, ...values });
          if (!ok) return last;
          const id = (data.record ?? data).id;
          numbered.set(one.number, id);
          const line = taken.shift();
          if (line !== undefined) steps.set(opKey(order.id, line), id);
        }
      }
      for (const gone of wasOperations.filter(({ line }) => !order.operations!.some((one) => one.line === line)))
        later.push(() => call('DELETE', `erp_work_order_operation/${steps.get(opKey(order.id, gone.line))}`));
    } else for (const { line, number } of (after ?? before)?.operations ?? []) numbered.set(number, steps.get(opKey(order.id, line))!);
    if (order.materials) {
      const rows = before ? await materialRows(order.id) : [];
      const was = before?.materials ?? [];
      for (const one of order.materials) {
        const at = was.findIndex(({ line }) => line === one.line);
        const values = {
          item: shop.idOf(one.item), base_quantity: Number(one.quantity), waste_percent: Number(one.waste ?? 0), operation: one.operation === undefined ? null : (numbered.get(one.operation) ?? null),
          ...(one.how ? { how_taken: one.how.replace(' ', '_') } : {}), ...(one.warehouse ? { warehouse: shop.idOf(one.warehouse) } : {}),
        };
        if (at < 0) await call('POST', 'erp_work_order_material', { work_order, ...values });
        else {
          const changed = Object.fromEntries(Object.entries(values).filter(([field, value]) => (typeof value === 'number' ? Number(rows[at][field] ?? 0) : (rows[at][field] ?? null)) !== value));
          if (Object.keys(changed).length) await call('PATCH', `erp_work_order_material/${rows[at].id}`, changed);
        }
      }
      for (const [i, { line }] of was.entries()) if (!order.materials.some((one) => one.line === line)) await call('DELETE', `erp_work_order_material/${rows[i].id}`);
    }
    for (const change of later) await change();
    return last;
  };
  /** Puts an order back as it was before a save that was refused half-way. */
  const putBack = async (name: string, snapshot: { order?: Row; operations: Row[]; materials: Row[] }) => {
    const engine = shop.stack.kernel.getService<any>('objectql');
    const id = made.get(name);
    if (!id) return;
    for (const [object, rows, was] of [
      ['erp_work_order_material', await shop.materials(id), snapshot.materials], ['erp_work_order_operation', await shop.operations(id), snapshot.operations],
    ] as const)
      for (const row of rows) if (!was.some((old) => old.id === row.id)) await engine.delete(object, { where: { id: row.id }, context: { isSystem: true } });
    if (!snapshot.order) {
      await engine.delete('erp_work_order', { where: { id }, context: { isSystem: true } });
      return void made.delete(name);
    }
    for (const [object, rows, was] of [
      ['erp_work_order_operation', await shop.operations(id), snapshot.operations], ['erp_work_order_material', await shop.materials(id), snapshot.materials], ['erp_work_order', [await shop.order(id)], [snapshot.order]],
    ] as const)
      for (const { created_at: _c, updated_at: _u, today: _t, ...old } of was) await (rows.some((row) => row.id === old.id) ? shop.write(object, old) : shop.seed(object, old));
  };
  const press = async (step: Exclude<Extract<MakingStep, { order: any }>, Saved>): Promise<Answer> => {
    const [id, role] = [made.get(step.order as string)!, ROLES[step.by]];
    const button = (name: string, params?: Row) => shop.press('erp_work_order', name, id, role, params);
    switch (step.do) {
      case 'load bill': return button('erp_load_bill');
      case 'release work order': return button('erp_release_work_order');
      case 'reopen work order': return button('erp_reopen_work_order');
      case 'finish': return button('erp_finish_work_order', { finish_anyway: step.anyway });
      case 'cancel work order': return button('erp_cancel_work_order');
      case 'copy work order': return button('erp_copy_work_order');
      case 'change work dates': return button('erp_change_work_order_dates', { ...(step.start === undefined ? {} : { start_on: step.start }), ...(step.due === undefined ? {} : { due_on: step.due }) });
      case 'reserve for work order': return button('erp_reserve_materials');
      case 'free materials': {
        if (!step.lines) return button('erp_free_materials');
        const [shown, rows] = [lines(step.order), await materialRows(step.order)];
        return shop.call(role, 'POST', '/actions/erp_work_order_material/erp_free_material_lines', { params: { _selectedIds: step.lines.map((line) => rows[shown.indexOf(line)].id) } });
      }
      case 'delete work order': return shop.call(role, 'DELETE', `/data/erp_work_order/${id}`);
      default: throw new Error(`No such step here: ${step.do}`);
    }
  };

  /** The materials of an order by the numbers that the second calculation knows them by. */
  let lines: (order: string) => number[];

  const day10 = (value: unknown) => (value == null ? null : String(value).slice(0, 10));
  const inApp = async (name: string) => {
    const order = await shop.order(made.get(name)!);
    const operations = await shop.operations(order.id);
    return {
      status: order.status, revision: order.revision, reserve: order.reserve_stock.replace('_', ' '), for: order.work_order_material ?? null, product: shop.codeOf(order.product), bill: [...made].find(([, id]) => id === order.bill)?.[0] ?? null, start: day10(order.start_on), due: day10(order.due_on),
      numbers: ['bill_makes', 'quantity', 'may_exceed_percent', 'to_make_quantity', 'made_quantity', 'open_quantity'].map((field) => Number(order[field])),
      operations: operations.map((one) => [
        one.operation_number, one.name, one.work_center ? shop.codeOf(one.work_center) : null, Boolean(one.reported), Boolean(one.released),
        ...['setup_minutes', 'minutes', 'planned_minutes', 'good_quantity', 'scrapped_quantity', 'ready_quantity', 'left_to_do_quantity'].map((field) => Number(one[field] ?? 0)), day10(one.due_on),
      ]),
      materials: (await shop.materials(order.id)).map((one) => [
        shop.codeOf(one.item), shop.codeOf(one.warehouse), one.how_taken, Boolean(one.released), operations.find(({ id }) => id === one.operation)?.operation_number ?? null,
        ...['base', 'planned', 'required', 'issued', 'returned', 'taken', 'used', 'owed', 'still_needed', 'reserved', 'more_than_planned'].map((field) => Number(one[`${field}_quantity`])), Number(one.waste_percent ?? 0),
      ]),
    };
  };
  const inModel = async (making: Model['making'], shown: Shown, releasedSteps: (line: number) => boolean) => ({
    status: shown.status, revision: shown.revision, reserve: shown.reserve, for: await madeFor(making, shown.for), product: shown.product, bill: shown.bill, start: shown.start, due: shown.due,
    numbers: [shown.makes, shown.quantity, shown.mayExceed, shown.toMake, shown.made, shown.open].map(Number),
    operations: shown.operations.map((one) => [
      one.number, one.name || NAMELESS, one.workCenter, one.reported, releasedSteps(one.line), ...[one.setup, one.minutes, one.planned, one.good, one.scrapped, one.ready, one.leftToDo].map(Number), shown.due,
    ]),
    materials: shown.materials.map((one) => [
      one.item, one.warehouse, one.how.replace(' ', '_'), one.released, one.operation,
      ...[one.quantity, one.planned, one.required, one.issued, one.returned, one.taken, one.used, one.owed, one.stillNeeded, one.reserved, one.moreThanPlanned, one.waste].map(Number),
    ]),
  });

  it.each(SEEDS)('seed %i', async (seed) => {
    await shop.empty();
    made = new Map();
    steps = new Map();
    for (const { code, active = true } of places.items) await shop.write('erp_item', { id: shop.idOf(code), active });
    for (const { item, number, expires } of places.batches) await seedAs('erp_batch', `${item} ${number}`, { item: shop.idOf(item), batch_number: number, expires_on: expires ?? null });
    for (const { code, active = true } of places.workshop!.centers) await seedAs('erp_work_center', code, { code, name: code, active });
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(today) + 12 * 3_600_000 });
    const moments: number[] = [];
    const model = createModel({ now: () => moments.at(-1) ?? Date.now(), workOrderReservations: true });
    settle(model, places);
    const { making } = model;
    lines = (order) => making.order(order).materials.map(({ line }) => line);
    const known = <T>(read: () => T) => {
      try { return read(); } catch { return undefined; }
    };
    /** Which operations the second calculation has released: it does not show it, and it is all of them at every Release. */
    const releasedSteps = new Set<string>();

    const told = story({ seed, today, length: LENGTH, making: true, workOrderReservations: true, kinds: { count: false } });
    const did: Record<string, number> = {};
    const untold = new Set<string>();
    for (const [i, step] of told.entries()) {
      // The fields of the app take no quantity and no operation number below zero, and the second calculation does.
      if (step.do === 'save work order' && (Number(step.order.quantity) < 0 || step.order.operations?.some((one) => one.number < 0))) break;
      // Nor is a report saved for an operation that is not reported (rule 114).
      if (step.do === 'save report' && !known(() => making.order(step.report.order).operations.find((one) => one.number === step.report.operation)?.reported)) untold.add(step.report.id);
      if ([(step as Row).report?.id, (step as Row).report, (step as Row).document].some((name) => untold.has(name))) {
        moments.push(Date.now());
        continue;
      }
      if (step.do === 'next day') vi.setSystemTime(Date.parse(step.day));
      moments.push(Date.now());
      const about = `step ${i}, ${JSON.stringify(step)}`;
      if (!isOurs(step)) {
        play(model, step, moments, places);
        if (step.do === 'switch item') await shop.write('erp_item', { id: shop.idOf(step.item), active: step.active });
      } else {
        await mirrorBills(model);
        await mirrorStock(model);
        await mirrorDocuments(model);
        await mirrorReserving(model);
        const name = step.do === 'save work order' ? step.order.id : step.order;
        const before = known(() => making.order(name));
        const id = made.get(name);
        const snapshot = { order: id ? await shop.order(id) : undefined, operations: id ? await shop.operations(id) : [], materials: id ? await shop.materials(id) : [] };
        const madeForId = step.do === 'save work order' && step.order.for !== undefined ? await madeFor(making, step.order.for) : undefined;
        const expected = play(model, step, moments, places);
        const after = known(() => making.order(name));
        const answer = step.do === 'save work order' ? await save(step, before, expected.ok ? after : undefined, madeForId) : await press(step);
        expect(answer.ok, `${about}: the second calculation says ${JSON.stringify(expected)}, the app ${JSON.stringify(answer)}`).toBe(expected.ok);
        did[`${step.do} ${answer.ok ? 'done' : 'refused'}`] = (did[`${step.do} ${answer.ok ? 'done' : 'refused'}`] ?? 0) + 1;
        if (!answer.ok && step.do === 'save work order') await putBack(name, snapshot);
        if (answer.ok && step.do === 'copy work order') {
          made.set(step.as, answer.data.id);
          await learnSteps(step.as, making.order(step.as));
          expect(await inApp(step.as), about).toEqual(await inModel(making, making.order(step.as), () => false));
        }
        if (answer.ok && step.do === 'load bill') await learnSteps(name, after!);
        if (answer.ok && step.do === 'release work order') {
          for (const { line } of after!.operations) releasedSteps.add(opKey(name, line));
          await learnSteps(name, after!); // the operation that Release adds
          const { missing = [], withoutMaterials } = expected as Extract<typeof expected, { ok: true }>;
          const place = (one: Row) => `${one.item} ${one.warehouse} ${Number(one.quantity)}`;
          expect((answer.data?.short ?? []).map(place), about).toEqual(missing.map(place));
          expect(answer.data?.outcome === 'no_materials', about).toBe(Boolean(withoutMaterials));
        }
        if (answer.ok && step.do === 'finish') {
          const { waiting = [], beyond = [], drafts = [] } = expected as Extract<typeof expected, { ok: true }>;
          expect(answer.data?.waiting ?? '', about).toBe(waiting.map(({ operation, pieces }) => `${operation} ${after!.operations.find((one) => one.number === operation)!.name || NAMELESS}: ${Number(pieces)}`).join(', '));
          expect(answer.data?.beyond ?? '', about).toBe(beyond.map(({ item, quantity }) => `${item} ${Number(quantity)}`).join(', '));
          expect(answer.data?.drafts ? answer.data.drafts.split(', ').length : 0, about).toBe(drafts.length);
        }
        if (answer.ok && step.do === 'delete work order') {
          expect(await shop.rows('erp_work_order', { id })).toHaveLength(0);
          made.delete(name);
        }
        // Started work goes with Finish and Cancel, and everything else stays.
        for (const object of ['erp_material_issue', 'erp_production_report'] as const) {
          const kept = object === 'erp_material_issue' ? making.issues() : making.reports();
          expect((await shop.rows(object)).map((row) => [...made].find(([, known]) => known === row.id)?.[0]).sort(), about).toEqual([...kept].sort());
        }
        // An order that was made for a material of this one can have lost its link.
        for (const other of making.orders().filter((one) => one !== name))
          expect((await shop.order(made.get(other)!)).work_order_material ?? null, `${about}: ${other}`).toBe(await madeFor(making, making.order(other).for));
        if (known(() => making.order(name))) expect(await inApp(name), about).toEqual(await inModel(making, making.order(name), (line) => releasedSteps.has(opKey(name, line))));
      }
      vi.setSystemTime(Date.now() + 1000);
    }
    if (process.env.STORIES) console.log(seed, did);
    expect(did['release work order done']).toBeGreaterThan(0);
  }, 300_000);
});
