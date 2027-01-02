import { expect } from 'vitest';
import { ApproveCredit, TakeApprovalBack } from '../../src/actions/customer-credit.action';
import { fillBatches } from '../batches/acts';
import { expectSameProductCosts } from '../costs/product-cost-acts';
import { costActs, costs } from '../costs/story-acts';
import type { Role } from '../fixtures/stock-company';
import type { Answer } from '../kit/app';
import { BY, expectSameWork, MAKING_ACTS, nameDrafts, type Did, type Shop } from '../making/issues/storyteller';
import { makingMissing, sameLevels } from '../making/missing/story-acts';
import { compareWhoOwes } from '../money/credit/compare';
import { billActs, billsOfBothSides, documentsTold, paymentActs } from '../money/storyteller';
import { ACTS, expectSameStock, refusedWith, type Acts, type Stage } from '../movements/storyteller';
import { PLANNER, type MakingStep } from '../oracle/making-story';
import type { Model } from '../oracle/model';
import { play, settle, type AnyStep } from '../oracle/story';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { linksTo, NOT_THEIRS, orderActs, orderIdOf, workOrders, writers } from '../orders/storyteller';
import { heldQuality, holdActs } from '../quality/held-story-acts';
import { inspectionActs, planIdOf } from '../quality/story-acts';
import { requestActs, requesting } from '../requests/story-acts';
import { reverse } from '../reverse/reversing';
import { newMemory, whatDoesNotAddUp } from './reconciliation';
import { openStoryRoom, REPORTERS } from './story-room';
import { POSTS, secondCalculation, worldOf } from './story-steps';

type Row = Record<string, any>;
type Expected = ReturnType<typeof play>;

/** The story went apart at a step, or was seen to have at the look after it. */
export class WentApart extends Error {
  /** `since`: how many steps had been told when everything was last looked at and was the same. */
  constructor(readonly at: number, readonly since: number, readonly step: AnyStep, cause: unknown) {
    super(`step ${at}, ${JSON.stringify(step)}: ${(cause as Error).message}`, { cause });
  }
}

const dateOf = (value: unknown) => (value == null ? null : String(value).slice(0, 10));
const momentOf = (value: unknown) => (value == null ? 0 : Date.parse(String(value)));
const unitOf = (name: string) => `STORY_${name.toUpperCase()}`;

/** Steps after which somebody has drafts that the second calculation names. */
const MAKES_DRAFTS: ReadonlySet<string> = new Set([
  'deliver', 'receive', 'bill', 'credit', 'order requested', 'order low', 'match', 'write off', 'post payment', 'post money bill', 'reverse payment', 'reverse money bill',
] satisfies AnyStep['do'][]);
/** Steps of which the app writes down when they were done: the second calculation then takes the moment of the app. */
const HAS_MOMENT: ReadonlySet<string> = new Set([
  'start inspection', 'finish inspection', 'accept', 'start work', 'stop work', 'report work', 'post report',
] satisfies AnyStep['do'][]);

const ROLES: Record<string, Role> = { 'accounts manager': 'accountsManager' };
const creditActs: Acts = {
  'set credit': ({ customer, limit, onHold, by }, { room }) =>
    room.call(ROLES[by] ?? (by as Role), 'PATCH', `/data/erp_customer/${room.idOf(customer)}`, { credit_limit: limit === null ? null : Number(limit), on_hold: onHold }),
  'approve credit': async ({ order, by }, { room }) =>
    refusedWith(await room.call(ROLES[by] ?? (by as Role), 'POST', `/actions/erp_sales_order/erp_approve_credit/${orderIdOf(order)}`, { params: {} }), [...Object.keys(ApproveCredit.refusals!), ...NOT_THEIRS]),
  'take approval back': async ({ order, by }, { room }) =>
    refusedWith(await room.call(ROLES[by] ?? (by as Role), 'POST', `/actions/erp_sales_order/erp_take_approval_back/${orderIdOf(order)}`, { params: {} }), [...Object.keys(TakeApprovalBack.refusals!), ...NOT_THEIRS]),
};

const bills = billsOfBothSides({ credits: true, payments: true, matching: true, 'credit limits': true });
const valued = costs({ 'closed accounts': false }, true);
const held = heldQuality();
const { said } = requesting();

/** The company in which one story is told, with all that `worldOf` has, entered by whoever enters it. */
const openStory = async (artifact: string, today: string) => {
  const open = await openStoryRoom(artifact);
  const { room, store, rows } = open;
  try {
    const places = worldOf(today);
    const [{ id: keeper }] = await rows('sys_user', { email: 'manager@example.com' });
    for (const name of new Set(places.items.flatMap(({ unit, units = {} }) => [unit, ...Object.keys(units)])))
      expect(await open.owner.call('POST', '/data/sys_unit', { code: unitOf(name), label: name, dimension: 'package' })).toMatchObject({ ok: true });
    for (const code of [...places.warehouses, places.inactiveWarehouse])
      room.know(code, (await room.create('masterData', 'erp_warehouse', { code, name: code, keeper, active: code !== places.inactiveWarehouse })).id);
    for (const { code, parent } of places.groups) room.know(code, (await room.create('masterData', 'erp_item_group', { name: code, parent_group: parent && room.idOf(parent) })).id);
    for (const { code, group, unit, decimals, batches = false, shelfLife, kind = 'stock', units = {} } of places.items) {
      const { id: item } = await room.create('masterData', 'erp_item', {
        code, name: code, item_group: room.idOf(group), base_unit: unitOf(unit), decimals, batch_tracked: batches, kind, ...(shelfLife ? { shelf_life_days: shelfLife } : {}),
      });
      room.know(code, item);
      for (const [name, holds] of Object.entries(units)) await room.create('masterData', 'erp_item_unit', { item, unit: unitOf(name), base_units_per_unit: Number(holds) });
    }
    for (const { item, number, expires } of places.batches) await store.batch(item, number, expires);
    await bills.prepare(store, places, unitOf);
    await valued.prepare(store, places);
    await held.prepare(store, places, { room: store, documents: new Map(), moments: [], unitOf });
    writers.clear();
    for (const [email, name] of [['employee', 'employee 1'], ['employee2', 'employee 2'], ['sales', 'sales'], ['clerk', 'clerk'], ['purchasing', 'buyer'], ['production', PLANNER]])
      writers.set((await rows('sys_user', { email: `${email}@example.com` }))[0].id, name);
    const { centers, bills: lists } = places.workshop!;
    for (const { code, active = true, hourlyRate } of centers) {
      const { id } = await room.create('production', 'erp_work_center', { code, name: code, active });
      room.know(code, id);
      // Production does not see costs, so somebody else enters what an hour costs.
      if (hourlyRate) expect(await open.owner.call('PATCH', `/data/erp_work_center/${id}`, { hourly_rate: Number(hourlyRate) })).toMatchObject({ ok: true });
    }
    for (const { id, item, makes, mayExceed, lines, operations = [] } of lists) {
      const draft = await room.draftBill({
        item, makes: Number(makes), ...(mayExceed ? { may_exceed_percent: Number(mayExceed) } : {}),
        lines: lines.map(({ item, quantity, unit, waste = 0, how, operation }) => ({
          item, quantity: Number(quantity), unit: unitOf(unit ?? places.items.find(({ code }) => code === item)!.unit), waste_percent: Number(waste), ...(how ? { how_taken: how.replace(' ', '_') as 'by_hand' } : {}), operation,
        })),
        operations: operations.map(({ number, name, setup = 0, minutes = 0, reported = false, plan }) => ({
          operation_number: number, name: name || `Operation ${number}`, setup_minutes: Number(setup), minutes: Number(minutes), reported, ...(plan ? { plan: planIdOf(plan) } : {}),
        })),
      });
      for (const { number, workCenter } of operations)
        if (workCenter) expect(await room.call('production', 'PATCH', `/data/erp_bill_of_materials_operation/${draft.operations[number]}`, { work_center: room.idOf(workCenter) })).toMatchObject({ ok: true });
      expect(await room.press('erp_bill_of_materials', 'erp_activate_bill', draft.id, 'production')).toMatchObject({ ok: true });
      room.know(id, draft.id);
    }
    const people = Object.fromEntries(await Promise.all(REPORTERS.map(async (name) => [name, (await rows('sys_user', { email: `${name.toLowerCase()}@example.com` }))[0].id] as const)));
    return { ...open, places, people };
  } catch (error) {
    await open.close().catch(() => undefined);
    throw error;
  }
};

/** Enters a work order as the second calculation has it, as a person of Production does: the order, then what differs of its operations and materials. */
const enterOrder = async (name: string, step: MakingStep, { room, orders }: Shop, stage: Stage, { making }: Model) => {
  const { do: does, by } = step;
  // What the step does not give came from the bill, by a first save or by Load Bill. There the app has to be as the second calculation is, and nothing is put right: only the number of an operation is the story's own.
  const entered = step.do === 'save work order' ? { materials: step.order.materials !== undefined, operations: step.order.operations !== undefined } : { materials: false, operations: false };
  const { product, bill, quantity, mayExceed, from, to, start, due, reserve, for: link, materials, operations } = making.order(name);
  const ok = async (answer: Promise<Answer>) => {
    const { ok: done, message, data } = await answer;
    expect(done, message).toBe(true);
    return data?.record ?? data;
  };
  if (does === 'save work order') {
    const head = {
      // The app's form takes no quantity below zero. Zero is as good: neither is released.
      product: room.idOf(product), quantity: Math.max(0, Number(quantity)), bill: bill && room.idOf(bill), material_warehouse: from && room.idOf(from), product_warehouse: room.idOf(to), start_on: start, due_on: due,
      may_exceed_percent: Number(mayExceed), reserve_stock: reserve!.replace(' ', '_'), ...(await linksTo(stage, link)),
    };
    const old = orders.get(name);
    const saved = await ok(room.call(BY[by], old ? 'PATCH' : 'POST', `/data/erp_work_order${old ? `/${old}` : ''}`, head));
    if (!old) orders.set(name, saved.id);
  }
  const work_order = orders.get(name)!;
  const change = async (object: string, there: Row | undefined, values: Row, isEntered: boolean) => {
    if (!there) expect(isEntered, `${name} has of its bill no ${object} with ${JSON.stringify(values)}`).toBe(true);
    if (!there) return ok(room.call(BY[by], 'POST', `/data/${object}`, { work_order, ...values }));
    const differs = Object.entries(values).filter(([field, value]) => (typeof value === 'number' ? Number(there[field] ?? 0) : typeof value === 'boolean' ? Boolean(there[field]) : (there[field] ?? null)) !== value);
    if (!isEntered) expect(Object.fromEntries(differs.filter(([field]) => field !== 'operation_number').map(([field]) => [field, there[field]])), `what ${name} has of its bill in ${object}`).toEqual(Object.fromEntries(differs.filter(([field]) => field !== 'operation_number')));
    if (differs.length) await ok(room.call(BY[by], 'PATCH', `/data/${object}/${there.id}`, Object.fromEntries(differs)));
    return there;
  };
  // A story numbers operations below zero too, which the app has no field for: each gets 100 more. What a bill has just given the order still has the number of the bill.
  // Two operations of a draft can have one number, until it is released. So each is found by its number and its name, or else by its number alone, and none is taken twice.
  const left = (await room.operations(work_order)).map((step) => ({ step, number: step.operation_number >= 50 ? step.operation_number - 100 : step.operation_number }));
  const take = (number: number, called: string) => {
    const at = [left.findIndex((one) => one.number === number && one.step.name === called), left.findIndex((one) => one.number === number)].find((place) => place >= 0);
    return at === undefined ? undefined : left.splice(at, 1)[0].step;
  };
  const steps = new Map<number, Row>();
  for (const { number, name: title, reported, setup, minutes, workCenter, plan } of operations) {
    const called = title || `Operation ${number}`;
    const saved = await change('erp_work_order_operation', take(number, called), {
      operation_number: 100 + number, name: called, reported, plan: plan ? planIdOf(plan) : null, setup_minutes: Number(setup), minutes: Number(minutes), work_center: workCenter ? room.idOf(workCenter) : null,
    }, entered.operations);
    if (!steps.has(number)) steps.set(number, saved);
  }
  const there = await room.materials(work_order);
  if (!entered.materials) expect(there.map(({ line_number }) => line_number), `the materials that ${name} has of its bill`).toEqual(materials.map(({ line }) => line));
  if (does === 'load bill') expect((await room.order(work_order)).last_line_number, `the last number of a line of ${name}`).toBe(Math.max(0, ...materials.map(({ line }) => line)));
  for (const line of there) if (!materials.some((one) => one.line === line.line_number)) await ok(room.call(BY[by], 'DELETE', `/data/erp_work_order_material/${line.id}`));
  for (const { line, item, quantity: each, waste, how, operation, warehouse } of materials) {
    const saved = await change('erp_work_order_material', there.find(({ line_number }) => line_number === line), {
      item: room.idOf(item), base_quantity: Number(each), waste_percent: Number(waste), how_taken: how.replace(' ', '_'), operation: operation === null ? null : steps.get(operation)!.id, warehouse: warehouse && room.idOf(warehouse),
    }, entered.materials);
    expect(Number(saved.line_number), `the number of a line of ${name}`).toBe(line);
  }
  if (!entered.operations) expect(left.map(({ number }) => number), `operations that ${name} has beyond those of its bill`).toEqual([]);
  // After the materials, which name them.
  for (const { step: { id } } of left) await ok(room.call(BY[by], 'DELETE', `/data/erp_work_order_operation/${id}`));
};

/** Tries to save a work order that the second calculation refuses, for who does it, what it is for or its bill: all of these are on the order itself. Answers what the app says. */
const tryOrder = async ({ order, by }: Extract<MakingStep, { do: 'save work order' }>, { room, orders }: Shop, stage: Stage): Promise<Did> => {
  const old = orders.get(order.id);
  const answer = await room.call(BY[by], old ? 'PATCH' : 'POST', `/data/erp_work_order${old ? `/${old}` : ''}`, {
    product: room.idOf(order.product), quantity: Math.max(0, Number(order.quantity)), product_warehouse: room.idOf(order.to), ...(order.from ? { material_warehouse: room.idOf(order.from) } : {}),
    ...(order.bill ? { bill: room.idOf(order.bill) } : {}), ...(order.for === undefined ? {} : await linksTo(stage, order.for)),
  });
  return { ok: answer.ok, answer };
};

/** What a telling was about: how many steps of each kind both accepted, and how many both refused. */
export type Count = Record<string, { accepted: number; refused: number }>;

/**
 * Tells a story to the built app on a database of its own, and to the second calculation. Every answer is the same. Everything that both keep is compared after every tenth posting and at the end, and the
 * company adds up then. `lookFrom`: after every accepted step from this one on, to find where a story went apart.
 */
export const tell = async (artifact: string, today: string, steps: AnyStep[], { lookFrom = Infinity }: { lookFrom?: number } = {}): Promise<Count> => {
  const { room, store, rows, call, run, sql, places, people, database, close } = await openStory(artifact, today);
  const count: Count = {};
  try {
    const moments: number[] = [];
    let now = Date.now();
    const model = secondCalculation(() => now);
    settle(model, places);
    const memory = newMemory();
    const numbers = new Map<string, string>();
    /** The second calculation numbers orders by itself, and a batch without a number of its own is called after its order. */
    const modelNumber = (order: string) => String(model.making.order(order).number).padStart(6, '0');
    const shop: Shop = {
      room, documents: new Map(), orders: workOrders, reports: new Map(), notSaved: new Set(), moments, unitOf, people,
      batchInApp: (name) => numbers.get([...workOrders.keys()].find((order) => modelNumber(order) === name) ?? '') ?? name,
    };
    /** Moments that the app wrote down in one step, and the one moment that this step has in the second calculation. */
    const inOneStep = new Map<string, string>();
    const stage: Stage = {
      ...shop,
      room: {
        ...store,
        rows: async (object: string, where?: Record<string, unknown>) => {
          const found = await rows(object, where);
          if (object === 'erp_inspection')
            return found.map((row) => ({ ...row, ...Object.fromEntries((['started_at', 'finished_at'] as const).map((field) => [field, inOneStep.get(`${field} ${row.id} ${row[field]}`) ?? row[field]])) }));
          // What a report made can come into stock in parts, as it is inspected. Each part is on the list, and `valued` below takes a line of a document for one. `sameMissing` counts them.
          if (object === 'erp_goods_without_cost') return [...new Map(found.map((row) => [`${row.item} ${row.source_record} ${row.source_line_number}`, row])).values()];
          return found;
        },
      } as unknown as Stage['room'],
    };
    const missing = makingMissing();

    const acts = {
      ...ACTS, 'fill batches': fillBatches, reverse, ...orderActs, ...goodsActs, ...returnActs, ...requestActs, ...billActs, ...paymentActs, ...costActs, ...inspectionActs, ...holdActs, ...creditActs, ...missing.acts,
      'close warehouse': ({ warehouse }) => room.call('masterData', 'PATCH', `/data/erp_warehouse/${room.idOf(warehouse)}`, { active: false }),
      'share out': async () => {
        await run('erp_share_out_free_stock');
        return { ok: true };
      },
      value: async () => {
        await run('erp_work_out_costs');
        return { ok: true };
      },
      // The act gives the open items the names of the story for a while, because those of one day are matched in the order of their numbers. Whoever reads them afterwards finds the numbers of their documents.
      async match(step, at) {
        const lists = ['erp_receivable', 'erp_payable'];
        const before = await Promise.all(lists.map((items) => sql(`select id, source_document_number as number from ${items}`)));
        const did = await paymentActs.match!(step, at);
        for (const [i, items] of lists.entries()) for (const { id, number } of before[i]) await sql(`update ${items} set source_document_number = $1 where id = $2 and source_document_number <> $1`, [number, id]);
        return did;
      },
    } as Acts & Partial<Record<AnyStep['do'], unknown>>;

    /** What a batch that a report made is called in the second calculation. */
    const learnBatches = async () => {
      for (const [order, id] of workOrders) if (!numbers.has(order)) numbers.set(order, (await room.order(id)).order_number);
      const names = new Map([...numbers].filter(([order]) => workOrders.has(order)).map(([order, number]) => [number, modelNumber(order)]));
      for (const { id, batch_number } of await rows('erp_batch')) room.know(names.get(batch_number) ?? batch_number, id);
      return names;
    };
    /**
     * When the step that began at `from` was done. The minutes of a report go by the moments that the app wrote down for it. An inspection has one for its start and one for its end, and *Accept* has these for each of many,
     * where a step has one moment in the second calculation: they lie within the step, in this order.
     */
    const whenDone = async (step: AnyStep, from: number) => {
      const to = Date.now();
      if (/ inspection$|^accept$/.test(step.do)) {
        for (const { id, started_at, finished_at } of await rows('erp_inspection')) {
          const written = Object.entries({ started_at, finished_at }).filter(([field, at]) => at != null && !inOneStep.has(`${field} ${id} ${at}`));
          for (const [field, at] of written) {
            expect(momentOf(at), `${field} of an inspection`).toBeGreaterThanOrEqual(from);
            expect(momentOf(at), `${field} of an inspection`).toBeLessThanOrEqual(to);
            inOneStep.set(`${field} ${id} ${at}`, new Date(to).toISOString());
          }
          if (written.length === 2) expect(momentOf(finished_at)).toBeGreaterThanOrEqual(momentOf(started_at));
        }
        return to;
      }
      const written = (await rows('erp_production_report')).flatMap(({ started_at, posted_at }) => [started_at, posted_at]).map(momentOf);
      const last = Math.max(0, ...written);
      return last >= from ? last : to;
    };
    const seen = { holds: 0, inspections: 0 };
    const nameQuality = async () => {
      const there = { holds: model.quality.holds().length, inspections: model.quality.inspections().length };
      if (there.holds === seen.holds && there.inspections === seen.inspections) return;
      Object.assign(seen, there);
      await held.same(stage, model);
    };

    const sameBatches = async () => {
      const reported = model.making.reports().map((name) => model.making.reportOf(name))
        .flatMap((report) => ('into' in report && report.into ? [`${model.making.order(report.order).product} ${shop.batchInApp(report.into)}`] : []));
      const inModel = new Set([...places.batches.map(({ item, number }) => `${item} ${number}`), ...reported]);
      const moved = new Set((await rows('erp_stock_ledger')).map(({ batch }) => batch));
      const here = (await rows('erp_batch')).map(({ id, item, batch_number }) => ({ id, name: `${room.codeOf(item)} ${batch_number}` }));
      // A report that was refused for its materials or its day may leave an empty batch (docs/stages/04/design.md, EX-04-81).
      expect(here.filter(({ id, name }) => inModel.has(name) || moved.has(id)).map(({ name }) => name).sort()).toEqual([...inModel].sort());
    };
    const sameReports = async () => {
      const own = new Map((await rows('erp_production_report')).map((row) => [row.id, row]));
      const names = model.making.reports().filter((name) => !shop.notSaved.has(name));
      expect(names.map((name) => {
        const report = own.get(shop.documents.get(name)!.id)!;
        return [name, report.status, Number(report.good_quantity), Number(report.scrapped_quantity), dateOf(report.report_date), report.status === 'draft' ? null : report.minutes];
      })).toEqual(names.map((name) => {
        const { status, good, scrapped, date, minutes } = model.making.reportOf(name);
        return [name, status, Number(good), Number(scrapped), date, status === 'draft' ? null : minutes];
      }));
      expect(own.size, 'reports in the app').toBe(names.length);
    };
    const sameCredit = async () => {
      const { ok, data, message } = await call('accounts', 'POST', '/actions/erp_customer/erp_credit_limits', { params: {} });
      expect(ok, message).toBe(true);
      for (const { code, owed, missing: unknown } of data.customers) expect({ code, unknown, owed: Number(owed) }).toEqual({ code, unknown: null, owed: Number(model.money.exposure(code)) });
    };
    /** *Costs missing* has every row of the ledger that brought goods in without a cost, also when one report brought them in several. */
    const sameMissing = async () => {
      const names = new Map([...shop.documents].map(([name, { id }]) => [id, name]));
      const inApp = (await rows('erp_goods_without_cost')).map((row) => `${room.codeOf(row.item)} ${names.get(row.source_record)} ${row.source_line_number}`);
      expect(inApp.sort()).toEqual(model.costs.missing().map(({ item, document, line }) => `${item} ${document} ${line}`).sort());
    };
    /**
     * Pieces of one report can come into stock in parts, as they are inspected and decided about: then several rows of the ledger have the same document, line and place. The comparison of what goods cost finds a row by
     * these, and would lay the values of all parts on the last one. So the parts get line numbers apart here, the same in both: 0, 0.001, 0.002, by quantity.
     */
    const apart = <One extends { quantity: number | string }>(ledger: One[], line: keyof One & string, document: keyof One & string): One[] => {
      const parts = new Map<string, One[]>();
      for (const row of ledger) {
        const { item, batch, warehouse } = row as Row;
        const key = [row[document], row[line], item, batch, warehouse].join(' ');
        parts.set(key, [...(parts.get(key) ?? []), row]);
      }
      const place = new Map([...parts.values()].flatMap((some) => [...some].sort((a, b) => Number(a.quantity) - Number(b.quantity)).map((row, i) => [row, i / 1000] as const)));
      return ledger.map((row) => (place.get(row) ? { ...row, [line]: Number(row[line]) + place.get(row)! } : row));
    };
    const partsApart: [Stage, Model] = [
      { ...stage, room: { ...stage.room, ledger: async () => apart((await room.ledger()) as (Row & { quantity: number })[], 'source_line_number', 'source_record') } as unknown as Stage['room'] },
      { ...model, ledger: () => apart(model.ledger(), 'line', 'document') },
    ];
    /** Everything that both keep. */
    const look = async () => {
      await learnBatches();
      await bills.same(stage, model);
      await held.same(stage, model);
      await expectSameWork(shop, stage, model);
      await expectSameStock(store, model, shop.documents);
      await sameBatches();
      await sameReports();
      await sameLevels(stage, model);
      await sameCredit();
      await room.workAddsUp();
      await run('erp_work_out_costs');
      play(model, { do: 'value' }, moments, places);
      await sameMissing();
      await valued.valued(...partsApart);
      await expectSameProductCosts(shop, model, true);
      expect(await whatDoesNotAddUp(database, { memory, costsAreWorkedOut: true })).toEqual([]);
    };

    let [postings, since] = [0, 0];
    const does = async (step: AnyStep, i: number) => {
      const from = Date.now();
      const isOrder = step.do === 'save work order';
      const act = (acts[step.do as keyof typeof acts] ?? MAKING_ACTS[step.do as MakingStep['do']]) as ((step: AnyStep, at: Shop | Stage) => Promise<Did & { message?: string }>) | undefined;
      let did: (Did & { message?: string }) | undefined;
      if (step.do === 'load bill') {
        const answer = await room.press('erp_work_order', 'erp_load_bill', workOrders.get(step.order)!, BY[step.by]);
        did = { ok: answer.ok, answer };
      } else if (!isOrder) {
        if (!act) throw new Error('No such step here');
        did = await act(step, step.do in acts ? stage : shop);
      }
      now = did?.ok && HAS_MOMENT.has(step.do) ? await whenDone(step, from) : Date.now();
      moments.push(now);
      const expected: Expected = play(model, step, moments, places);
      // Production enters an order as the second calculation then has it. One that it refuses is refused here too.
      if (isOrder && expected.ok) await enterOrder(step.order.id, step, shop, stage, model);
      else if (isOrder) did = await tryOrder(step, shop, stage);
      if (did) {
        expect(did.ok, `${did.answer?.message ?? did.message ?? ''} The second calculation says ${JSON.stringify(expected)}`).toBe(expected.ok);
        if (step.do === 'load bill' && did.ok) await enterOrder(step.order, step, shop, stage, model);
      }
      const kind = (count[step.do] ??= { accepted: 0, refused: 0 });
      kind[expected.ok ? 'accepted' : 'refused']++;
      if (did && (step.do in MAKING_ACTS)) await learnBatches();
      if (did) await nameDrafts(step as never, shop, did, expected, model);
      if (expected.ok && MAKES_DRAFTS.has(step.do)) await bills.same(stage, model);
      if (did?.ok) await said!(step as never, stage, expected);
      if (did) await missing.same(step as never, stage, did, expected, model);
      if (expected.ok) await nameQuality();
      const isPosting = POSTS.has(step.do);
      if (isPosting) postings++;
      if ((isPosting && postings % 10 === 0) || i === steps.length - 1 || (i >= lookFrom && expected.ok)) {
        await look();
        since = i + 1;
      }
    };
    for (const [i, step] of steps.entries())
      await does(step, i).catch((error) => { throw new WentApart(i, since, step, error); });

    // And the check that the app makes of itself finds nothing (rule 401 of docs/stages/07/design.md).
    const nothingDiffers = async () => {
      expect(await call('manager', 'POST', '/actions/erp_check/erp_check_now', { params: {} })).toMatchObject({ ok: true });
      await run('erp_work_on_checks');
      expect((await rows('erp_check', { why: 'button' })).map(({ status, error }) => [status, error])).toEqual([['done', null]]);
      expect((await rows('erp_difference')).map(({ kind, record_name, kept, worked_out }) => ({ kind, record_name, kept, worked_out }))).toEqual([]);
    };
    await nothingDiffers().catch((error) => { throw new WentApart(steps.length - 1, since, steps.at(-1)!, error); });

    const names = new Map([...documentsTold()].map(([name, id]) => [id, name]));
    await compareWhoOwes(room as never, model, ['sales', 'purchase'], today, (id) => names.get(id))
      .catch((error) => { throw new WentApart(steps.length - 1, since, steps.at(-1)!, error); });
    return count;
  } finally {
    await close();
  }
};
