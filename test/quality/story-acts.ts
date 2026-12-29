import { expect } from 'vitest';
import type { Model } from '../oracle/model';
import { brokenInQuality, qualityBooksOf } from '../oracle/quality-holds';
import type { QualityKind, QualityWho } from '../oracle/quality-story';
import type { World } from '../oracle/story';
import { BlockBatch, UnblockBatch } from '../../src/actions/blocked-batches.action';
import { AcceptInspections, ChooseInspectionPlan, FinishInspection, InspectGoods, SplitInspection, StartInspection } from '../../src/actions/inspections.action';
import type { Role } from '../fixtures/stock-company';
import type { Answer } from '../kit/app';
import { refusedWith, type Acts, type Quality, type Stage } from '../movements/storyteller';
import { NOT_THEIRS } from '../orders/storyteller';

/** Who does what in a story, and who that is in the second calculation. */
export const ROLES: Record<QualityWho, Role> = { inspector: 'inspector', 'quality manager': 'qualityManager', clerk: 'clerk', manager: 'manager', 'shop floor': 'shopFloor', employee: 'employee' };
const NAMES: Partial<Record<Role, string>> = { inspector: 'IN1', qualityManager: 'QM', clerk: 'CL', manager: 'KEEP', shopFloor: 'SF', employee: 'EM' };

/** Of the story that is told now: the users by what the second calculation calls them, and where the app has its plans, inspections and holds. */
const people = new Map<string, string>();
const plans = new Map<string, string>();
const inspections = new Map<string, string>();
const holds = new Map<string, string>();
/** What the app has of the story, for the acts of another card. */
export const planIdOf = (name: string) => plans.get(name)!;
export const inspectionIdOf = (name: string) => inspections.get(name)!;
export const inspectionNameOf = (id: string) => [...inspections].find(([, own]) => own === id)?.[0];
export const holdIdOf = (name: string) => holds.get(name)!;
export const holdNameOf = (id: string) => [...holds].find(([, own]) => own === id)?.[0];
export const nameOfPerson = (user: unknown) => (user == null ? null : [...people].find(([, id]) => id === user)![0]);

const words = (value: string | null | undefined) => value?.replaceAll('_', ' ') ?? null;
const number = (value: unknown) => (value == null ? null : Number(value));
const moment = (value: unknown) => (value == null ? null : Date.parse(String(value)));
const system = { context: { isSystem: true } };

type PlanOf = World['laboratory'] extends infer Of | undefined ? (Of extends { plans: (infer Plan)[] } ? Plan : never) : never;
const headOf = ({ id, percent = 100, atLeast = 0, responsible, active = true }: PlanOf) =>
  ({ name: id, look_at_percent: Number(percent), look_at_least: atLeast, responsible: people.get(responsible), active });
const checksOf = ({ checks = [] }: PlanOf) => checks.map(({ what, kind, unit, lowest, highest, pieces = 1 }) => ({
  what, kind: kind.replaceAll(' ', '_'), ...(kind === 'measured' ? { unit: unit ?? null, lowest: number(lowest), highest: number(highest), pieces } : {}),
}));
/** A plan as a person saves it, with every check written anew: the second calculation takes the plan as it is given. */
const savePlan = async ({ room }: Stage, plan: PlanOf, by: Role): Promise<Answer> => {
  const checkOf = (inspection_plan: string) => checksOf(plan).map((values) => ({ object: 'erp_inspection_plan_check', action: 'create', data: { inspection_plan, ...values } }));
  const save = (operations: object[]) => room.call(by, 'POST', '/batch', { operations, atomic: true });
  const old = plans.get(plan.id);
  if (old) {
    const there = await room.rows('erp_inspection_plan_check', { inspection_plan: old });
    const gone = there.map(({ id }) => ({ object: 'erp_inspection_plan_check', action: 'delete', id }));
    return save([{ object: 'erp_inspection_plan', action: 'update', id: old, data: headOf(plan) }, ...gone, ...checkOf(old)]);
  }
  const made = await room.call(by, 'POST', '/data/erp_inspection_plan', headOf(plan));
  if (!made.ok) return made;
  const { id } = made.data.record ?? made.data;
  const saved = plan.checks?.length ? await save(checkOf(id)) : made;
  if (saved.ok) plans.set(plan.id, id);
  else expect(await room.call(by, 'DELETE', `/data/erp_inspection_plan/${id}`)).toMatchObject({ ok: true });
  return saved;
};
const plansOfItem = ({ received, returned, made }: { received?: string; returned?: string; made?: string }) =>
  ({ inspect_when_received: received ? plans.get(received) : null, inspect_when_returned: returned ? plans.get(returned) : null, inspect_when_made: made ? plans.get(made) : null });
/** The app keeps it on what a supplier sells. Where the story has no such row yet, the purchaser saves one first, without a price. */
const trust = async ({ call, rows, create, idOf }: Stage['room'], item: string, supplier: string, received_without_inspection: boolean, by: Role) => {
  const [offer] = await rows('erp_supplier_item', { item: idOf(item), supplier: idOf(supplier) });
  const [{ base_unit: unit }] = await rows('erp_item', { id: idOf(item) });
  const { id } = offer ?? await create('purchasing', 'erp_supplier_item', { item: idOf(item), supplier: idOf(supplier), unit });
  return call(by, 'PATCH', `/data/erp_supplier_item/${id}`, { received_without_inspection });
};

const press = (stage: Stage, inspection: string, { name }: { name: string }, by: QualityWho, params: Record<string, unknown> = {}) =>
  stage.room.call(ROLES[by], 'POST', `/actions/erp_inspection/${name}/${inspections.get(inspection)}`, { params });
const codes = ({ refusals }: { refusals?: object }) => [...Object.keys(refusals!), ...NOT_THEIRS];

/** The plans, and the buttons and rows of inspections, as the steps of a random story. */
export const inspectionActs: Acts = {
  'save inspection plan': ({ plan, by }, stage) => savePlan(stage, plan, ROLES[by]),
  async 'delete inspection plan'({ plan, by }, { room }) {
    const answer = await room.call(ROLES[by], 'DELETE', `/data/erp_inspection_plan/${plans.get(plan)}`);
    if (answer.ok) plans.delete(plan);
    return answer;
  },
  'set item plans': ({ item, plans: of, by }, { room }) => room.call(ROLES[by], 'PATCH', `/data/erp_item/${room.idOf(item)}`, plansOfItem(of)),
  'trust supplier': ({ item, supplier, trusted, by }, { room }) => trust(room, item, supplier, trusted, ROLES[by]),
  'start inspection': async ({ inspection, by }, stage) => refusedWith(await press(stage, inspection, StartInspection, by), codes(StartInspection)),
  // Without a note the platform refuses it, before the button does anything.
  'choose another plan': async ({ inspection, plan, note, by }, stage) =>
    refusedWith(await press(stage, inspection, ChooseInspectionPlan, by, { plan: plans.get(plan), note }), [...codes(ChooseInspectionPlan), 'VALIDATION_ERROR']),
  async 'fill in row'({ inspection, row, value, result, note, by }, { room }) {
    const rows = (await room.rows('erp_inspection_check', { inspection: inspections.get(inspection) })).sort((a, b) => a.position - b.position);
    // One that was finished without its checks has none to write on.
    if (!rows[row - 1]) return { ok: false };
    const values = { ...(value === undefined ? {} : { value: Number(value) }), ...(result ? { result: result.replaceAll(' ', '_').toLowerCase() } : {}), ...(note === undefined ? {} : { note }) };
    return room.call(ROLES[by], 'PATCH', `/data/erp_inspection_check/${rows[row - 1].id}`, values);
  },
  'finish inspection': async ({ inspection, rejected, reason, by }, stage) =>
    refusedWith(await press(stage, inspection, FinishInspection, by, { ...(rejected ? { rejected: Number(rejected) } : {}), ...(reason ? { reason: reason.replaceAll(' ', '_') } : {}) }), codes(FinishInspection)),
  accept: async ({ inspections: ticked, by }, { room }) => {
    const params = { _selectedIds: ticked.map((name) => inspections.get(name)) };
    const answer = await room.call(ROLES[by], 'POST', `/actions/erp_inspection/${AcceptInspections.name}`, { params });
    // The second calculation answers that it accepted none, and does not refuse it. After the step both have the same inspections.
    return answer.code === 'NOTHING_ACCEPTED' ? { ok: true } : refusedWith(answer, codes(AcceptInspections));
  },
  'split inspection': async ({ inspection, quantity, by }, stage) =>
    refusedWith(await press(stage, inspection, SplitInspection, by, { quantity: Number(quantity) }), codes(SplitInspection)),
  async 'inspect goods'({ goods: { item, warehouse, batch, quantity }, plan, by }, { room }) {
    const [balance] = await room.rows('erp_stock_balance', { item: room.idOf(item), warehouse: room.idOf(warehouse), batch: batch ? room.idOf(batch) : null });
    const params = { quantity: Number(quantity), plan: plans.get(plan) };
    return refusedWith(await room.call(ROLES[by], 'POST', `/actions/erp_stock_balance/${InspectGoods.name}/${balance.id}`, { params }), codes(InspectGoods));
  },
  // Without a reason the platform refuses it too.
  'block batch': async ({ batch, reason, by }, { room }) =>
    refusedWith(await room.call(ROLES[by], 'POST', `/actions/erp_batch/${BlockBatch.name}/${room.idOf(batch)}`, { params: { why: reason } }), [...codes(BlockBatch), 'VALIDATION_ERROR']),
  'unblock batch': async ({ batch, by }, { room }) =>
    refusedWith(await room.call(ROLES[by], 'POST', `/actions/erp_batch/${UnblockBatch.name}/${room.idOf(batch)}`, { params: {} }), codes(UnblockBatch)),
};

/** The plans of the story's world, on its items, and whom it trusts. */
const prepare: Quality['prepare'] = async (room, { laboratory, items }, stage) => {
  for (const [role, name] of Object.entries(NAMES)) people.set(name, (await room.rows('sys_user', { email: `${role.toLowerCase()}@example.com` }))[0].id);
  for (const names of [plans, inspections, holds]) names.clear();
  for (const { code } of items) expect(await room.call('qualityManager', 'PATCH', `/data/erp_item/${room.idOf(code)}`, plansOfItem({}))).toMatchObject({ ok: true });
  for (const object of ['erp_inspection_plan_check', 'erp_inspection_plan']) await room.stack.kernel.getService<any>('objectql').delete(object, { where: { id: { $ne: null } }, multi: true, ...system });
  const { plans: all, itemPlans, trusted } = laboratory!;
  for (const plan of all) expect(await savePlan(stage, plan, 'qualityManager')).toMatchObject({ ok: true });
  for (const [item, of] of Object.entries(itemPlans)) expect(await room.call('qualityManager', 'PATCH', `/data/erp_item/${room.idOf(item)}`, plansOfItem(of))).toMatchObject({ ok: true });
  for (const { item, supplier } of trusted) expect(await trust(room, item, supplier, true, 'qualityManager')).toMatchObject({ ok: true });
};

/** What waits and is held on every balance row, every inspection with its rows and every hold are the same here and in the second calculation. */
const same: Quality['same'] = async ({ room, documents }, model) => {
  const documentOf = new Map([...documents].map(([name, { id }]) => [id, name]));
  const sorted = (rows: Record<string, any>[]) => rows.sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : 1));
  const [inspected, held, checks] = [await room.rows('erp_inspection'), await room.rows('erp_hold'), sorted(await room.rows('erp_inspection_check'))];
  const places = (row: Record<string, any>) => ({ item: room.codeOf(row.item), warehouse: room.codeOf(row.warehouse), batch: room.codeOf(row.batch) });
  const sourceOf = (row: Record<string, any>) => (row.source_record == null ? null : { document: documentOf.get(row.source_record), line: row.source_line_number });
  const planName = new Map([...plans].map(([name, id]) => [id, name]));

  // The numbers of the two may differ: an inspection is found by what it came from and its quantity, and a hold by its inspection.
  const isNew = (names: Map<string, string>) => ({ id }: Record<string, any>) => ![...names.values()].includes(id);
  const unnamed = inspected.filter(isNew(inspections));
  const wanted = (one: { source: unknown; quantity: string; item: string; warehouse: string | null; batch: string | null }) =>
    JSON.stringify([one.source, one.item, one.warehouse, one.batch, Number(one.quantity)]);
  for (const id of model.quality.inspections().filter((name) => !inspections.has(name))) {
    const at = unnamed.findIndex((row) => JSON.stringify([sourceOf(row), ...Object.values(places(row)), Number(row.quantity)]) === wanted(model.quality.inspection(id)));
    expect(at, `${id} of the second calculation in the app: ${wanted(model.quality.inspection(id))}`).toBeGreaterThan(-1);
    inspections.set(id, unnamed.splice(at, 1)[0].id);
  }
  expect(unnamed.map(({ inspection_number }) => inspection_number), 'inspections that only the app has').toEqual([]);
  for (const id of model.quality.holds().filter((name) => !holds.has(name))) {
    const { inspection } = model.quality.hold(id);
    const own = held.filter(isNew(holds)).find((row) => row.inspection === (inspection === null ? null : inspections.get(inspection)));
    expect(own, `${id} of the second calculation in the app`).toBeDefined();
    holds.set(id, own!.id);
  }
  expect(held.filter(isNew(holds)).map(({ hold_number }) => hold_number), 'holds that only the app has').toEqual([]);

  const nameIn = (names: Map<string, string>, id: unknown) => (id == null ? null : [...names].find(([, own]) => own === id)![0]);
  const numbersOf = <Row extends object, Field extends keyof Row>(row: Row, ...fields: Field[]) => Object.fromEntries(fields.map((field) => [field, number(row[field])]));

  const stock = (await room.rows('erp_stock_balance')).map((row) => ({ ...places(row), onHand: Number(row.on_hand), waiting: Number(row.waiting ?? 0), held: Number(row.held ?? 0), usable: Number(row.usable_here) }));
  const inOrder = (rows: object[]) => rows.map((row) => JSON.stringify(row)).sort();
  // The second calculation has no row for goods that are gone.
  expect(inOrder(stock.filter(({ onHand, waiting, held: put }) => onHand || waiting || put))).toEqual(inOrder(model.inStock().map((row) => (
    { item: row.item, warehouse: row.warehouse, batch: row.batch, ...numbersOf(row, 'onHand', 'waiting', 'held', 'usable') }
  )).filter(({ onHand, waiting, held: put }: any) => onHand || waiting || put)));

  const inApp = Object.fromEntries(inspected.map((row) => [nameIn(inspections, row.id)!, {
    ...places(row), kind: row.kind === 'returned_by_customer' ? 'returned by a customer' : words(row.kind), source: sourceOf(row), partner: room.codeOf(row.supplier ?? row.customer),
    hold: nameIn(holds, row.hold), plan: planName.get(row.plan), status: words(row.status), inspector: nameOfPerson(row.inspector),
    startedAt: moment(row.started_at), finishedAt: moment(row.finished_at), sourceReversed: Boolean(row.source_reversed),
    quantity: Number(row.quantity), toLookAt: number(row.look_at_quantity), accepted: number(row.accepted_quantity), rejected: number(row.rejected_quantity), notOk: number(row.not_ok_quantity),
    rows: checks.filter(({ inspection }) => inspection === row.id).map((check, i) => ({
      row: i + 1, what: check.what, piece: check.piece ?? null, kind: words(check.kind), unit: check.unit ?? null, lowest: number(check.lowest), highest: number(check.highest),
      value: number(check.value), result: check.result === 'ok' ? 'OK' : check.result === 'not_ok' ? 'not OK' : words(check.result), note: check.note ?? null,
    })),
  }]));
  const inModel = Object.fromEntries(model.quality.inspections().map((id) => {
    const one = model.quality.inspection(id);
    const { item, warehouse, batch, kind, source, partner, hold, plan, status, inspector, startedAt, finishedAt, sourceReversed } = one;
    return [id, {
      item, warehouse, batch, kind, source, partner, hold, plan, status, inspector, startedAt, finishedAt, sourceReversed, ...numbersOf(one, 'quantity', 'toLookAt', 'accepted', 'rejected', 'notOk'),
      rows: one.rows.map((row) => ({
        row: row.row, what: row.what, piece: row.piece, kind: row.kind, unit: row.unit, ...numbersOf(row, 'lowest', 'highest', 'value'), result: row.result, note: row.note,
      })),
    }];
  }));
  expect(inApp).toEqual(inModel);

  expect(Object.fromEntries(held.map((row) => [nameIn(holds, row.id)!, {
    ...places(row), source: sourceOf(row), inspection: nameIn(inspections, row.inspection), reason: words(row.reason), what: row.what_is_wrong ?? '',
    responsible: nameOfPerson(row.responsible), status: words(row.status), quantity: Number(row.quantity), left: Number(row.left_quantity),
  }]))).toEqual(Object.fromEntries(model.quality.holds().map((id) => {
    const one = model.quality.hold(id);
    const { item, warehouse, batch, source, inspection, reason, what, responsible, status } = one;
    return [id, { item, warehouse, batch, source, inspection, reason, what, responsible, status, ...numbersOf(one, 'quantity', 'left') }];
  })));
  expect(brokenInQuality(qualityBooksOf(model as Model))).toEqual([]);
};

/** For `tellStories`: a story with inspections and with what `switches` leaves on of the rest. */
export const quality = (switches: Partial<Record<QualityKind, boolean>> = {}): Quality => ({ switches: { 'back from a hold': true, ...switches }, prepare, same });
