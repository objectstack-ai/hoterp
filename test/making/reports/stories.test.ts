import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PostMovement } from '../../../src/actions/post-movement.action';
import { PostProductionReport, ReportOperation, ReverseProductionReport, StartOperation, StopWork } from '../../../src/actions/production-reports.action';
import { day } from '../../fixtures/stock-company';
import type { Answer } from '../../kit/app';
import type { MakingStep } from '../../oracle/making-story';
import { createModel, type Model, type Report } from '../../oracle/model';
import { play, settle, story, world, type Step } from '../../oracle/story';
import { expectSameStock, refusedWith, type Acts, type Stage } from '../../movements/storyteller';
import { reverse } from '../../reverse/reversing';
import { shareOut } from '../../orders/reserving/share-out';
import { openFloor, type Floor } from './floor';

/** `STORIES=40 FROM_SEED=100 pnpm vitest run test/making/reports/stories.test.ts` tells others. */
const SEEDS = Array.from({ length: Number(process.env.STORIES ?? 2) }, (_, i) => Number(process.env.FROM_SEED ?? 1) + i);
const LENGTH = Number(process.env.LENGTH ?? 120);

type Told = Exclude<Step, { do: 'fill batches' | 'start count' | 'load stock' | 'enter' | 'work out' | 'post count' }> | MakingStep | { do: 'share out' };
const PEOPLE = ['Ann', 'Ben', 'Cid'];
const HOLDS = { production: 'erp_production', 'shop floor': 'erp_shop_floor', 'fetches materials': 'erp_fetches_materials', clerk: 'erp_stock_clerk', manager: 'erp_stock_manager' };
const ROLES = { production: 'production', 'shop floor': 'shopFloor', 'fetches materials': 'fetchesMaterials', clerk: 'clerk', manager: 'manager' } as const;
/** Buttons also refuse with what the platform says to somebody who does not hold their capability. */
const answers = (answer: Answer, action: { refusals?: object }) => refusedWith(answer, [...Object.keys(action.refusals!), 'PERMISSION_DENIED']);

/**
 * Random work orders with reports, Start, Stop and reversals, between receipts, issues and transfers, told to the app and to the second calculation
 * (test/oracle/README.md). They agree after every step. Materials issued by hand, changed orders and new versions of a bill are told by the cards that build them.
 * A work order is entered as it is in the second calculation, because what may be entered is not what is compared here.
 */
describe('Random reports come out as the second calculation has them', () => {
  const today = day();
  const places = world(today, false, true);
  const unitOf = (name: string) => `STORY_${name.toUpperCase()}`;
  let shop: Floor;
  let room: Stage['room'];
  const people: Record<string, string> = {};

  beforeAll(async () => {
    shop = await openFloor();
    room = shop as unknown as Stage['room'];
    const [admin, keeper] = [await shop.stack.signIn(), (await shop.rows('sys_user', { email: 'manager@example.com' }))[0].id];
    for (const name of new Set(places.items.flatMap(({ unit, units = {} }) => [unit, ...Object.keys(units)])))
      expect((await shop.stack.apiAs(admin, 'POST', '/data/sys_unit', { code: unitOf(name), label: name, dimension: 'package' })).status).toBe(201);
    for (const code of [...places.warehouses, places.inactiveWarehouse])
      shop.know(code, (await shop.create('masterData', 'erp_warehouse', { code, name: code, keeper, active: code !== places.inactiveWarehouse })).id);
    for (const { code, parent } of places.groups) shop.know(code, (await shop.create('masterData', 'erp_item_group', { name: code, parent_group: parent && shop.idOf(parent) })).id);
    for (const { code, group, unit, decimals, batches = false, shelfLife, units = {} } of places.items) {
      const { id: item } = await shop.create('masterData', 'erp_item', {
        code, name: code, item_group: shop.idOf(group!), base_unit: unitOf(unit), decimals, batch_tracked: batches, ...(shelfLife ? { shelf_life_days: shelfLife } : {}),
      });
      shop.know(code, item);
      for (const [name, holds] of Object.entries(units)) await shop.create('masterData', 'erp_item_unit', { item, unit: unitOf(name), base_units_per_unit: Number(holds) });
    }
    for (const person of PEOPLE) {
      const email = `${person.toLowerCase()}@example.com`;
      (shop.tokens as Record<string, string>)[person] = await shop.stack.signUp(email);
      people[person] = (await shop.rows('sys_user', { email }))[0].id;
    }
  });
  afterAll(() => shop?.close());
  afterEach(() => vi.useRealTimers());
  beforeEach(async () => {
    await shop.empty();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(today) + 12 * 3_600_000 });
    for (const code of ['LAMP', 'FRAM']) await shop.call('masterData', 'PATCH', `/data/erp_item/${shop.idOf(code)}`, { active: true });
    for (const { code, units = {} } of places.items) for (const [name, holds] of Object.entries(units)) await shop.unitHolds(code, unitOf(name), Number(holds));
    for (const { item, number, expires } of places.batches) await shop.batch(item, number, expires);
  });

  /** The active bills of the beginning, as Activate leaves them. */
  const enterBills = async (model: Model) => {
    for (const { code, hourlyRate, active = true } of places.workshop!.centers) shop.know(code, (await shop.seed('erp_work_center', { code, name: code, active, hourly_rate: Number(hourlyRate ?? 0) })).id);
    for (const { id: bill, item } of places.workshop!.bills) {
      const { makes, mayExceed, lines, operations } = model.making.bill(bill);
      const { id } = await shop.seed('erp_bill_of_materials', { item: shop.idOf(item), makes: Number(makes), may_exceed_percent: Number(mayExceed), version: 1 });
      const steps = new Map<number, string>();
      for (const { number, name, setup, minutes, reported, workCenter } of operations)
        steps.set(number, (await shop.seed('erp_bill_of_materials_operation', {
          bill: id, operation_number: number, name: name || `Step ${number}`, setup_minutes: Number(setup), minutes: Number(minutes), reported, work_center: workCenter ? shop.idOf(workCenter) : null,
        })).id);
      for (const { line, item: material, quantity, unit, waste, how, operation } of lines) {
        const { unit: base, units = {} } = places.items.find(({ code }) => code === material)!;
        const base_units_per_unit = !unit || unit === base ? 1 : Number(units[unit]);
        await shop.seed('erp_bill_of_materials_line', {
          bill: id, line_number: line, item: shop.idOf(material), quantity: Number(quantity), unit: unitOf(unit || base), waste_percent: Number(waste), how_taken: how!.replaceAll(' ', '_'),
          operation: operation == null ? null : steps.get(operation), base_unit: unitOf(base), base_units_per_unit, base_quantity: Math.round(Number(quantity) * base_units_per_unit * 1e5) / 1e5,
        });
      }
      await shop.write('erp_bill_of_materials', { id, status: 'active', active_key: shop.idOf(item) });
    }
  };

  it.each(SEEDS)('seed %i', async (seed) => {
    const moments: number[] = [];
    const model = createModel({ now: () => moments.at(-1) ?? Date.now(), workOrderReservations: true });
    settle(model, places);
    await enterBills(model);
    const { making } = model;
    const documents: Stage['documents'] = new Map();
    /** By the name of the story: the order in the app, and its number, after which batches are named. */
    const orders = new Map<string, { id: string; number: string }>();
    const reports = new Map<string, { id: string; by: 'shopFloor' | 'production' }>();
    /** Drafts for an operation that is not reported: they are refused here when they are saved, and there when they are posted. */
    const notSaved = new Set<string>();
    const operation = async (order: string, number: number) => (await shop.operation(orders.get(order)!.id, number)).id;
    /** The second calculation numbers orders by itself, and a batch without a number of its own is called after its order. */
    const batchInApp = (name: string) => [...orders].find(([order]) => String(making.order(order).number).padStart(6, '0') === name)?.[1].number ?? name;

    const know = async (name: string) => {
      const id = orders.get(name)?.id ?? '';
      const [{ order_number }] = await shop.rows('erp_work_order', { id });
      orders.set(name, { id, number: order_number });
    };
    /** The material that an order is made for. */
    const madeFor = async (ref: ReturnType<typeof making.order>['for']) =>
      ref ? ((await shop.materials(orders.get(ref.order)!.id)).find(({ line_number }) => line_number === ref.line)!.id as string) : null;
    /** Writes into the app what the second calculation has of an order that was just saved there. */
    const enterOrder = async (name: string) => {
      const { product, bill, quantity, mayExceed, from, to, start, due, reserve, for: ref, materials, operations } = making.order(name);
      const values = {
        // A draft of less than nothing is refused here when it is saved, and there when it is released, as one of nothing is.
        product: shop.idOf(product), quantity: Math.max(0, Number(quantity)), may_exceed_percent: Number(mayExceed),
        material_warehouse: from && shop.idOf(from), product_warehouse: shop.idOf(to), start_on: start, due_on: due,
        reserve_stock: reserve!.replace(' ', '_'), work_order_material: await madeFor(ref),
      };
      const ok = async (answer: Promise<Answer>) => expect(await answer).toMatchObject({ ok: true });
      const isNew = !orders.has(name);
      if (isNew) {
        const { id } = await shop.create('production', 'erp_work_order', { ...values, ...(bill ? {} : { bill: null }) });
        orders.set(name, { id, number: '' });
        await know(name);
      }
      const { id } = orders.get(name)!;
      if (!isNew) await ok(shop.edit('erp_work_order', id, values));
      const there = [await shop.operations(id), await shop.materials(id)];
      const steps = new Map(there[0].map((step) => [Number(step.operation_number), step]));
      for (const { number, name: title, setup, minutes, reported, workCenter } of operations) {
        const step = { name: title || `Step ${number}`, setup_minutes: Number(setup), minutes: Number(minutes), reported, work_center: workCenter ? shop.idOf(workCenter) : null };
        if (steps.has(number)) await ok(shop.edit('erp_work_order_operation', steps.get(number)!.id, step));
        else steps.set(number, await shop.create('production', 'erp_work_order_operation', { work_order: id, operation_number: number, ...step }));
      }
      const lines = new Map(there[1].map((line) => [Number(line.line_number), line]));
      for (const { line, item, quantity: each, waste, how, operation: at, warehouse } of materials) {
        const material = {
          item: shop.idOf(item), base_quantity: Number(each), waste_percent: Number(waste), how_taken: how.replaceAll(' ', '_'), operation: at === null ? null : steps.get(at)!.id, warehouse: warehouse && shop.idOf(warehouse),
        };
        if (lines.has(line)) await ok(shop.edit('erp_work_order_material', lines.get(line)!.id, material));
        else expect((await shop.create('production', 'erp_work_order_material', { work_order: id, ...material })).line_number).toBe(line);
      }
      for (const [number, line] of lines) if (!materials.some((one) => one.line === number)) await ok(shop.remove('erp_work_order_material', line.id));
      for (const [number, step] of steps) if (!operations.some((one) => one.number === number)) await ok(shop.remove('erp_work_order_operation', step.id));
    };

    const fields = ({ date, good, scrapped, reason, minutes, batch, anyway }: Partial<Report>) => ({
      ...(date ? { report_date: date } : {}), good_quantity: Number(good ?? 0), scrapped_quantity: Number(scrapped ?? 0), scrap_reason: reason ?? null, minutes: minutes ?? null,
      batch_number: batch === undefined ? null : batchInApp(batch), report_anyway: anyway ?? false,
    });
    /** The one who entered it, or Production: the second calculation does not know whose draft it is. */
    const mayTouch = (report: string, by: keyof typeof ROLES) => (by === 'shop floor' ? reports.get(report)!.by : ROLES[by]);
    /** People have the set that the step names. */
    const as = async (person: string, by: keyof typeof HOLDS) => {
      const engine = shop.stack.kernel.getService<any>('objectql');
      await engine.delete('sys_user_permission_set', { where: { user_id: people[person] }, multi: true, context: { isSystem: true } });
      await shop.seed('sys_user_permission_set', { user_id: people[person], permission_set: HOLDS[by] });
      return person as never;
    };
    const orderButton = async (step: { order: string; by: keyof typeof ROLES }, action: string, params = {}) => {
      const { ok } = await shop.press('erp_work_order', action, orders.get(step.order)!.id, ROLES[step.by], params);
      return { ok };
    };

    const ACTS: { [Does in Told['do']]?: (step: any) => Promise<{ ok: boolean; again?: string }> } = {
      async save({ movement, by }: Extract<Step, { do: 'save' }>) {
        const { id, type, reason, date, from, to, note, lines } = movement;
        const old = documents.get(id);
        if (old) return shop.call(by, 'PATCH', `/data/erp_stock_movement/${old.id}`, { movement_date: date });
        const draft = await shop.create(by, 'erp_stock_movement', {
          movement_type: type, ...(type === 'transfer' ? {} : { reason: reason!.replaceAll(' ', '_') }), movement_date: date, note,
          ...(from ? { from_warehouse: shop.idOf(from) } : {}), ...(to ? { to_warehouse: shop.idOf(to) } : {}),
        });
        let whole = true;
        for (const { unit, quantity, ...line } of lines) {
          const saved = await shop.addLine(draft.id, { ...line, quantity: Number(quantity), ...(unit ? { unit: unitOf(unit) } : {}) }, by);
          if (!saved.ok) expect(quantity, saved.message).toMatch(/\.\d{6,}$/);
          whole &&= saved.ok;
        }
        documents.set(id, { id: draft.id, whole });
        return { ok: true };
      },
      async post({ movement, by }) {
        const { id, whole } = documents.get(movement)!;
        return whole ? refusedWith(await shop.post(id, by), Object.keys(PostMovement.refusals!)) : { ok: false };
      },
      reverse: (step) => (reverse as NonNullable<Acts['reverse']>)(step, { room, documents, moments, unitOf }),
      close: ({ through, by }) => shop.call(by, 'POST', '/data/erp_stock_closing', { closed_through: through }),
      async 'change unit'({ item, unit, holds }) {
        await shop.unitHolds(item, unitOf(unit), Number(holds));
        return { ok: true };
      },
      'switch item': ({ item, active }) => shop.call('masterData', 'PATCH', `/data/erp_item/${shop.idOf(item)}`, { active }),

      'release work order': (step) => orderButton(step, 'erp_release_work_order'),
      'cancel work order': (step) => orderButton(step, 'erp_cancel_work_order'),
      async 'load bill'(step) {
        const answer = await orderButton(step, 'erp_load_bill');
        if (answer.ok) loaded = step.order;
        return answer;
      },
      'reserve for work order': (step) => orderButton(step, 'erp_reserve_materials'),
      async 'free materials'(step: Extract<MakingStep, { do: 'free materials' }>) {
        if (!step.lines) return orderButton(step, 'erp_free_materials');
        const ids = (await shop.materials(orders.get(step.order)!.id)).filter(({ line_number }) => step.lines!.includes(line_number)).map(({ id }) => id);
        return shop.call(ROLES[step.by], 'POST', '/actions/erp_work_order_material/erp_free_material_lines', { params: { _selectedIds: ids } });
      },
      async 'share out'() {
        await shareOut(shop.stack.kernel);
        return { ok: true };
      },
      finish: (step) => orderButton(step, 'erp_finish_work_order', { finish_anyway: step.anyway }),
      'delete work order': ({ order, by }) => shop.call(ROLES[by as keyof typeof ROLES], 'DELETE', `/data/erp_work_order/${orders.get(order)!.id}`),
      async 'copy work order'({ order, as: name, by }) {
        const answer = await shop.press('erp_work_order', 'erp_copy_work_order', orders.get(order)!.id, ROLES[by as keyof typeof ROLES]);
        if (!answer.ok) return { ok: false };
        orders.set(name, { id: answer.data.id, number: '' });
        await know(name);
        return { ok: true };
      },
      'change work dates': (step) => orderButton(step, 'erp_change_work_order_dates', { start_on: step.start, due_on: step.due }),

      async 'save report'({ report, by }: Extract<MakingStep, { do: 'save report' }>) {
        const role = ROLES[by];
        const values = fields(report);
        if (notSaved.has(report.id)) return { ok: true };
        if (reports.has(report.id)) return shop.call(mayTouch(report.id, by), 'PATCH', `/data/erp_production_report/${reports.get(report.id)!.id}`, values);
        const answer = await shop.call(role, 'POST', '/data/erp_production_report', { work_order: orders.get(report.order)!.id, operation: await operation(report.order, report.operation), ...values });
        if (answer.ok) {
          reports.set(report.id, { id: (answer.data.record ?? answer.data).id, by: role as 'shopFloor' });
          documents.set(report.id, { id: reports.get(report.id)!.id, whole: true });
        } else if (/is not one that is reported/.test(answer.message ?? '')) {
          notSaved.add(report.id);
          return { ok: true };
        }
        return { ok: answer.ok };
      },
      'post report': async ({ report, by }) =>
        notSaved.has(report) ? { ok: false } : answers(await shop.postReport(reports.get(report)!.id, mayTouch(report, by)), PostProductionReport),
      'delete report': async ({ report, by }) => notSaved.has(report) ? { ok: true } : shop.call(mayTouch(report, by), 'DELETE', `/data/erp_production_report/${reports.get(report)!.id}`),
      async 'start work'({ order, operation: number, person, as: name, by }) {
        const answer = await shop.start(orders.get(order)!.id, number, await as(person, by));
        if (answer.ok && !answer.data.outcome) documents.set(name, { id: answer.data.id, whole: true });
        return answers(answer, StartOperation);
      },
      async 'report work'({ work, person, as: name, by }: Extract<MakingStep, { do: 'report work' }>) {
        const answer = await shop.press('erp_work_order_operation', 'erp_report_operation', await operation(work.order, work.operation), await as(person, by), fields(work));
        // Known already when Start made it.
        if (answer.ok && ![...documents.values()].some(({ id }) => id === answer.data.id)) documents.set(name, { id: answer.data.id, whole: true });
        return answers(answer, ReportOperation);
      },
      async 'stop work'({ order, operation: number, person, by }) {
        const [draft] = await shop.rows('erp_production_report', { operation: await operation(order, number), person: people[person], status: 'draft', started_key: `${await operation(order, number)}|${people[person]}` });
        return answers(await shop.stop(draft.id, await as(person, by)), StopWork);
      },
      async 'reverse made'({ document, as: name, date, by }) {
        if (notSaved.has(document)) return { ok: false };
        const answer = await shop.reverse(documents.get(document)!.id, date, ROLES[by as keyof typeof ROLES]);
        if (answer.ok) documents.set(name, { id: answer.data.id, whole: true });
        return answers(answer, ReverseProductionReport);
      },
    };

    /** The second calculation goes on counting lines when a bill is loaded again, and the app begins anew: here they get the same numbers. */
    let loaded: string | undefined;
    const numberLines = async (name: string) => {
      const lines = making.order(name).materials.map(({ line }) => line);
      for (const [i, { id }] of (await shop.materials(orders.get(name)!.id)).entries()) await shop.write('erp_work_order_material', { id, line_number: lines[i] });
      await shop.write('erp_work_order', { id: orders.get(name)!.id, last_line_number: Math.max(0, ...lines) });
    };

    /** Everything about one order that reports change, here and there. */
    const compareOrder = async (name: string) => {
      const { id } = orders.get(name)!;
      const [order, is] = [await shop.order(id), making.order(name)];
      const inApp = {
        status: order.status, reserve: order.reserve_stock.replace('_', ' '), for: order.work_order_material ?? null, made: Number(order.made_quantity), open: Number(order.open_quantity),
        materials: (await shop.materials(id)).map((line) => ['required', 'taken', 'used', 'owed', 'still_needed', 'reserved'].map((what) => Number(line[`${what}_quantity`]))),
        operations: (await shop.operations(id)).map((step) => ['good_quantity', 'scrapped_quantity', 'ready_quantity', 'left_to_do_quantity', 'minutes_reported'].map((field) => Number(step[field]))),
      };
      expect(inApp).toEqual({
        status: is.status, reserve: is.reserve, for: await madeFor(is.for), made: Number(is.made), open: Number(is.open),
        materials: is.materials.map(({ required, taken, used, owed, stillNeeded, reserved }) => [required, taken, used, owed, stillNeeded, reserved].map(Number)),
        operations: is.operations.map(({ good, scrapped, ready, leftToDo, minutesReported }) => [good, scrapped, ready, leftToDo, minutesReported].map(Number)),
      });
    };
    /** *Check Materials* on every live order, and *Short Materials*. */
    const compareMaterials = async () => {
      const inWords = (rows: { item: string; warehouse: string | null; needed: string; there: string; short: string }[]) =>
        rows.map(({ item, warehouse, needed, there, short }) => [item, warehouse, ...[needed, there, short].map(Number)].join(' '));
      const all = new Map<string, { item: string; warehouse: string; needed: number; reserved: number }>();
      for (const [name, { id }] of orders) {
        const { status, revision, materials } = making.order(name);
        if (!revision || !['draft', 'released'].includes(status)) continue;
        const { ok, data } = await shop.press('erp_work_order', 'erp_check_materials', id, 'shopFloor');
        expect(ok).toBe(true);
        expect(inWords(data.materials), name).toEqual(inWords(making.checkMaterials(name).map(({ stillNeeded, ...line }) => ({ ...line, needed: stillNeeded }))));
        if (status !== 'released') continue;
        for (const { item, warehouse, stillNeeded, reserved } of materials) {
          const place = all.get(`${item} ${warehouse}`) ?? { item, warehouse: warehouse!, needed: 0, reserved: 0 };
          all.set(`${item} ${warehouse}`, { ...place, needed: Math.round((place.needed + Number(stillNeeded)) * 1e5) / 1e5, reserved: Math.round((place.reserved + Number(reserved)) * 1e5) / 1e5 });
        }
      }
      const short = [...all.values()].flatMap((place) => {
        const there = Math.min(place.needed, Math.round((place.reserved + Math.max(0, Number(model.available(place.item, place.warehouse).free))) * 1e5) / 1e5);
        return place.needed > there ? [{ ...place, needed: String(place.needed), there: String(there), short: String(Math.round((place.needed - there) * 1e5) / 1e5) }] : [];
      });
      const { ok, data } = await shop.call('clerk', 'POST', '/actions/erp_work_order/erp_short_materials', { params: {} });
      expect(ok).toBe(true);
      expect(inWords(data.materials)).toEqual(inWords(short.sort((a, b) => (`${a.item} ${a.warehouse}` < `${b.item} ${b.warehouse}` ? -1 : 1))));
      return data.materials.length;
    };
    const compareBatches = async () => {
      for (const item of ['TABL', 'VARN']) {
        const inModel = new Set([...places.batches.map(({ number }) => number), ...making.reports().map((name) => making.reportOf(name)).map((report) => 'into' in report && report.into)]);
        for (const { batch_number, made_on, expires_on, id } of await shop.rows('erp_batch', { item: shop.idOf(item) })) {
          const order = [...orders].find(([, { number }]) => number === batch_number)?.[0];
          const name = order ? String(making.order(order).number).padStart(6, '0') : batch_number;
          shop.know(name, id);
          // A report that was refused for its materials may leave an empty batch (EX-04-81).
          if (!inModel.has(name)) {
            expect(await shop.rows('erp_stock_ledger', { batch: id }), batch_number).toEqual([]);
            continue;
          }
          const { made, expires } = making.batch(item, name) as { made?: string | null; expires?: string | null };
          expect([batch_number, made_on, expires_on].map((value) => value && String(value).slice(0, 10))).toEqual([batch_number.slice(0, 10), made ?? null, expires ?? null]);
        }
      }
    };

    const told = story({
      seed, today, length: LENGTH, workOrderReservations: true, kinds: { count: false, 'fill batches': false },
      making: { bills: false, 'changed orders': false, issues: false, 'material returns': false },
    }) as Told[];
    let [posted, minutes, shortages] = [0, 0, 0];
    for (const [i, step] of told.entries()) {
      const what = `step ${i}, ${JSON.stringify(step)}`;
      if (step.do === 'next day') vi.setSystemTime(Date.parse(step.day));
      moments.push(Date.now());
      // See the storyteller of the movements: a refusal that changes nothing and has no rule here.
      const skipped = step.do === 'close warehouse' || step.do === 'next day';
      const before = step.do === 'delete work order' ? orders.get(step.order) : undefined;
      const act = ACTS[step.do];
      if (!act && !skipped && step.do !== 'save work order') throw new Error(`No such step here: ${step.do}`);
      const inApp = act && (await act(step).catch((error) => { throw new Error(`${what}: ${error.message}`); }));
      if (step.do !== 'close warehouse') {
        const expected = play(model, step, moments, places);
        if (step.do === 'save work order' && expected.ok) await enterOrder(step.order.id).catch((error) => { throw new Error(`${what}: ${error.message}`); });
        if (inApp) {
          expect(inApp.ok, `${what}: the second calculation says ${JSON.stringify(expected)}`).toBe(expected.ok);
          const again = expected.ok ? (expected.again ?? []).map(({ item, batch, warehouse }) => item + (batch === null ? '' : ` (${batchInApp(batch)})`) + (warehouse ? ` in ${warehouse}` : '')).sort() : [];
          expect(inApp.again?.split(', ').map((goods) => goods.replace(/ \(SC-\d+\)$/, '')).sort() ?? [], what).toEqual(again);
        }
        if (loaded) await numberLines(loaded);
        loaded = undefined;
        if (before && expected.ok) orders.delete((step as { order: string }).order);
        const isReport = ['post report', 'report work', 'reverse made'].includes(step.do);
        if (isReport && expected.ok) posted++;
        if (step.do === 'report work' && expected.ok && step.work.minutes === undefined) minutes++;
        const of = 'order' in step && typeof step.order === 'string' ? step.order : 'work' in step ? step.work.order : 'report' in step && typeof step.report === 'string' && making.reports().includes(step.report) ? making.reportOf(step.report).order : 'document' in step ? making.reportOf(step.document).order : undefined;
        // What is made for a material changes another order too, the job changes any, and what names a deleted material loses the link.
        const others = isReport || ['share out', 'delete work order', 'load bill'].includes(step.do);
        for (const name of others ? orders.keys() : of && orders.has(of) ? [of] : [])
          await compareOrder(name).catch((error) => { error.message = `${what}: ${name}: ${error.message}`; throw error; });
        if (isReport) await compareBatches();
      }
      if (i % 15 === 14) shortages += await compareMaterials().catch((error) => { error.message = `${what}: ${error.message}`; throw error; });
      vi.setSystemTime(Date.now() + 1000);
    }
    expect(posted, 'reports and reversals').toBeGreaterThan(5);
    expect(shortages, 'materials that were short').toBeGreaterThan(0);
    for (const name of orders.keys()) await compareOrder(name);
    await compareBatches();
    await expectSameStock(room, model, documents);
    await shop.workAddsUp();
    // Every report is in the state that it is in there.
    for (const name of making.reports().filter((report) => !notSaved.has(report))) {
      const { status, minutes: spent, good, scrapped } = making.reportOf(name);
      expect([name, ...(await shop.rows('erp_production_report', { id: documents.get(name)!.id })).flatMap((row) => [row.status, Number(row.good_quantity), Number(row.scrapped_quantity), row.status === 'draft' ? spent : row.minutes])])
        .toEqual([name, status, Number(good), Number(scrapped), spent]);
    }
  }, 300_000);
});
