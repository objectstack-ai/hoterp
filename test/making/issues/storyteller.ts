import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FillInIssueBatches, IssueMaterials, PostMaterialIssue, ReturnMaterials, ReverseMaterialIssue } from '../../../src/actions/material-issues.action';
import { fillBatches } from '../../batches/acts';
import { countingActs } from '../../counts/acts';
import { day, type Role } from '../../fixtures/stock-company';
import type { Answer } from '../../kit/app';
import { stockroom, type Stockroom } from '../../movements/stockroom';
import { ACTS, expectSameStock, refusedWith, type Acts, type Stage } from '../../movements/storyteller';
import { MAKING_KINDS, type MakingKind, type MakingStep } from '../../oracle/making-story';
import { createModel, type Model } from '../../oracle/model';
import { play, settle, story, world, type Kind, type Step } from '../../oracle/story';
import { reverse } from '../../reverse/reversing';
import { shareOut } from '../../orders/reserving/share-out';
import { openIssues, type Issues } from './issues';

type Row = Record<string, any>;
type AnyStep = Step | MakingStep;
/** Where a story with work orders is told. Orders and issues by the names that the story gives them. */
interface Shop extends Omit<Stage, 'room'> {
  room: Issues;
  orders: Map<string, string>;
}
interface Did { ok: boolean; again?: string; answer?: Answer }
type MakingAct<Does extends MakingStep['do']> = (step: Extract<MakingStep, { do: Does }>, shop: Shop) => Promise<Did>;

const BY: Record<MakingStep['by'], Role> = { production: 'production', 'shop floor': 'shopFloor', 'fetches materials': 'fetchesMaterials', clerk: 'clerk', manager: 'manager' };
const dateOf = (value: unknown) => (value == null ? null : String(value).slice(0, 10));
const number = (value: unknown) => (value == null ? null : Number(value));
const said = (answer: Answer): Did => ({ ok: answer.ok, again: answer.data?.count_again, answer });
const press = async ({ room }: Shop, object: string, action: string, id: string, by: MakingStep['by'], refusals: string[], params: Row = {}) => {
  const answer = await room.press(object, action, id, BY[by], params);
  return { ...refusedWith(answer, [...refusals, 'PERMISSION_DENIED', 'NOT_ALLOWED']), answer };
};
/** Where a button finds nothing left, the app refuses and the second calculation makes no draft. */
const found = (did: Did): Did => (did.answer!.code?.startsWith('NOTHING_TO_') ? { ...did, ok: true } : did);
const order = (action: string, codes?: string[]) => async (step: { order: string; by: MakingStep['by'] }, shop: Shop, params: Row = {}): Promise<Did> => {
  const answer = await shop.room.press('erp_work_order', action, shop.orders.get(step.order)!, BY[step.by], params);
  return codes ? { ...refusedWith(answer, [...codes, 'PERMISSION_DENIED', 'NOT_ALLOWED']), answer } : said(answer);
};

/** What the grid of a form sends: rows that are gone, those that differ and those that are new, all of them or none. */
const saveRows = async ({ room }: Shop, by: MakingStep['by'], object: string, parent: Row, rows: { line?: number; values: Row }[]): Promise<Answer> => {
  const there = await room.rows(object, parent);
  const kept = new Set(rows.map(({ line }) => line));
  const operations = [
    ...there.filter(({ line_number }) => !kept.has(line_number)).map(({ id }) => ({ object, action: 'delete', id })),
    ...rows.flatMap(({ line, values }) => {
      const row = there.find(({ line_number }) => line_number === line);
      if (!row) return [{ object, action: 'create', data: { ...parent, ...values } }];
      const changed = Object.entries(values).filter(([field, value]) => (typeof value === 'number' ? Number(row[field] ?? 0) : typeof value === 'boolean' ? Boolean(row[field]) : (row[field] ?? null)) !== value);
      return changed.length ? [{ object, action: 'update', id: row.id, data: Object.fromEntries(changed) }] : [];
    }),
  ];
  return operations.length ? room.call(BY[by], 'POST', '/batch', { operations, atomic: true }) : { ok: true, status: 200, data: {} } as Answer;
};

/**
 * How an order is entered and edited is another card. The second calculation has done the step, and the app is brought to where that is: the order itself as a
 * person saves it, its materials and operations beneath the app. These are drafts that were never released, so nothing names a line yet.
 */
const followOrder = async (name: string, by: MakingStep['by'], { room, orders }: Shop, { making }: Model) => {
  const { product, bill, quantity, mayExceed, from, to, start, due, reserve, materials, operations } = making.order(name);
  const head = {
    // The app's form takes no quantity below zero. Zero is as good: neither is released.
    product: room.idOf(product), quantity: Math.max(0, Number(quantity)), bill: bill && room.idOf(bill), material_warehouse: from && room.idOf(from), product_warehouse: room.idOf(to), start_on: start, due_on: due,
    may_exceed_percent: Number(mayExceed),
  };
  const old = orders.get(name);
  const { ok, message, data } = await room.call(BY[by], old ? 'PATCH' : 'POST', `/data/erp_work_order${old ? `/${old}` : ''}`, head);
  expect(ok, message).toBe(true);
  const work_order: string = old ?? (data.record ?? data).id;
  orders.set(name, work_order);
  const engine = room.stack.kernel.getService<any>('objectql');
  for (const object of ['erp_work_order_material', 'erp_work_order_operation']) await engine.delete(object, { where: { work_order }, multi: true, context: { isSystem: true } });
  // A story numbers operations below zero too, which the app has no field for.
  const numbered = new Map<number, string>();
  for (const { number, name, reported, setup, minutes, workCenter } of operations)
    numbered.set(number, (await room.seed('erp_work_order_operation', { work_order, operation_number: 100 + number, name: name || `Operation ${number}`, reported, setup_minutes: Number(setup), minutes: Number(minutes), work_center: workCenter ? room.idOf(workCenter) : null })).id);
  for (const { line, item, quantity: base_quantity, waste, how, operation, warehouse, planned } of materials)
    await room.seed('erp_work_order_material', {
      work_order, line_number: line, item: room.idOf(item), base_unit: (await room.row('erp_item', room.idOf(item))).base_unit, base_quantity: Number(base_quantity), waste_percent: Number(waste),
      how_taken: how.replace(' ', '_'), operation: operation === null ? null : numbered.get(operation), warehouse: warehouse && room.idOf(warehouse), planned_quantity: Number(planned),
    });
  await room.write('erp_work_order', { id: work_order, last_line_number: Math.max(0, ...materials.map(({ line }) => line)), reserve_stock: reserve!.replace(' ', '_') });
};

const MAKING_ACTS: { [Does in MakingStep['do']]?: MakingAct<Does> } = {
  'release work order': order('erp_release_work_order'),
  'cancel work order': order('erp_cancel_work_order'),
  'reopen work order': order('erp_reopen_work_order'),
  finish: (step, shop) => order('erp_finish_work_order')(step, shop, { finish_anyway: step.anyway }),
  async 'copy work order'(step, shop) {
    const did = await order('erp_copy_work_order')(step, shop);
    if (did.ok) shop.orders.set(step.as, did.answer!.data.id);
    return did;
  },
  async 'change work dates'(step, shop) {
    const { start_on, due_on } = await shop.room.order(shop.orders.get(step.order)!);
    const [start, due] = [step.start === undefined ? dateOf(start_on) : step.start, step.due === undefined ? dateOf(due_on) : step.due];
    return order('erp_change_work_order_dates')(step, shop, { start_on: start, due_on: due });
  },
  async 'delete work order'({ order: name, by }, { room, orders }) {
    const answer = await room.call(BY[by], 'DELETE', `/data/erp_work_order/${orders.get(name)}`);
    if (answer.ok) orders.delete(name);
    return said(answer);
  },

  'reserve for work order': order('erp_reserve_materials'),
  async 'free materials'(step, shop) {
    if (!step.lines) return order('erp_free_materials')(step, shop);
    const ids = (await shop.room.materials(shop.orders.get(step.order)!)).filter(({ line_number }) => step.lines!.includes(line_number)).map(({ id }) => id);
    return said(await shop.room.call(BY[step.by], 'POST', '/actions/erp_work_order_material/erp_free_material_lines', { params: { _selectedIds: ids } }));
  },

  'issue materials': async (step, shop) => found(await order('erp_issue_materials', Object.keys(IssueMaterials.refusals!))(step, shop)),
  'return materials': async (step, shop) => found(await order('erp_return_materials', Object.keys(ReturnMaterials.refusals!))(step, shop)),
  async 'save material issue'({ issue: { id: name, kind, order: of, warehouse, date, lines }, by }, shop) {
    const { room, orders, documents, unitOf } = shop;
    const work_order = orders.get(of)!;
    const old = documents.get(name)?.id;
    const saved = await room.call(BY[by], old ? 'PATCH' : 'POST', `/data/erp_material_issue${old ? `/${old}` : ''}`, {
      ...(old ? {} : { work_order, kind }), warehouse: room.idOf(warehouse), issue_date: date,
    });
    if (!saved.ok) return said(saved);
    const id = old ?? ((saved.data.record ?? saved.data).id as string);
    const materials = new Map((await room.materials(work_order)).map((line) => [line.line_number, line.id]));
    const answer = await saveRows(shop, by, 'erp_material_issue_line', { material_issue: id }, lines.map(({ line, material, item, batch, quantity, unit }) => ({
      line, values: {
        ...(material === undefined ? {} : { material: materials.get(material) }), ...(item === undefined ? {} : { item: room.idOf(item) }), batch: batch === undefined ? null : room.idOf(batch),
        quantity: Number(quantity), ...(unit === undefined ? {} : { unit: unitOf(unit) }),
      },
    })));
    if (answer.ok) documents.set(name, { id, whole: true });
    else if (!old) expect(await room.call('manager', 'DELETE', `/data/erp_material_issue/${id}`)).toMatchObject({ ok: true });
    return said(answer);
  },
  'fill material issue': ({ issue, by }, shop) => press(shop, 'erp_material_issue', 'erp_fill_in_issue_batches', shop.documents.get(issue)!.id, by, Object.keys(FillInIssueBatches.refusals!)),
  'post material issue': ({ issue, by }, shop) => press(shop, 'erp_material_issue', 'erp_post_material_issue', shop.documents.get(issue)!.id, by, Object.keys(PostMaterialIssue.refusals!)),
  async 'delete material issue'({ issue, by }, { room, documents }) {
    const answer = await room.call(BY[by], 'DELETE', `/data/erp_material_issue/${documents.get(issue)!.id}`);
    if (answer.ok) documents.delete(issue);
    return said(answer);
  },
  async 'reverse made'({ document, as, date, by }, shop) {
    const did = await press(shop, 'erp_material_issue', 'erp_reverse_material_issue', shop.documents.get(document)!.id, by, Object.keys(ReverseMaterialIssue.refusals!), { issue_date: date });
    if (did.ok) shop.documents.set(as, { id: did.answer.data.id, whole: true });
    return did;
  },
};

/** The drafts that Issue and Return have just made get their names, and what the buttons said about the rest is compared. */
const nameDrafts = async (step: AnyStep, { room, documents }: Shop, { answer }: Did, expected: ReturnType<typeof play>, model: Model) => {
  if ((step.do !== 'issue materials' && step.do !== 'return materials') || !expected.ok) return;
  const { made = [], missing = [], drafts = [] } = expected;
  const inApp = await room.rows('erp_material_issue');
  if (made.length) {
    const numbers: string[] = answer!.data.issues.split(', ');
    expect(numbers).toHaveLength(made.length);
    numbers.forEach((issue_number, i) => documents.set(made[i], { id: inApp.find((draft) => draft.issue_number === issue_number)!.id, whole: true }));
    if (step.do === 'issue materials') expect(answer!.data.missing?.split(', ') ?? []).toEqual(missing.map(({ item, warehouse, quantity }) => `${item} ${Number(quantity)} (${warehouse})`));
    return;
  }
  // Nothing was left to hand out: the second calculation says so with no draft, and the app refuses. It names the drafts that hold the goods.
  const said = answer!.message!;
  // The second calculation also names a draft of another order that asks for goods of which none are there. It holds nothing, so the app does not.
  const holds = (name: string) => {
    const { order, warehouse, lines } = model.making.issue(name);
    return order === step.order || lines.some(({ item }) => missing.some((one) => one.item === item && one.warehouse === warehouse) && Number(model.available(item, warehouse).free) > 0);
  };
  expect(inApp.map(({ issue_number }) => issue_number).filter((number) => said.includes(number)).sort(), said)
    .toEqual(drafts.filter(holds).map((name) => inApp.find(({ id }) => id === documents.get(name)!.id)!.issue_number).sort());
  // Goods that are there and all on drafts are not called missing.
  if (!drafts.some(holds)) for (const { item } of missing) expect(said).toContain(item);
};

const QUANTITIES = {
  planned: 'planned_quantity', required: 'required_quantity', issued: 'issued_quantity', returned: 'returned_quantity', taken: 'taken_quantity', used: 'used_quantity', owed: 'owed_quantity',
  stillNeeded: 'still_needed_quantity', reserved: 'reserved_quantity', moreThanPlanned: 'more_than_planned_quantity',
} as const;
/** Every order with its materials, and every issue and return, is the same here and in the second calculation. */
const expectSameWork = async ({ room, orders, documents, unitOf }: Shop, { making }: Model) => {
  const [inApp, inModel]: [Row, Row] = [{}, {}];
  const byParent = async (object: string, field: string) => {
    const own = new Map<string, Row[]>();
    for (const row of (await room.rows(object)).sort((a, b) => a.line_number - b.line_number)) own.set(row[field], [...(own.get(row[field]) ?? []), row]);
    return (id: string) => own.get(id) ?? [];
  };
  const materials = await byParent('erp_work_order_material', 'work_order');
  const nameOf = (names: Iterable<[string, string]>) => new Map([...names].map(([name, id]) => [id, name]));
  const orderName = nameOf(orders);
  const issueName = nameOf([...documents].map(([name, { id }]) => [name, id]));
  for (const row of await room.rows('erp_work_order'))
    inApp[orderName.get(row.id) ?? row.id] = {
      status: row.status, reserve: row.reserve_stock.replace('_', ' '),
      materials: materials(row.id).map((line) => ({
        line: line.line_number, item: room.codeOf(line.item), warehouse: room.codeOf(line.warehouse), how: line.how_taken.replace('_', ' '), released: Boolean(line.released),
        ...Object.fromEntries(Object.entries(QUANTITIES).map(([name, field]) => [name, Number(line[field] ?? 0)])),
      })),
    };
  const lines = await byParent('erp_material_issue_line', 'material_issue');
  const lineNumber = new Map((await room.rows('erp_work_order_material')).map(({ id, line_number }) => [id, line_number]));
  for (const row of await room.rows('erp_material_issue'))
    inApp[issueName.get(row.id) ?? row.id] = {
      kind: row.kind, order: orderName.get(row.work_order), warehouse: room.codeOf(row.warehouse), date: dateOf(row.issue_date), status: row.status,
      lines: lines(row.id).map((line) => ({
        line: line.line_number, material: line.material ? lineNumber.get(line.material) : null, item: room.codeOf(line.item), batch: room.codeOf(line.batch), quantity: Number(line.quantity), unit: line.unit,
        base: row.status === 'draft' ? null : number(line.base_quantity),
      })),
    };
  for (const id of making.orders()) {
    const { status, reserve, materials } = making.order(id);
    inModel[id] = {
      status, reserve,
      materials: materials.map((line) => ({
        line: line.line, item: line.item, warehouse: line.warehouse, how: line.how, released: line.released,
        ...Object.fromEntries(Object.keys(QUANTITIES).map((name) => [name, Number(line[name as keyof typeof QUANTITIES])])),
      })),
    };
  }
  for (const id of making.issues()) {
    const { kind, order, warehouse, date, status, lines } = making.issue(id);
    inModel[id] = {
      kind, order, warehouse, date, status,
      lines: lines.map((line) => ({
        line: line.line, material: line.material ?? null, item: line.item, batch: line.batch ?? null, quantity: Number(line.quantity), unit: unitOf(line.unit!), base: number(line.baseQuantity),
      })),
    };
  }
  expect(inApp).toEqual(inModel);
};

/**
 * Random stories with work orders, issues and returns, told as `tellStories` of test/movements/storyteller.ts tells those of stage 1. Beyond that, after every
 * step that was accepted every order and every issue is compared too. Stories are told without reports and without new bills, which are other cards.
 */
export const tellMakingStories = (
  title: string, { seeds, length, kinds = {}, making }: { seeds: number[]; length: number; kinds?: Partial<Record<Kind, boolean>>; making: MakingKind[] },
) => describe(title, () => {
  const today = day();
  const places = world(today, false, true);
  const unitOf = (name: string) => `STORY_${name.toUpperCase()}`;
  const stock: Acts = {
    ...ACTS, ...countingActs, 'fill batches': fillBatches, reverse,
    'share out': async () => {
      await shareOut(room.stack.kernel);
      return { ok: true };
    },
  };
  let room: Issues;
  /** The same company, where `draft` and `post` are about stock movements. */
  let store: Stockroom;
  const know = (code: string, id: string) => [room, store].forEach((one) => one.know(code, id));

  beforeAll(async () => {
    room = await openIssues();
    store = stockroom(room.company, room.call, room.rows);
    const admin = await room.stack.signIn();
    const keeper = (await room.rows('sys_user', { email: 'manager@example.com' }))[0].id;
    for (const name of new Set(places.items.flatMap(({ unit, units = {} }) => [unit, ...Object.keys(units)])))
      expect((await room.stack.apiAs(admin, 'POST', '/data/sys_unit', { code: unitOf(name), label: name, dimension: 'package' })).status).toBe(201);
    for (const code of [...places.warehouses, places.inactiveWarehouse])
      know(code, (await room.create('masterData', 'erp_warehouse', { code, name: code, keeper, active: code !== places.inactiveWarehouse })).id);
    for (const { code, parent } of places.groups) know(code, (await room.create('masterData', 'erp_item_group', { name: code, parent_group: parent && room.idOf(parent) })).id);
    for (const { code, group, unit, decimals, batches = false, shelfLife, units = {} } of places.items) {
      const item = (await room.create('masterData', 'erp_item', {
        code, name: code, item_group: room.idOf(group), base_unit: unitOf(unit), decimals, batch_tracked: batches, ...(shelfLife ? { shelf_life_days: shelfLife } : {}),
      })).id;
      know(code, item);
      for (const [name, holds] of Object.entries(units)) await room.create('masterData', 'erp_item_unit', { item, unit: unitOf(name), base_units_per_unit: Number(holds) });
    }
  });
  afterAll(() => room?.close());
  afterEach(() => vi.useRealTimers());

  beforeEach(async () => {
    await room.empty();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(today) + 12 * 3_600_000 });
    for (const code of ['LAMP', 'FRAM']) await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf(code)}`, { active: true });
    for (const { code, units = {} } of places.items) for (const [name, holds] of Object.entries(units)) await room.unitHolds(code, unitOf(name), Number(holds));
    for (const { item, number, expires } of places.batches) {
      await store.batch(item, number, expires);
      room.know(number, store.idOf(number));
    }
    const { centers, bills } = places.workshop!;
    for (const { code, active = true } of centers) know(code, (await room.create('production', 'erp_work_center', { code, name: code, active })).id);
    for (const { id, item, makes, mayExceed, lines, operations = [] } of bills)
      know(id, await room.activeBill({
        item, makes: Number(makes), ...(mayExceed ? { may_exceed_percent: Number(mayExceed) } : {}),
        lines: lines.map(({ item, quantity, unit, waste = 0, how, operation }) => ({
          item, quantity: Number(quantity), unit: unitOf(unit ?? places.items.find(({ code }) => code === item)!.unit), waste_percent: Number(waste), ...(how ? { how_taken: how.replace(' ', '_') as 'by_hand' } : {}), operation,
        })),
        // Where an operation is done changes nothing about the materials.
        operations: operations.map(({ number, name, setup = 0, minutes = 0, reported = false }) => (
          { operation_number: number, name: name!, setup_minutes: Number(setup), minutes: Number(minutes), reported }
        )),
      }));
  });

  const told = process.env.STORIES ? Array.from({ length: Number(process.env.STORIES) }, (_, i) => Number(process.env.FROM_SEED ?? 1) + i) : seeds;
  it.each(told)('seed %i', async (seed) => {
    const moments: number[] = [];
    const model = createModel({ now: () => moments.at(-1) ?? Date.now(), workOrderReservations: true });
    settle(model, places);
    const shop: Shop = { room, documents: new Map(), orders: new Map(), moments, unitOf };
    const switches = Object.fromEntries(MAKING_KINDS.map((kind) => [kind, making.includes(kind)]));
    const posted: Record<string, number> = {};
    for (const [i, step] of (story({ seed, today, length, kinds, making: switches, workOrderReservations: true }) as AnyStep[]).entries()) {
      const name = `step ${i}, ${JSON.stringify(step)}`;
      const act = (stock[step.do as Step['do']] ?? MAKING_ACTS[step.do as MakingStep['do']]) as ((step: AnyStep, shop: Shop | Stage) => Promise<Did>) | undefined;
      const follows = step.do === 'save work order' ? step.order.id : step.do === 'load bill' ? step.order : undefined;
      // As in the stories of stage 1: a warehouse is closed only while it holds stock, which is refused.
      if (!act && !follows && step.do !== 'close warehouse') throw new Error(`No such step here: ${step.do}`);
      const did = act ? await act(step, step.do in stock ? { ...shop, room: store as Stage['room'] } : shop) : undefined;
      moments.push(Date.now());
      if (follows && play(model, step, moments, places).ok) await followOrder(follows, (step as MakingStep).by, shop, model);
      if (did) {
        const expected = play(model, step, moments, places);
        expect(did.ok, `${name}: ${did.answer?.message ?? ''} The second calculation says ${JSON.stringify(expected)}`).toBe(expected.ok);
        const again = did.again?.split(', ').map((goods) => goods.replace(/ \(SC-\d+\)$/, '')).sort() ?? [];
        const named = expected.ok ? (expected.again ?? []).map(({ item, batch, warehouse }) => item + (batch === null ? '' : ` (${batch})`) + (warehouse ? ` @ ${warehouse}` : '')).sort() : [];
        expect(again, name).toEqual(named);
        try {
          await nameDrafts(step, shop, did, expected, model);
          if (did.ok && (step.do in MAKING_ACTS || (step.do as string) === 'share out')) await expectSameWork(shop, model);
        } catch (error) {
          throw new Error(`After ${name}: ${(error as Error).message}`, { cause: error });
        }
        if (did.ok) posted[step.do] = (posted[step.do] ?? 0) + 1;
      }
      vi.setSystemTime(Date.now() + 1000);
    }
    await expectSameStock(store as Stage['room'], model, shop.documents);
    await room.workAddsUp();
    // The seeds that always run were chosen for their many issues. Another one may tell mostly of other things.
    if (seeds.includes(seed)) expect(posted['post material issue'] ?? 0, JSON.stringify(posted)).toBeGreaterThan(5);
  }, 300_000);
});
