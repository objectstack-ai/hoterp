import { expect } from 'vitest';
import { PostCount } from '../../src/actions/post-count.action';
import { FillInConversion } from '../../src/actions/conversions.action';
import { FillInMovement } from '../../src/actions/fill-in-batches.action';
import { HoldGoods } from '../../src/actions/held-goods.action';
import { InspectGoods } from '../../src/actions/inspections.action';
import { MoveHeldGoods, MoveInspectedGoods } from '../../src/actions/move-goods.action';
import { PutAway } from '../../src/actions/put-away.action';
import type { Role } from '../fixtures/stock-company';
import { conversionActsWith, expectSameConversions } from '../conversions/story-acts';
import { countroom } from '../counts/countroom';
import { ACTS, refusedWith, type Acts, type Stage } from '../movements/storyteller';
import type { Model, Shelf } from '../oracle/model';
import type { ShelfStep } from '../oracle/shelves-story';
import { reverse } from '../reverse/reversing';
import { saveLines } from '../orders/storyteller';
import { holdActs } from '../quality/held-story-acts';
import { holdIdOf, holdNameOf, inspectionActs, inspectionIdOf, inspectionNameOf, planIdOf, ROLES } from '../quality/story-acts';

type Row = Record<string, any>;
type Did = Promise<{ ok: boolean; again?: string; message?: string }>;
type ShelfActs = { [Does in ShelfStep['do']]: (step: Extract<ShelfStep, { do: Does }>, stage: Stage) => Did };

/** The shelves of the story that is told now: their ids in the app by what the story calls them. Their codes change. */
const shelves = new Map<string, string>();
export const forgetShelves = () => shelves.clear();
const shelfIdOf = (name: string | null | undefined) => (name == null ? null : (shelves.get(name) ?? expect.fail(`The story has no shelf ${name}`)));
const nameOfShelf = (id: unknown) => (id == null ? null : ([...shelves].find(([, own]) => own === id)?.[0] ?? expect.fail(`A shelf that the story does not have: ${id}`)));
/** As a step names it: what is not given is not sent. */
const given = (field: string, name: string | null | undefined) => (name === undefined ? {} : { [field]: shelfIdOf(name) });

const BY: Record<string, Role> = { clerk: 'clerk', manager: 'manager', 'master data': 'masterData', production: 'production', inspector: 'inspector', 'quality manager': 'qualityManager' };
const REFUSED = ['PERMISSION_DENIED', 'NOT_ALLOWED', 'VALIDATION_ERROR'];
const codes = ({ refusals }: { refusals?: object }) => [...Object.keys(refusals!), ...REFUSED];

const balanceOf = async ({ room }: Stage, { item, warehouse, batch, shelf }: { item: string; warehouse: string; batch?: string | null; shelf?: string | null }) => {
  const found = await room.rows('erp_stock_balance', { item: room.idOf(item), warehouse: room.idOf(warehouse) });
  const own = found.find((row) => (row.batch ?? null) === (batch ? room.idOf(batch) : null) && (row.shelf ?? null) === shelfIdOf(shelf));
  return own?.id as string | undefined;
};

const shelfActs: ShelfActs = {
  async 'save shelf'({ shelf: { id: name, warehouse, code, standsIn, walk, active, name: called }, by }, { room }) {
    const old = shelves.get(name);
    const values = {
      ...(old ? {} : { warehouse: room.idOf(warehouse) }), ...(old && code === undefined ? {} : { code: code ?? name }), ...given('stands_in', standsIn),
      ...(walk === undefined ? {} : { walk_number: walk }), ...(active === undefined ? {} : { active }), ...(called === undefined ? {} : { name: called }),
    };
    const answer = await room.call(BY[by], old ? 'PATCH' : 'POST', `/data/erp_shelf${old ? `/${old}` : ''}`, values);
    if (answer.ok && !old) shelves.set(name, (answer.data.record ?? answer.data).id);
    return answer;
  },
  async 'delete shelf'({ shelf, by }, { room }) {
    const answer = await room.call(BY[by], 'DELETE', `/data/erp_shelf/${shelfIdOf(shelf)}`);
    if (answer.ok) shelves.delete(shelf);
    return answer;
  },
  async 'set usual shelf'({ item, warehouse, shelf, by }, { room }) {
    const [old] = await room.rows('erp_usual_shelf', { item: room.idOf(item), warehouse: room.idOf(warehouse) });
    if (shelf === null) return old ? room.call(BY[by], 'DELETE', `/data/erp_usual_shelf/${old.id}`) : { ok: true };
    if (old) return room.call(BY[by], 'PATCH', `/data/erp_usual_shelf/${old.id}`, { shelf: shelfIdOf(shelf) });
    return room.call(BY[by], 'POST', '/data/erp_usual_shelf', { item: room.idOf(item), warehouse: room.idOf(warehouse), shelf: shelfIdOf(shelf) });
  },
  async move({ id, shelf, by }, { room }) {
    const isHold = id.startsWith('HG-');
    const [object, button, record] = isHold ? ['erp_hold', MoveHeldGoods, holdIdOf(id)] as const : ['erp_inspection', MoveInspectedGoods, inspectionIdOf(id)] as const;
    return refusedWith(await room.call(BY[by], 'POST', `/actions/${object}/${button.name}/${record}`, { params: { shelf: shelfIdOf(shelf) } }), codes(button));
  },
  async 'put away'({ rows, as, by }, stage) {
    const ids = (await Promise.all(rows.map((row) => balanceOf(stage, row)))).filter(Boolean);
    if (!ids.length) return { ok: true };
    const stock = new Map((await stage.room.rows('erp_stock_balance')).map((row) => [row.id, row]));
    const ticked = ids.map((id) => stock.get(id!)!).filter((row) => Number(row.usable_here) > 0).map((row) => stage.room.codeOf(row.warehouse));
    const answer = await stage.room.call(BY[by], 'POST', `/actions/erp_stock_balance/${PutAway.name}`, { params: { _selectedIds: ids } });
    // The app makes the drafts in the order of the warehouses' codes, the second calculation in the order in which they were ticked: the design does not say.
    if (answer.ok)
      for (const [i, { transfer }] of (answer.data.made as Row[]).sort((a, b) => ticked.indexOf(a.warehouse) - ticked.indexOf(b.warehouse)).entries())
        stage.documents.set(`${as}-${i + 1}`, { id: (await stage.room.rows('erp_stock_movement', { movement_number: transfer }))[0].id, whole: true });
    // The second calculation makes no draft where nothing is left to put away, and the app says so.
    return answer.code === 'NOTHING_TO_PUT_AWAY' ? { ok: true } : refusedWith(answer, codes(PutAway));
  },
};

/** The steps of stages 1 to 6 where they name a shelf. */
const placed: Acts = {
  /** Head and lines are saved together or not at all, as the form does. */
  async save({ movement: { id: name, type, reason, date, from, to, note, lines }, by }, stage) {
    const { room, documents, unitOf } = stage;
    const old = documents.get(name)?.id;
    const head = { movement_date: date, from_warehouse: from ? room.idOf(from) : null, to_warehouse: to ? room.idOf(to) : null };
    const draft = old ?? ((await room.create(by, 'erp_stock_movement', { movement_type: type, ...(reason ? { reason: reason.replaceAll(' ', '_') } : {}), ...(note ? { note } : {}), ...head })).id as string);
    // A line that is changed to another item keeps its unit unless one is sent.
    const baseOf = new Map((await room.rows('erp_item')).map(({ code, base_unit }) => [code, base_unit]));
    const answer = await saveLines(stage, by, 'erp_stock_movement_line', 'stock_movement', draft, old ? head : null, lines.map(({ line, item, batch, quantity, unit, shelf, toShelf }) => ({
      line, values: { item: room.idOf(item), batch: batch ? room.idOf(batch) : null, quantity: Number(quantity), unit: unit ? unitOf(unit) : baseOf.get(item), ...given('shelf', shelf), ...given('to_shelf', toShelf) },
    })));
    if (answer.ok) documents.set(name, { id: draft, whole: true });
    else if (!old) expect(await room.call('manager', 'DELETE', `/data/erp_stock_movement/${draft}`)).toMatchObject({ ok: true });
    return answer;
  },
  post: ACTS.post,
  'fill batches': async ({ movement, by }, { room, documents }) =>
    refusedWith(await room.call(by, 'POST', `/actions/erp_stock_movement/${FillInMovement.name}/${documents.get(movement)!.id}`, { params: {} }), codes(FillInMovement)),
  async 'start count'({ count, warehouse, group, countedAt, countedAfter, shelf, by }, { room, documents, moments }) {
    const counted_at = countedAfter === undefined ? countedAt : new Date(moments[countedAfter]).toISOString();
    const { id } = await countroom(room).startCount(warehouse, { ...(group ? { item_group: room.idOf(group) } : {}), ...given('shelf', shelf), counted_at }, by);
    documents.set(count, { id, whole: true });
    return { ok: true };
  },
  async enter({ count, item, batch, shelf, quantity, by }, { room, documents }) {
    const { linesOf, addLine, editLine } = countroom(room);
    const id = documents.get(count)!.id;
    const place = { item: room.idOf(item), batch: batch === null ? null : room.idOf(batch) };
    const line = (await linesOf(id)).find((one) => one.item === place.item && one.batch === place.batch && (one.shelf ?? null) === shelfIdOf(shelf));
    const counted_quantity = quantity === null ? null : Number(quantity);
    return line ? editLine(line.id, { counted_quantity }, by) : addLine(id, { ...place, ...given('shelf', shelf), counted_quantity }, by);
  },
  'post count': async ({ count, by }, { room, documents }) => refusedWith(await countroom(room).postCount(documents.get(count)!.id, by), codes(PostCount)),
  'hold goods': async ({ goods, reason, by }, stage) => refusedWith(
    await stage.room.call(ROLES[by], 'POST', `/actions/erp_stock_balance/${HoldGoods.name}/${await balanceOf(stage, goods)}`, { params: { quantity: Number(goods.quantity), reason: reason.replaceAll(' ', '_') } }), codes(HoldGoods)),
  'inspect goods': async ({ goods, plan, by }, stage) => refusedWith(
    await stage.room.call(ROLES[by], 'POST', `/actions/erp_stock_balance/${InspectGoods.name}/${await balanceOf(stage, goods)}`, { params: { quantity: Number(goods.quantity), plan: planIdOf(plan) } }), codes(InspectGoods)),
};
/**
 * What is left out of a story: steps about what is not there, such as a row on hand, a hold, a shelf, or a document that was refused when it was saved. And a usual shelf that is no lowest and active one counts as none in both (rule 386), but the app refuses it when it is chosen.
 */
export const leftOut = (step: Row & { do: string }, { documents }: Stage, model: Model) => {
  // A shelf that was refused when it was saved. `sameOnShelves` has seen that both sides have the same shelves.
  const named = [step.standsIn, step.shelf?.standsIn, step.shelf, step.goods?.shelf, ...[...(step.movement?.lines ?? []), ...(step.conversion?.lines ?? [])].flatMap((line: Row) => [line.shelf, line.toShelf])];
  if (named.some((name) => typeof name === 'string' && !shelves.has(name))) return true;
  if (['post', 'reverse', 'fill batches'].includes(step.do)) return !documents.has(step.movement);
  if (step.do.endsWith(' conversion') && step.do !== 'save conversion') return !documents.has(step.conversion);
  if (['load stock', 'enter', 'post count'].includes(step.do)) return !documents.has(step.count);
  if (step.do === 'hold goods' || step.do === 'inspect goods') return !model.inStock().some((row) => (['item', 'warehouse', 'batch', 'shelf'] as const).every((field) => (row[field as 'item'] ?? null) === (step.goods[field] ?? null)));
  if (typeof step.hold === 'string') return holdIdOf(step.hold) === undefined;
  if (step.do === 'move') return (step.id.startsWith('HG-') ? holdIdOf(step.id) : inspectionIdOf(step.id)) === undefined;
  if (step.do.endsWith(' inspection')) return inspectionIdOf(step.inspection) === undefined;
  if (step.do === 'set usual shelf' && step.shelf) {
    const all = model.shelves.all(step.warehouse) as unknown as Row[];
    return all.some(({ standsIn }) => standsIn === step.shelf) || !all.find(({ id }) => id === step.shelf)?.active;
  }
  return false;
};
export const shelfStoryActs = { ...inspectionActs, ...holdActs, ...placed, ...conversionActsWith({ placed: ({ shelf }) => given('shelf', shelf), fill: FillInConversion }), reverse, ...shelfActs } as unknown as Acts;

const number = (value: unknown) => (value == null ? null : Number(value));
const moment = (value: unknown) => (value == null ? null : Date.parse(String(value)));
const inOrder = (rows: object[]) => rows.map((row) => JSON.stringify(row)).sort();

/** After every step: the shelves, what lies on each, what waits and is held there, every ledger row, every draft and every counting are the same here and in the second calculation. */
export const sameOnShelves = async (stage: Stage, model: Model) => {
  const { room, documents } = stage;
  // First of all, because it gives the batches that conversions made the names that they have in the story.
  await expectSameConversions(stage, model);
  const places = (row: Row) => ({ item: room.codeOf(row.item), warehouse: room.codeOf(row.warehouse), batch: room.codeOf(row.batch), shelf: nameOfShelf(row.shelf) });
  const there = (row: { item: string; warehouse: string | null; batch?: string | null; shelf?: string | null }) => ({ item: row.item, warehouse: row.warehouse, batch: row.batch ?? null, shelf: row.shelf ?? null });
  const documentOf = new Map([...documents].map(([name, { id }]) => [id, name]));

  const inApp = await room.rows('erp_shelf');
  const byPlace = inApp.filter(({ warehouse }) => room.codeOf(warehouse) === 'WH1').sort((a, b) => (a.place < b.place ? -1 : 1));
  const facts = (shelf: Row) => ({ id: shelf.id, code: shelf.code, standsIn: shelf.standsIn ?? null, walk: shelf.walk ?? null, active: shelf.active, used: shelf.used });
  // In walking order.
  expect(byPlace.map((row) => ({ id: nameOfShelf(row.id), code: row.code, standsIn: nameOfShelf(row.stands_in), walk: number(row.walk_number), active: Boolean(row.active), used: Boolean(row.used) })))
    .toEqual((model.shelves.all('WH1') as unknown as (Shelf & Row)[]).map(facts));
  expect(inOrder((await room.rows('erp_usual_shelf')).map((row) => [room.codeOf(row.item), room.codeOf(row.warehouse), nameOfShelf(row.shelf)])))
    .toEqual(inOrder(model.shelves.usual().map(({ item, warehouse, shelf }) => [item, warehouse, shelf])));

  const numbers = (onHand: unknown, waiting: unknown, held: unknown, usable: unknown) => [onHand, waiting ?? 0, held ?? 0, usable].map(Number);
  expect(inOrder((await room.rows('erp_stock_balance')).filter(({ on_hand }) => Number(on_hand)).map((row) => ({ ...places(row), numbers: numbers(row.on_hand, row.waiting, row.held, row.usable_here) }))))
    .toEqual(inOrder(model.inStock().filter(({ onHand }) => Number(onHand)).map((row) => ({ ...there(row), numbers: numbers(row.onHand, row.waiting, row.held, row.usable) }))));

  const inspections = await room.rows('erp_inspection');
  const holds = await room.rows('erp_hold');
  expect(Object.fromEntries(inspections.filter(({ warehouse }) => warehouse).map((row) => [inspectionNameOf(row.id), nameOfShelf(row.shelf)])))
    .toEqual(Object.fromEntries(model.quality.inspections().map((id) => [id, model.quality.inspection(id)] as const).filter(([, { warehouse }]) => warehouse).map(([id, one]) => [id, (one as { shelf?: string | null }).shelf ?? null])));
  // A hold of which nothing is left names none (rule 389).
  expect(Object.fromEntries(holds.filter(({ status }) => status === 'open').map((row) => [holdNameOf(row.id), nameOfShelf(row.shelf)])))
    .toEqual(Object.fromEntries(model.quality.holds().map((id) => [id, model.quality.hold(id)] as const).filter(([, { status }]) => status === 'open').map(([id, one]) => [id, (one as { shelf?: string | null }).shelf ?? null])));

  const named = new Map([...inspections.map(({ id }) => [id, inspectionNameOf(id)] as const), ...holds.map(({ id }) => [id, holdNameOf(id)] as const), ...documentOf]);
  expect(inOrder((await room.rows('erp_stock_ledger')).map((row) => ({ document: named.get(row.source_record), ...places(row), quantity: Number(row.quantity), date: String(row.ledger_date).slice(0, 10), reason: row.reason.replaceAll('_', ' ') }))))
    .toEqual(inOrder(model.ledger().map((row) => ({ document: row.document, ...there(row), quantity: Number(row.quantity), date: row.date, reason: row.reason }))));

  const linesOf = new Map<string, Row[]>();
  for (const line of (await room.rows('erp_stock_movement_line')).sort((a, b) => a.line_number - b.line_number)) linesOf.set(line.stock_movement, [...(linesOf.get(line.stock_movement) ?? []), line]);
  // A line that names a hold has no shelf of its own (rule 389).
  const lines: [Row, Row] = [{}, {}];
  const drafts = new Set((await room.rows('erp_stock_movement')).map(({ id }) => id));
  for (const [name, { id }] of documents) {
    // Pieces at an operation are scrapped without a document.
    if (!drafts.has(id)) continue;
    const movement = model.movement(name);
    lines[0][name] = (linesOf.get(id) ?? []).map((line) => [room.codeOf(line.item), room.codeOf(line.batch), Number(line.quantity), line.hold ? 'of its hold' : nameOfShelf(line.shelf), nameOfShelf(line.to_shelf)]);
    lines[1][name] = movement.lines.map((line) => [line.item, line.batch ?? null, Number(line.quantity), line.hold ? 'of its hold' : line.shelf ?? null, line.toShelf ?? null]);
  }
  const ofConversions = await room.rows('erp_conversion_line');
  for (const name of model.converting.all()) {
    lines[0][name] = ofConversions.filter(({ conversion }) => conversion === documents.get(name)!.id).sort((a, b) => a.line_number - b.line_number).map((line) => [line.line_number, nameOfShelf(line.shelf)]);
    lines[1][name] = model.converting.conversion(name)!.lines.map((line) => [line.line, (line as { shelf?: string | null }).shelf ?? null]);
  }
  expect(lines[0]).toEqual(lines[1]);

  const counted = (await room.rows('erp_stock_balance')).filter(({ last_stocktake, count_again_since }) => last_stocktake != null || count_again_since != null);
  expect(inOrder(counted.map((row) => ({ ...places(row), countedAt: moment(row.last_counted_at) ?? 0, againSince: moment(row.count_again_since) }))))
    .toEqual(inOrder(model.countings().map((one) => ({ ...there(one), countedAt: one.countedAt, againSince: one.againSince }))));
};
