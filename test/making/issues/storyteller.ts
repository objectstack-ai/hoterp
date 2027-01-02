import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PostProductionReport, ReportOperation, ReverseProductionReport, StartOperation, StopWork } from '../../../src/actions/production-reports.action';
import { FillInIssueBatches, IssueMaterials, PostMaterialIssue, ReturnMaterials, ReverseMaterialIssue } from '../../../src/actions/material-issues.action';
import { fillBatches } from '../../batches/acts';
import { countingActs } from '../../counts/acts';
import { day, type Role } from '../../fixtures/stock-company';
import type { Answer } from '../../kit/app';
import { stockroom, type openStockroom, type Stockroom } from '../../movements/stockroom';
import { ACTS, expectSameStock, NO_COUNTS, refusedWith, type Acts, type Costs, type Meanwhile, type Quality, type Stage, type Trade } from '../../movements/storyteller';
import { MAKING_KINDS, type MakingKind, type MakingStep } from '../../oracle/making-story';
import { createModel, type Model, type Report } from '../../oracle/model';
import { expectSameProductCosts } from '../../costs/product-cost-acts';
import { play, settle, story, world, type Kind, type Step } from '../../oracle/story';
import { blockingBetween, blockOrUnblock } from '../../quality/blocking';
import { planIdOf } from '../../quality/story-acts';
import { finishingBetween, type Finishing } from '../../quality/workshop/finishing';
import { reverse } from '../../reverse/reversing';
import { ALL_ON_SHELVES } from '../../shelves/all-on-shelves';
import { reserveAhead } from '../../orders/reserving/settings';
import { shareOut } from '../../orders/reserving/share-out';
import { linksTo, workOrders } from '../../orders/storyteller';
import { workshop } from '../workshop';
import { jobsIn } from '../work-orders/jobs';
import { issuesIn, openIssues, type Issues } from './issues';

type Row = Record<string, any>;
type AnyStep = Step | MakingStep;
/** Where a story with work orders is told. Orders and issues by the names that the story gives them. */
export interface Shop extends Omit<Stage, 'room'> {
  room: Issues;
  orders: Map<string, string>;
  /** Reports by the name of the story, with the one who entered each: the second calculation does not know whose draft it is. */
  reports: Map<string, { id: string; by: Role }>;
  /** Drafts for an operation that is not reported: they are refused here when they are saved, and there when they are posted. */
  notSaved: Set<string>;
  /** The number of an order in the app for the one that the second calculation calls a batch after. */
  batchInApp: (name: string) => string;
  /** Of Ann, Ben and Cid, in a story with reports. */
  people: Record<string, string>;
}
export interface Did { ok: boolean; again?: string; answer?: Answer }
/** A story with what is missing and low: test/making/missing/story-acts.ts. */
export interface MakesMissing {
  acts: { [Does in MakingStep['do']]?: (step: Extract<MakingStep, { do: Does }>, stage: Stage) => Promise<Did> };
  /** After every step, what the app has made and said is that of the second calculation. */
  same: (step: AnyStep, stage: Stage, did: Did, expected: ReturnType<typeof play>, model: Model) => Promise<void>;
}
type MakingAct<Does extends MakingStep['do']> = (step: Extract<MakingStep, { do: Does }>, shop: Shop) => Promise<Did>;

export const BY: Record<MakingStep['by'], Role> = { production: 'production', 'shop floor': 'shopFloor', 'fetches materials': 'fetchesMaterials', clerk: 'clerk', manager: 'manager' };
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
const followOrder = async (name: string, { do: does, by }: MakingStep, shop: Shop, stage: Stage, { making }: Model) => {
  const { room, orders } = shop;
  const { product, bill, quantity, mayExceed, from, to, start, due, reserve, for: link, materials, operations } = making.order(name);
  const head = {
    // The app's form takes no quantity below zero. Zero is as good: neither is released.
    product: room.idOf(product), quantity: Math.max(0, Number(quantity)), bill: bill && room.idOf(bill), material_warehouse: from && room.idOf(from), product_warehouse: room.idOf(to), start_on: start, due_on: due,
    may_exceed_percent: Number(mayExceed), reserve_stock: reserve!.replace(' ', '_'), ...(await linksTo(stage, link)),
  };
  const old = orders.get(name);
  const { ok, message, data } = await room.call(BY[by], old ? 'PATCH' : 'POST', `/data/erp_work_order${old ? `/${old}` : ''}`, head);
  expect(ok, message).toBe(true);
  const work_order: string = old ?? (data.record ?? data).id;
  orders.set(name, work_order);
  const engine = room.stack.kernel.getService<any>('objectql');
  /** Rows that stay keep their id, because another order can be made for a material. Two operations can have one number until Release refuses it, and are two rows. Answers the way to delete those that are gone. */
  const follow = async (object: string, rows: Row[], key: string, wanted: Row[]) => {
    const stay = new Set<Row>();
    for (const values of wanted) {
      const there = rows.find((row) => row[key] === values[key] && !stay.has(row));
      if (there) stay.add(there);
      await (there ? room.write(object, { id: there.id, ...values }) : room.seed(object, { work_order, ...values }));
    }
    return async () => {
      for (const row of rows) if (!stay.has(row)) await engine.delete(object, { where: { id: row.id }, context: { isSystem: true } });
    };
  };
  // A story numbers operations below zero too, which the app has no field for.
  const steps = operations.map(({ number, name, reported, setup, minutes, workCenter, plan, service, supplier }) => (
    { operation_number: 100 + number, name: name || `Operation ${number}`, reported, plan: plan ? planIdOf(plan) : null, setup_minutes: Number(setup), minutes: Number(minutes), ...(service ? { service: room.idOf(service), supplier: supplier && room.idOf(supplier) } : {}), work_center: workCenter ? room.idOf(workCenter) : null }
  ));
  const deleteSteps = await follow('erp_work_order_operation', await room.operations(work_order), 'operation_number', steps);
  const numbered = new Map((await room.operations(work_order)).map((step) => [step.operation_number - 100, step.id as string]));
  const lines: Row[] = [];
  for (const { line, item, quantity: base_quantity, waste, how, operation, warehouse, planned } of materials)
    lines.push({
      line_number: line, item: room.idOf(item), base_unit: (await room.row('erp_item', room.idOf(item))).base_unit, base_quantity: Number(base_quantity), waste_percent: Number(waste),
      how_taken: how.replace(' ', '_'), operation: operation === null ? null : numbered.get(operation), warehouse: warehouse && room.idOf(warehouse), planned_quantity: Number(planned),
    });
  // Loading the bill again takes every material away, and with it what another order was made for, also where the new one has the same number.
  if (does === 'load bill') await (await follow('erp_work_order_material', await room.materials(work_order), 'line_number', []))();
  await (await follow('erp_work_order_material', await room.materials(work_order), 'line_number', lines))();
  await deleteSteps(); // after the materials, which name them
  await room.write('erp_work_order', { id: work_order, last_line_number: Math.max(0, ...materials.map(({ line }) => line)) });
};

/** Goods to be counted again as the app names them: `GLUE (L1) @ MAIN A1` after a movement, `GLUE (L1, A1)` on a count. */
const goodsAt = ({ item, batch, warehouse, shelf }: { item: string; batch: string | null; warehouse?: string; shelf?: string }) => {
  const inside = [batch, warehouse ? null : shelf].filter(Boolean);
  return item + (inside.length ? ` (${inside.join(', ')})` : '') + (warehouse ? ` @ ${warehouse}${shelf ? ` ${shelf}` : ''}` : '');
};

const REPORT = 'erp_production_report';
const PEOPLE = ['Ann', 'Ben', 'Cid'];
const HOLDS = { production: 'erp_production', 'shop floor': 'erp_shop_floor', 'fetches materials': 'erp_fetches_materials', clerk: 'erp_stock_clerk', manager: 'erp_stock_manager' };
/** An order that had no operations has the one that Release gave it, with the number that the story means. */
const operation = async ({ room, orders }: Shop, order: string, number: number) =>
  (await room.operations(orders.get(order)!)).find(({ operation_number }) => operation_number === 100 + number || operation_number === number)!.id as string;
/** The one who entered it, or Production. */
const mayTouch = ({ reports }: Shop, report: string, by: MakingStep['by']) => (by === 'shop floor' ? reports.get(report)!.by : BY[by]);
/** People have the set that the step names. */
const as = async ({ room, people }: Shop, person: string, by: MakingStep['by']) => {
  const engine = room.stack.kernel.getService<any>('objectql');
  await engine.delete('sys_user_permission_set', { where: { user_id: people[person] }, multi: true, context: { isSystem: true } });
  await room.seed('sys_user_permission_set', { user_id: people[person], permission_set: HOLDS[by] });
  return person as Role;
};
const pressedBy = async ({ room }: Shop, object: string, action: { name: string; refusals?: object }, id: string, by: Role, params: Row = {}): Promise<Did & { answer: Answer }> => {
  const answer = await room.press(object, action.name, id, by, params);
  return { ...refusedWith(answer, [...Object.keys(action.refusals!), 'PERMISSION_DENIED']), answer };
};
const pieces = ({ batchInApp }: Shop, { date, good, scrapped, reason, minutes, batch, anyway }: Partial<Report>) => ({
  ...(date ? { report_date: date } : {}), good_quantity: Number(good ?? 0), scrapped_quantity: Number(scrapped ?? 0), scrap_reason: reason ?? null, minutes: minutes ?? null,
  batch_number: batch === undefined ? null : batchInApp(batch), report_anyway: anyway ?? false,
});
const REPORT_ACTS: { [Does in MakingStep['do']]?: MakingAct<Does> } = {
  async 'save report'({ report, by }, shop) {
    const { room, reports, notSaved, orders, documents } = shop;
    if (notSaved.has(report.id)) return { ok: true };
    const old = reports.get(report.id);
    if (old) return said(await room.call(mayTouch(shop, report.id, by), 'PATCH', `/data/${REPORT}/${old.id}`, pieces(shop, report)));
    const answer = await room.call(BY[by], 'POST', `/data/${REPORT}`, { work_order: orders.get(report.order), operation: await operation(shop, report.order, report.operation), ...pieces(shop, report) });
    if (answer.ok) {
      const { id } = answer.data.record ?? answer.data;
      reports.set(report.id, { id, by: BY[by] });
      documents.set(report.id, { id, whole: true });
    } else if (/is not one that is reported/.test(answer.message ?? '')) {
      notSaved.add(report.id);
      return { ok: true };
    }
    return said(answer);
  },
  'post report': async ({ report, by }, shop) => (shop.notSaved.has(report) ? { ok: false } : pressedBy(shop, REPORT, PostProductionReport, shop.reports.get(report)!.id, mayTouch(shop, report, by))),
  'delete report': async ({ report, by }, shop) =>
    (shop.notSaved.has(report) ? { ok: true } : said(await shop.room.call(mayTouch(shop, report, by), 'DELETE', `/data/${REPORT}/${shop.reports.get(report)!.id}`))),
  async 'start work'({ order, operation: number, person, as: name, by }, shop) {
    const did = await pressedBy(shop, 'erp_work_order_operation', StartOperation, await operation(shop, order, number), await as(shop, person, by));
    if (did.ok && !did.answer.data.outcome) shop.documents.set(name, { id: did.answer.data.id, whole: true });
    return did;
  },
  async 'report work'({ work, person, as: name, by }, shop) {
    const did = await pressedBy(shop, 'erp_work_order_operation', ReportOperation, await operation(shop, work.order, work.operation), await as(shop, person, by), pieces(shop, work));
    // Known already when Start made it.
    if (did.ok && ![...shop.documents.values()].some(({ id }) => id === did.answer.data.id)) shop.documents.set(name, { id: did.answer.data.id, whole: true });
    return did;
  },
  async 'stop work'({ order, operation: number, person, by }, shop) {
    const id = await operation(shop, order, number);
    const [draft] = await shop.room.rows(REPORT, { operation: id, person: shop.people[person], status: 'draft', started_key: `${id}|${shop.people[person]}` });
    return pressedBy(shop, REPORT, StopWork, draft.id, await as(shop, person, by));
  },
};

export const MAKING_ACTS: { [Does in MakingStep['do']]?: MakingAct<Does> } = {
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
    const [before] = old ? await room.rows('erp_material_issue', { id: old }) : [];
    const saved = await room.call(BY[by], old ? 'PATCH' : 'POST', `/data/erp_material_issue${old ? `/${old}` : ''}`, {
      ...(!old || before.kind !== kind ? { kind } : {}), ...(!old || before.work_order !== work_order ? { work_order } : {}), warehouse: room.idOf(warehouse), issue_date: date,
    });
    if (!saved.ok) return said(saved);
    const id = old ?? ((saved.data.record ?? saved.data).id as string);
    const its = await room.materials(work_order);
    const materials = new Map(its.map((line) => [line.line_number, line.id]));
    const answer = await saveRows(shop, by, 'erp_material_issue_line', { material_issue: id }, lines.map(({ line, material, item, batch, quantity, unit }) => ({
      line, values: {
        ...(material === undefined ? {} : { material: materials.get(material) }), ...(item === undefined ? {} : { item: room.idOf(item) }), batch: batch === undefined ? null : room.batchOf(batch, item ?? room.codeOf(its.find((line) => line.line_number === material)?.item)),
        quantity: Number(quantity), ...(unit === undefined ? {} : { unit: unitOf(unit) }),
      },
    })));
    if (answer.ok) documents.set(name, { id, whole: true });
    else if (!old) expect(await room.call('manager', 'DELETE', `/data/erp_material_issue/${id}`)).toMatchObject({ ok: true });
    // The second calculation saves all of it or nothing. Here the document was saved before its lines were refused.
    else await room.call('manager', 'PATCH', `/data/erp_material_issue/${id}`, { warehouse: before.warehouse, issue_date: dateOf(before.issue_date) });
    return said(answer);
  },
  'fill material issue': ({ issue, by }, shop) => press(shop, 'erp_material_issue', 'erp_fill_in_issue_batches', shop.documents.get(issue)!.id, by, Object.keys(FillInIssueBatches.refusals!)),
  'post material issue': ({ issue, by }, shop) => press(shop, 'erp_material_issue', 'erp_post_material_issue', shop.documents.get(issue)!.id, by, Object.keys(PostMaterialIssue.refusals!)),
  async 'delete material issue'({ issue, by }, { room, documents }) {
    const answer = await room.call(BY[by], 'DELETE', `/data/erp_material_issue/${documents.get(issue)!.id}`);
    if (answer.ok) documents.delete(issue);
    return said(answer);
  },
  ...REPORT_ACTS,
  async 'reverse made'({ document, as, date, by }, shop) {
    // One that was refused when it was posted: what was inspected between the steps can have that effect.
    if (shop.notSaved.has(document) || !shop.documents.has(document)) return { ok: false };
    if ((await shop.room.rows(REPORT, { id: shop.documents.get(document)!.id })).length) {
      const did = await pressedBy(shop, REPORT, ReverseProductionReport, shop.documents.get(document)!.id, BY[by], date ? { report_date: date } : {});
      if (did.ok) shop.documents.set(as, { id: did.answer.data.id, whole: true });
      return did;
    }
    const did = await press(shop, 'erp_material_issue', 'erp_reverse_material_issue', shop.documents.get(document)!.id, by, Object.keys(ReverseMaterialIssue.refusals!), { issue_date: date });
    if (did.ok) shop.documents.set(as, { id: did.answer.data.id, whole: true });
    return did;
  },
};

/**
 * A step names a batch without a number of its own by the number of its order, and the story counts only its own orders. Where orders of a plan were accepted in
 * between, `accepted` has their numbers, and every later order of the story has a higher one.
 */
const withBatches = <T>(step: T, accepted: number[]): T => {
  const numberOf = (own: string) => String(accepted.reduce((number, one) => (one <= number ? number + 1 : number), Number(own))).padStart(6, '0');
  return JSON.parse(JSON.stringify(step), (key, value) => ((key === 'batch' || key === 'number') && /^\d{6}$/.test(value) ? numberOf(value) : value));
};

/** The drafts that Issue and Return have just made get their names, and what the buttons said about the rest is compared. */
export const nameDrafts = async (step: AnyStep, { room, documents }: Shop, { answer }: Did, expected: ReturnType<typeof play>, model: Model) => {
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
  // Rule 112: a line without a material counts for the one it would be posted on, with the drafts of the order taken by their numbers.
  const ofOrder = new Map<string, Set<number>>();
  const { materials } = model.making.order(step.order);
  const needed = new Map(materials.map(({ line, stillNeeded }) => [line, Number(stillNeeded)]));
  const numbers = new Map(inApp.map(({ id, issue_number }) => [id, issue_number as string]));
  const numberOf = (name: string) => numbers.get(documents.get(name)!.id)!;
  const baseOf = new Map((await room.rows('erp_material_issue_line')).map((line) => [`${line.material_issue} ${line.line_number}`, Number(line.base_quantity ?? 0)]));
  for (const name of drafts.filter((one) => model.making.issue(one).order === step.order).sort((a, b) => (numberOf(a) < numberOf(b) ? -1 : 1)))
    ofOrder.set(name, new Set(model.making.issue(name).lines.flatMap(({ line, item, material }) => {
      const own = materials.filter((one) => one.item === item);
      const counts = material ?? (own.find((one) => needed.get(one.line)! > 0) ?? own[0])?.line;
      if (counts === undefined) return [];
      needed.set(counts, Number((needed.get(counts)! - baseOf.get(`${documents.get(name)!.id} ${line}`)!).toFixed(5)));
      return [counts];
    })));
  const byHand = materials.filter(({ how, stillNeeded }) => how === 'by hand' && Number(stillNeeded) > 0).map(({ line }) => line);
  // The second calculation names every draft that asks for these goods. The app names those for a material that this button hands out, and of the others, also of this order, only those that hold something:
  // where none of the goods are there, they hold nothing.
  const holds = (name: string) => {
    const { order, warehouse, lines } = model.making.issue(name);
    if (step.do === 'return materials' && order === step.order) return true;
    return byHand.some((line) => ofOrder.get(name)?.has(line)) || lines.some(({ item }) => missing.some((one) => one.item === item && one.warehouse === warehouse) && Number(model.available(item, warehouse).free) > 0);
  };
  expect(inApp.map(({ issue_number }) => issue_number).filter((number) => said.includes(number)).sort(), said)
    .toEqual(drafts.filter(holds).map(numberOf).sort());
  // Goods that are there and all on drafts are not called missing.
  if (!drafts.some(holds)) for (const { item } of missing) expect(said).toContain(item);
};

/** Where more would have come back than had left, both name the same goods, the same day, the same return and the same quantities. */
const sameBackTooEarly = async ({ room, documents, batchInApp }: Shop, { answer }: Did, expected: ReturnType<typeof play>) => {
  if (answer?.code !== 'CAME_BACK_TOO_EARLY') return;
  const said = answer.message!;
  const [, item, batch, day, left, back, last] = /^(\S+)(?: of batch (\S+))? cannot come back like this: through (\S+), (\S+) had left for \S+, and (\S+) would have come back, the last of it with (\S+)\. /.exec(said) ?? [];
  const [, less, goods, of, on, more, first] = /: without it, (\S+) (\S+)(?: of batch (\S+))? had left for \S+ through (\S+), but (\S+) had come back\. Reverse (\S+) first\.$/.exec(said) ?? [];
  const { cameBack } = expected as { cameBack?: { item: string; batch?: string | null; day: string; last: string; left: unknown; back: unknown } };
  expect(cameBack, said).toBeDefined();
  const [{ issue_number }] = await room.rows('erp_material_issue', { id: documents.get(cameBack!.last)!.id }) as [Row];
  expect({ item: item ?? goods, batch: batch ?? of, day: day ?? on, left: Number(left ?? less), back: Number(back ?? more), last: last ?? first }, said)
    .toEqual({ item: cameBack!.item, batch: cameBack!.batch ? batchInApp(cameBack!.batch) : undefined, day: cameBack!.day, left: Number(cameBack!.left), back: Number(cameBack!.back), last: issue_number });
};

const QUANTITIES = {
  planned: 'planned_quantity', required: 'required_quantity', issued: 'issued_quantity', returned: 'returned_quantity', taken: 'taken_quantity', used: 'used_quantity', owed: 'owed_quantity',
  stillNeeded: 'still_needed_quantity', reserved: 'reserved_quantity', moreThanPlanned: 'more_than_planned_quantity',
} as const;
const PIECES = { good: 'good_quantity', scrapped: 'scrapped_quantity', toInspect: 'to_inspect_quantity', held: 'held_quantity', ready: 'ready_quantity', leftToDo: 'left_to_do_quantity' } as const;
/** Every order with its operations and materials, and every issue and return, is the same here and in the second calculation. */
export const expectSameWork = async ({ room, orders, documents, unitOf }: Shop, stage: Stage, { making }: Model) => {
  const [inApp, inModel]: [Row, Row] = [{}, {}];
  const byParent = async (object: string, field: string) => {
    const own = new Map<string, Row[]>();
    for (const row of (await room.rows(object)).sort((a, b) => a.line_number - b.line_number || a.operation_number - b.operation_number)) own.set(row[field], [...(own.get(row[field]) ?? []), row]);
    return (id: string) => own.get(id) ?? [];
  };
  const materials = await byParent('erp_work_order_material', 'work_order');
  const steps = await byParent('erp_work_order_operation', 'work_order');
  const nameOf = (names: Iterable<[string, string]>) => new Map([...names].map(([name, id]) => [id, name]));
  const orderName = nameOf(orders);
  const issueName = nameOf([...documents].map(([name, { id }]) => [name, id]));
  for (const row of await room.rows('erp_work_order'))
    inApp[orderName.get(row.id) ?? row.id] = {
      product: room.codeOf(row.product), quantity: Number(row.quantity), from: room.codeOf(row.material_warehouse), to: room.codeOf(row.product_warehouse), due: dateOf(row.due_on), start: dateOf(row.start_on), bill: room.codeOf(row.bill),
      status: row.status, reserve: row.reserve_stock.replace('_', ' '), for: row.sales_order_line ?? row.work_order_material ?? null, made: Number(row.made_quantity ?? 0), open: Number(row.open_quantity ?? 0),
      operations: steps(row.id).map((step) => Object.fromEntries(Object.entries(PIECES).map(([name, field]) => [name, Number(step[field] ?? 0)]))),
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
    const { product, quantity, from, to, due, start, bill, status, reserve, for: link, made, open, operations, materials } = making.order(id);
    const { sales_order_line, work_order_material } = await linksTo(stage, link);
    inModel[id] = {
      product, quantity: Math.max(0, Number(quantity)), from: from ?? null, to, due: due ?? null, start: start ?? null, bill: bill ?? null,
      status, reserve, for: sales_order_line ?? work_order_material, made: Number(made), open: Number(open),
      operations: operations.map((step) => Object.fromEntries(Object.keys(PIECES).map((name) => [name, Number(step[name as keyof typeof PIECES] ?? 0)]))),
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
 * The batches are those that the story began with and those that a report posted into, also where nothing of one is in stock. `mayBeEmpty` are those of reports
 * that were refused after their batch was made, for missing materials or a closed period, which may leave an empty batch (docs/stages/04/design.md, EX-04-81).
 */
const expectSameBatches = async ({ room, batchInApp }: Shop, { making, converting }: Model, places: ReturnType<typeof world>, mayBeEmpty: Set<string>) => {
  // A conversion makes its batches before it posts, so one that was refused for its stock leaves them empty, and a draft may name one that a refused posting made.
  const came = converting.all().flatMap((name) => converting.conversion(name)!.lines.filter(({ side }) => side === 'in').map((line) => ({ ...line, posted: converting.conversion(name)!.status !== 'draft' })));
  const converted = came.flatMap(({ item, batch, posted }) => (batch && posted ? [`${item} ${batch}`] : []));
  for (const { item, newBatch } of came) if (newBatch) mayBeEmpty.add(`${item} ${newBatch.trim()}`);
  const reported = making.reports().map((name) => making.reportOf(name))
    .flatMap((report) => ('into' in report && report.into ? [`${making.order(report.order).product} ${batchInApp(report.into)}`] : []));
  const inModel = new Set([...places.batches.map(({ item, number }) => `${item} ${number}`), ...reported, ...converted]);
  const inApp = (await room.rows('erp_batch')).map(({ item, batch_number }) => `${room.codeOf(item)} ${batch_number}`);
  expect(inApp.filter((batch) => inModel.has(batch) || !(mayBeEmpty.has(batch) || / CV-\d+$/.test(batch))).sort()).toEqual([...inModel].sort());
};

/**
 * Random stories with work orders, issues and returns, told as `tellStories` of test/movements/storyteller.ts tells those of stage 1. Beyond that, after every
 * step that was accepted every order and every issue is compared too. With `trade` sales and purchase orders go on in the same company, and with `reports` in
 * `making` pieces are reported. New bills are another card.
 */
export const tellMakingStories = (
  title: string,
  { seeds, length, kinds = {}, making, backTooEarly = false, trade, acts = {}, makeMissing, blocking = false, quality, decisions = false, costs, productCosts = false, outsideCosts = false, tale, meanwhile, ahead = null, shelves }: {
    seeds: number[]; length: number; kinds?: Partial<Record<Kind, boolean>>; making: MakingKind[]; trade?: Trade;
    /** Reversals of issues are asked for too that would leave a day with more back than had left. */
    backTooEarly?: boolean;
    acts?: Acts; makeMissing?: MakesMissing;
    /** Batches are blocked and unblocked between the steps (test/quality/blocking.ts). */
    blocking?: boolean;
    /** Goods are inspected and held, and with `reports` what these make too (test/quality/workshop/finishing.ts). */
    quality?: Quality;
    /** With `quality`: between the steps pieces that are held are decided about, what was scrapped is taken back, and reports of inspected pieces are reversed. */
    decisions?: boolean;
    /** With `trade`: goods have costs, and the costing job runs (test/costs/story-acts.ts). */
    costs?: Costs;
    /** With `costs`: what the orders cost and what they make is worth (rules 129 to 133). */
    productCosts?: boolean;
    /** With `productCosts`: what suppliers charge for outside work is part of it (rules 291 to 293 of docs/stages/05/design.md). */
    outsideCosts?: boolean;
    /** Another story than `story` of the second calculation tells, and the company in which it happens. */
    tale?: { steps: (of: { seed: number; today: string; length: number }) => object[]; world: (today: string) => ReturnType<typeof world> };
    meanwhile?: Meanwhile;
    /** Stock is reserved at most so many days ahead. */
    ahead?: number | null;
    /** A story that says of every line on which shelf (test/shelves/story-acts.ts): how it is told, what is left out of it, and what is the same after every step. */
    shelves?: { tell: (options: { seed: number; today: string; length: number }) => unknown[]; skip: (step: { do: string }, stage: Stage, model: Model) => boolean; begin: () => void; same: (stage: Stage, model: Model) => Promise<void> };
  },
) => describe(title, () => {
  const today = day();
  const billing = trade?.money !== undefined || costs !== undefined;
  const places = tale?.world(today) ?? world(today, trade !== undefined, true, billing, quality !== undefined);
  const unitOf = (name: string) => `STORY_${name.toUpperCase()}`;
  const stock: Acts = {
    ...ACTS, ...countingActs, 'fill batches': fillBatches, reverse, ...acts, ...(makeMissing?.acts as Acts),
    'share out': async () => {
      await shareOut(room.stack.kernel);
      return { ok: true };
    },
  };
  let room: Issues;
  /** The same company, where `draft` and `post` are about stock movements. */
  let store: Stockroom;
  const people: Record<string, string> = {};
  const know = (code: string, id: string) => [room, store].forEach((one) => one.know(code, id));

  beforeAll(async () => {
    if (costs) {
      const open = (await costs.open()) as Awaited<ReturnType<typeof openStockroom>>;
      store = open;
      room = issuesIn(jobsIn({ ...open, ...workshop(open) }));
    } else {
      room = await openIssues();
      store = { ...stockroom(room.company, room.call, room.rows), stack: room.stack, tokens: room.tokens } as unknown as Stockroom;
    }
    const admin = await room.stack.signIn();
    const keeper = (await room.rows('sys_user', { email: 'manager@example.com' }))[0].id;
    for (const name of new Set(places.items.flatMap(({ unit, units = {} }) => [unit, ...Object.keys(units)])))
      expect((await room.stack.apiAs(admin, 'POST', '/data/sys_unit', { code: unitOf(name), label: name, dimension: 'package' })).status).toBe(201);
    for (const code of [...places.warehouses, places.inactiveWarehouse])
      know(code, (await room.create('masterData', 'erp_warehouse', { code, name: code, keeper, active: code !== places.inactiveWarehouse })).id);
    for (const { code, parent } of places.groups) know(code, (await room.create('masterData', 'erp_item_group', { name: code, parent_group: parent && room.idOf(parent) })).id);
    for (const { code, group, unit, decimals, batches = false, shelfLife, kind = 'stock', units = {} } of places.items) {
      const item = (await room.create('masterData', 'erp_item', {
        code, name: code, item_group: room.idOf(group), base_unit: unitOf(unit), decimals, batch_tracked: batches, kind, ...(shelfLife ? { shelf_life_days: shelfLife } : {}),
      })).id;
      know(code, item);
      for (const [name, holds] of Object.entries(units)) await room.create('masterData', 'erp_item_unit', { item, unit: unitOf(name), base_units_per_unit: Number(holds) });
    }
  });
  beforeAll(async () => {
    if (!making.includes('reports')) return;
    for (const person of PEOPLE) {
      const email = `${person.toLowerCase()}@example.com`;
      (room.tokens as Record<string, string>)[person] = await room.stack.signUp(email);
      people[person] = (await room.rows('sys_user', { email }))[0].id;
    }
  });
  afterAll(() => room?.close());
  afterEach(() => vi.useRealTimers());

  beforeEach(async () => {
    await trade?.empty?.(store as Stage['room']);
    await room.empty();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(today) + 12 * 3_600_000 });
    for (const code of ['LAMP', 'FRAM']) await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf(code)}`, { active: true });
    for (const { code, units = {} } of places.items) for (const [name, holds] of Object.entries(units)) await room.unitHolds(code, unitOf(name), Number(holds));
    for (const { item, number, expires } of places.batches) {
      await store.batch(item, number, expires);
      room.know(number, store.idOf(number));
    }
    await trade?.prepare(store as Stage['room'], places, unitOf);
    await costs?.prepare(store as Stage['room'], places);
    await quality?.prepare(store as Stage['room'], places, { room: store as Stage['room'], documents: new Map(), moments: [], unitOf });
    const { centers, bills } = places.workshop!;
    for (const { code, active = true, hourlyRate } of centers) {
      know(code, (await room.create('production', 'erp_work_center', { code, name: code, active })).id);
      if (productCosts) await room.write('erp_work_center', { id: room.idOf(code), hourly_rate: Number(hourlyRate ?? 0) });
    }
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
    /** Set while something is done between two steps, which has a moment of its own. */
    let between_steps: number | undefined;
    const model = createModel({ now: () => between_steps ?? moments.at(-1) ?? Date.now(), workOrderReservations: true, costs: costs !== undefined, workOrderCosts: productCosts, outsideWorkCosts: outsideCosts, billing });
    settle(model, places);
    await reserveAhead(room, ahead);
    model.planning.saveSettings({ reserveAhead: ahead });
    workOrders.clear();
    const numbers = new Map<string, string>();
    /** The second calculation numbers orders by itself, and a batch without a number of its own is called after its order. */
    const modelNumber = (order: string) => String(model.making.order(order).number).padStart(6, '0');
    const shop: Shop = {
      room, documents: new Map(), orders: workOrders, reports: new Map(), notSaved: new Set(), moments, unitOf, people,
      batchInApp: (name) => numbers.get([...workOrders.keys()].find((order) => modelNumber(order) === name) ?? '') ?? name,
    };
    const stage: Stage = { ...shop, room: store as Stage['room'] };
    /** What a batch that a report made is called in the second calculation. */
    const learnBatches = async () => {
      for (const [order, id] of workOrders) if (!numbers.has(order)) numbers.set(order, (await room.order(id)).order_number);
      const names = new Map([...numbers].filter(([order]) => workOrders.has(order)).map(([order, number]) => [number, modelNumber(order)]));
      for (const { id, batch_number } of await room.rows('erp_batch')) know(names.get(batch_number) ?? batch_number, id);
      return names;
    };
    const switches = Object.fromEntries(MAKING_KINDS.map((kind) => [kind, making.includes(kind)]));
    const posted: Record<string, number> = {};
    shelves?.begin();
    const steps = (shelves ? shelves.tell({ seed, today, length }) : tale?.steps({ seed, today, length }) ?? story({
      seed, today, length, kinds: { ...kinds, ...(ALL_ON_SHELVES ? NO_COUNTS : {}) }, making: { ...switches, ...(backTooEarly && { 'back too early': true }) }, workOrderReservations: true, makeMissing: makeMissing !== undefined, trade: trade?.switches ?? false, requests: trade?.requests ?? false, halfPieces: trade?.halfPieces ?? false,
      quality: quality?.switches ?? false, money: trade?.money ?? false, costs: costs?.switches ?? false, conversions: trade?.conversions ?? false, productCosts,
    })) as AnyStep[];
    const inspected = quality && !shelves && making.includes('reports') ? finishingBetween({ seed, steps, places, today, decisions }) : undefined;
    const between = blocking ? blockingBetween({ seed, steps, places, today, workOrderReservations: true }) : undefined;
    /** Numbers of the orders that were accepted out of a plan, the lowest first: the story knows nothing of them. */
    const accepted: number[] = [];
    const mayBeEmpty = new Set<string>();
    for (const [i, asTold] of steps.entries()) {
      const step = accepted.length ? withBatches(asTold, accepted) : asTold;
      const first = between?.before.get(i);
      if (first) await blockOrUnblock(first, store as Stage['room'], model, moments, places);
      for (const first of inspected?.before.get(i) ?? []) {
        between_steps = Date.now();
        const how = first.do === 'reverse made' ? MAKING_ACTS[first.do] : stock[first.do as Step['do']];
        const did = first.do === 'save work order' ? undefined : await (how as (step: Finishing, stage: Shop | Stage) => Promise<Did & { message?: string }>)(first, first.do === 'reverse made' ? shop : stage);
        const expected = play(model, first as never, moments, places);
        if (first.do === 'save work order' && expected.ok) await followOrder(first.order.id, first, shop, stage, model);
        if (did) expect(did.ok, `Before step ${i}, ${JSON.stringify(first)}: ${did.message ?? ''} The second calculation says ${JSON.stringify(expected)}`).toBe(expected.ok);
        if (expected.ok) {
          await expectSameWork(shop, stage, model);
          await quality!.same(stage, model);
          posted[first.do] = (posted[first.do] ?? 0) + 1;
        }
        between_steps = undefined;
        vi.setSystemTime(Date.now() + 1000);
      }
      if (between?.left.has(i) || inspected?.left.has(i)) {
        moments.push(Date.now());
        vi.setSystemTime(Date.now() + 1000);
        continue;
      }
      const name = `step ${i}, ${JSON.stringify(step)}`;
      const act = (stock[step.do as Step['do']] ?? MAKING_ACTS[step.do as MakingStep['do']]) as ((step: AnyStep, shop: Shop | Stage) => Promise<Did>) | undefined;
      const follows = step.do === 'save work order' ? step.order.id : step.do === 'load bill' ? step.order : undefined;
      if (shelves?.skip(step, stage, model) || trade?.skip?.(step as Step, stage, model)) {
        moments.push(Date.now());
        vi.setSystemTime(Date.now() + 1000);
        continue;
      }
      const follow = act ? undefined : (trade?.follow?.[step.do as Step['do']] as ((step: AnyStep, stage: Stage, model: Model) => Promise<void>) | undefined);
      if (follow) {
        moments.push(Date.now());
        if (play(model, step, moments, places).ok) await follow(step, stage, model);
        vi.setSystemTime(Date.now() + 1000);
        continue;
      }
      // As in the stories of stage 1: a warehouse is closed only while it holds stock, which is refused.
      if (!act && !follows && step.do !== 'close warehouse') throw new Error(`No such step here: ${step.do}`);
      const did = act ? await act(step, step.do in stock ? stage : shop) : undefined;
      moments.push(Date.now());
      if (follows && play(model, step, moments, places).ok) await followOrder(follows, step as MakingStep, shop, stage, model);
      if (did) {
        const expected = play(model, step, moments, places);
        expect(did.ok, `${name}: ${did.answer?.message ?? ''} The second calculation says ${JSON.stringify(expected)}`).toBe(expected.ok);
        const names = making.includes('reports') ? await learnBatches() : new Map<string, string>();
        const again = did.again?.split(', ').map((goods) => goods.replace(/ \(SC-\d+\)$/, '').replace(/\((WO-\d+)\)/, (all, number) => (names.has(number) ? `(${names.get(number)})` : all))).sort() ?? [];
        const named = expected.ok ? (expected.again ?? []).map(({ item, batch, warehouse, shelf }) => goodsAt({ item, batch, warehouse, shelf: shelf && model.shelves.shelf(shelf).code })).sort() : [];
        expect(again, name).toEqual(named);
        try {
          await nameDrafts(step, shop, did, expected, model);
          await sameBackTooEarly(shop, did, expected);
          await makeMissing?.same(step, stage, did, expected, model);
          if (did.ok && (trade || step.do in MAKING_ACTS || (step.do as string) === 'share out')) await expectSameWork(shop, stage, model);
          if (did.ok) await trade?.same(stage, model);
          if (did.ok) await quality?.same(stage, model);
          if (did.ok) await shelves?.same(stage, model);
          if (did.ok && (step.do as string) === 'close accounts') costs?.closed?.(stage, model);
          if (costs && (step.do as string) === 'value') await costs.valued(stage, model);
          if (productCosts && (step.do as string) === 'value') await expectSameProductCosts(shop, model, outsideCosts);
        } catch (error) {
          throw new Error(`After ${name}: ${(error as Error).message}`, { cause: error });
        }
        if (did.ok) posted[step.do] = (posted[step.do] ?? 0) + 1;
        if (did.answer?.code === 'MATERIALS_MISSING' || (did.answer?.code === 'PERIOD_CLOSED' && (step.do === 'post report' || step.do === 'report work'))) {
          const { order, batch } = 'work' in step ? step.work : model.making.reportOf((step as { report: string }).report);
          mayBeEmpty.add(`${model.making.order(order).product} ${batch === undefined ? numbers.get(order) : shop.batchInApp(batch)}`);
        }
      }
      if (meanwhile && i % meanwhile.everySteps === meanwhile.everySteps - 1) {
        const before = new Set(workOrders.keys());
        await meanwhile.look(stage, model, places);
        for (const order of workOrders.keys()) if (!before.has(order)) accepted.push(Number(modelNumber(order)));
        accepted.sort((a, b) => a - b);
      }
      vi.setSystemTime(Date.now() + 1000);
    }
    if (!shelves) await expectSameStock(store as Stage['room'], model, shop.documents);
    else await store.addsUp();
    await expectSameBatches(shop, model, places, mayBeEmpty);
    await room.workAddsUp();
    if (costs) {
      await (stock.value as (step: { do: 'value' }, stage: Stage) => Promise<Did>)({ do: 'value' }, stage);
      play(model, { do: 'value' }, moments, places);
      await costs.valued(stage, model);
      if (productCosts) await expectSameProductCosts(shop, model, outsideCosts);
    }
    if (process.env.STORIES) console.log(seed, posted);
    // The seeds that always run were chosen for their many issues and reports. Another one may tell mostly of other things, and so may one without its counts.
    const work = ['post material issue', 'post report', 'report work', ...Object.keys(makeMissing?.acts ?? {})].reduce((sum, what) => sum + (posted[what] ?? 0), 0);
    if (seeds.includes(seed) && !shelves && !ALL_ON_SHELVES) expect(work, JSON.stringify(posted)).toBeGreaterThan(5);
  }, 600_000);
});
