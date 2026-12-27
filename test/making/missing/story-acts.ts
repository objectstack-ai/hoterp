import { expect } from 'vitest';
import { MakeLowStock, MakeMissing, MakeMissingMaterials } from '../../../src/actions/make-missing.action';
import { RequestMissingMaterials } from '../../../src/actions/make-request.action';
import { DeleteRequest } from '../../../src/actions/delete-request.action';
import { SubmitRequest, WithdrawRequest } from '../../../src/actions/submit-request.action';
import type { Role } from '../../fixtures/stock-company';
import { refusedWith, type Stage, type Trade } from '../../movements/storyteller';
import { PLANNER, type MakingStep } from '../../oracle/making-story';
import type { Model } from '../../oracle/model';
import { goodsActs } from '../../orders/goods/story-acts';
import { returnActs } from '../../orders/returns/story-acts';
import { orderActs, orderIdOf, requests, workOrders, writers } from '../../orders/storyteller';
import { requestActs, requesting } from '../../requests/story-acts';
import { BY, tellMakingStories, type Did, type MakesMissing } from '../issues/storyteller';

const press = async ({ room }: Stage, { name, objectName, refusals }: { name: string; objectName?: string; refusals?: object }, id: string | null, by: Role, params = {}): Promise<Did> => {
  const answer = await room.call(by, 'POST', `/actions/${objectName}/${name}${id ? `/${id}` : ''}`, { params });
  // Where the second calculation makes nothing, the app says why.
  if (/^NOTHING_TO_|^ORDER_IS_/.test(answer.code ?? '')) return { ok: true, answer };
  return { ...refusedWith(answer, [...Object.keys(refusals!), 'PERMISSION_DENIED']), answer };
};
/** The drafts that a button has made are called `as-1`, `as-2` and so on. */
const named = async ({ room }: Stage, as: string, did: Did) => {
  for (const [i, { order }] of (did.answer!.data?.made ?? []).entries()) workOrders.set(`${as}-${i + 1}`, (await room.rows('erp_work_order', { order_number: order }))[0].id);
  return did;
};
const button = (action: Parameters<typeof press>[1]) => async ({ request }: { request: string }, stage: Stage) => {
  const did = await press(stage, action, requests.get(request)!, 'production');
  if (did.ok && action === DeleteRequest) requests.delete(request);
  return did;
};

const acts: MakesMissing['acts'] = {
  async 'save level'({ level: { item, warehouse, minimum, target }, by }, { room }) {
    const place = { item: room.idOf(item), warehouse: room.idOf(warehouse) };
    const [old] = await room.rows('erp_reorder_level', place);
    const answer = await room.call(BY[by], old ? 'PATCH' : 'POST', `/data/erp_reorder_level${old ? `/${old.id}` : ''}`, { ...place, minimum: Number(minimum), target: Number(target) });
    return { ok: answer.ok, answer };
  },
  async 'make low'({ levels, as, by }, stage) {
    const there = await stage.room.rows('erp_reorder_level');
    const ids = levels.map(({ item, warehouse }) => there.find((row) => row.item === stage.room.idOf(item) && row.warehouse === stage.room.idOf(warehouse))!.id);
    return named(stage, as, await press(stage, MakeLowStock, null, BY[by], { _selectedIds: ids }));
  },
  async 'make missing'({ order, as, by }, stage) {
    const work = workOrders.get(order);
    return named(stage, as, await press(stage, work ? MakeMissingMaterials : MakeMissing, work ?? orderIdOf(order), BY[by]));
  },
  async 'request materials'({ order, as, by }, stage) {
    const did = await press(stage, RequestMissingMaterials, workOrders.get(order)!, BY[by]);
    if (did.answer!.ok) requests.set(as, did.answer!.data.id);
    return did;
  },
  'submit materials request': button(SubmitRequest),
  'withdraw materials request': button(WithdrawRequest),
  'delete materials request': button(DeleteRequest),
};

/** What changes what is projected. */
const LEVELS_AFTER = ['save level', 'make low', 'make missing', 'release work order', 'finish', 'cancel work order', 'post report', 'report work', 'post material issue', 'reverse made'];
const listed = (names: string | undefined) => (names ? names.split(', ') : []);
/** What a button says about what it leaves alone. */
const sameAnswer = async (step: MakingStep, { room }: Stage, { answer }: Did, expected: { drafts?: string[]; partly?: string[]; left?: { item: string; why: string }[]; canBeMade?: { item: string }[] }) => {
  const { ok, message = '', data } = answer!;
  const idOf = (name: string) => workOrders.get(name) ?? requests.get(name) ?? orderIdOf(name);
  if (step.do === 'request materials') return expect(listed(data?.can_be_made)).toEqual([...new Set((expected.canBeMade ?? []).map(({ item }) => item))].sort());
  // An order that is not live is refused, and the second calculation makes nothing.
  if (/^ORDER_IS_/.test(answer!.code ?? '')) return;
  const numbers = new Map<string, string>();
  for (const [object, field] of [['erp_work_order', 'order_number'], ['erp_purchase_request', 'request_number'], ['erp_purchase_order', 'order_number']] as const)
    for (const row of await room.rows(object)) numbers.set(row.id, row[field]);
  const own = step.do === 'make missing' ? numbers.get(workOrders.get(step.order) ?? '') : undefined;
  const text = ok ? JSON.stringify([data.drafts, data.on_drafts]) : message;
  expect([...new Set(text.match(/\b(WO|RQ|PO)-\d+/g))].filter((number) => number !== own).sort(), message).toEqual((expected.drafts ?? []).map((name) => numbers.get(idOf(name))).sort());
  // Rule 47: every draft that asks for a part of what was missing.
  if (ok) expect([...new Set((JSON.stringify(data.partly) ?? '').match(/\b(WO|RQ|PO)-\d+/g))].filter((number) => number !== own).sort()).toEqual((expected.partly ?? []).map((name) => numbers.get(idOf(name))).sort());
  const bought = (expected.left ?? []).filter(({ why }) => why === 'no active bill').map(({ item }) => item);
  const said = ok ? `${data.bought ?? ''} ${data.no_bill ?? ''}` : message.split('\n').find((line) => line.startsWith('No bill of materials')) ?? '';
  // Where nothing was made because no bill is active, the app does not say which drafts ask for a part, and the second calculation does.
  if (!ok && bought.length === 0) expect(expected.partly ?? [], message).toEqual([]);
  for (const { code } of await room.rows('erp_item')) expect(new RegExp(`\\b${code}\\b`).test(said), `${code}: ${said}`).toBe(bought.includes(code));
};
/** The hourly check finds the same usable and projected quantities, and suggests the same. */
export const sameLevels = async ({ room }: Stage, model: Model) => {
  const { kernel } = room.stack;
  await kernel.getService<any>('job').trigger('erp_check_reorder_levels');
  model.checkLevels();
  const number = (value: unknown) => (value == null ? null : Number(value));
  const byPlace = (a: { place: string }, b: { place: string }) => (a.place < b.place ? -1 : 1);
  expect((await room.rows('erp_reorder_level')).map((row) => ({
    place: `${room.codeOf(row.item)} ${room.codeOf(row.warehouse)}`, usable: number(row.usable_quantity), projected: number(row.projected_quantity), low: Boolean(row.is_low), suggested: number(row.suggested_quantity),
  })).sort(byPlace)).toEqual(model.levels().map(({ item, warehouse, usable, projected, low, suggested }) => (
    { place: `${item} ${warehouse}`, usable: number(usable), projected: number(projected), low, suggested: number(suggested) })).sort(byPlace));
};

/** For `tellMakingStories`: *Make*, *Make What Is Missing* and *Request What Is Missing* on a work order, and *Projected*. */
export const makingMissing = (): MakesMissing => {
  process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it
  return {
    acts,
    async same(step, stage, did, expected, model) {
      if (LEVELS_AFTER.includes(step.do)) await sameLevels(stage, model);
      if (step.do === 'make low' || step.do === 'make missing' || step.do === 'request materials') {
        if (expected.ok) await sameAnswer(step, stage, did, expected as never);
      }
    },
  };
};
/** The requests of the story's `PLANNER` are those of Production. */
const plannerWrites = async (room: Stage['room']) => {
  writers.set((await room.rows('sys_user', { email: 'production@example.com' }))[0].id, PLANNER);
};

const { 'share out': _, ...tradeActs } = { ...orderActs, ...goodsActs, ...returnActs, ...requestActs };
/** Sales, purchases, requests and production together, with *Make* and *Make What Is Missing*. Each takes about four minutes, so a seed has a file of its own. */
export const tellStoriesOfWhatIsMissing = (seeds: number[], more: Pick<Trade, 'halfPieces'> = {}) => {
  const trade = requesting();
  tellMakingStories('Random work orders for what is missing and what is low agree with the second calculation', {
    making: ['issues', 'material returns', 'reports', 'report anyway'], acts: tradeActs, makeMissing: makingMissing(), seeds, length: 250,
    trade: {
      ...trade, ...more,
      prepare: async (room, ...others) => {
        await trade.prepare(room, ...others);
        await plannerWrites(room);
      },
    },
  });
};
