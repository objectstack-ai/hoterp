import { expect } from 'vitest';
import * as decide from '../../src/actions/decide-on-request.action';
import * as remove from '../../src/actions/delete-request.action';
import * as make from '../../src/actions/make-request.action';
import { OrderRequested } from '../../src/actions/order-requested.action';
import * as submit from '../../src/actions/submit-request.action';
import type { Answer } from '../kit/app';
import { refusedWith, type Acts, type Stage, type Trade } from '../movements/storyteller';
import type { Asker } from '../oracle/request-story';
import { answers, nameLater, NOT_THEIRS, orderActs, orderIdOf, orderLine, requestLine, requests, saveLines, trade, workOrders, writers } from '../orders/storyteller';

/** Who the people of the story are in the app. The second employee signs up in `prepare`. */
const TOKENS: Record<Asker, string> = { 'employee 1': 'employee', 'employee 2': 'employee 2', sales: 'sales', clerk: 'clerk', buyer: 'purchasing' };

const [REQUEST, LINE] = ['erp_purchase_request', 'erp_purchase_request_line'];
const codesOf = ({ refusals }: { refusals?: object }) => [...Object.keys(refusals!), ...NOT_THEIRS, 'RECORD_NOT_FOUND'];
const press = (stage: Stage, by: Asker, object: string, action: string, id: string | null, params: Record<string, unknown> = {}) =>
  stage.room.call(TOKENS[by] as 'employee', 'POST', `/actions/${object}/${action}${id ? `/${id}` : ''}`, { params });
const button = ({ name, objectName, refusals }: { name: string; objectName?: string; refusals?: object }) =>
  async ({ request, by }: { request: string; by: Asker }, stage: Stage) => refusedWith(await press(stage, by, objectName!, name, requests.get(request)!), codesOf({ refusals }));
/** The second calculation has then made none, and answers why. A supplier or a warehouse that is inactive both refuse. */
const nothing = ({ code, message }: Answer) => (code === 'NOTHING_TO_ORDER' && !/ is inactive\. Choose another/.test(message ?? '')) || code === 'NOTHING_TO_REQUEST';

/** The drafts that the button of this step named, but for those that it made, are those of the second calculation (rules 47 and 49). */
const said: Trade['said'] = async (step, { room }, expected) => {
  const answer = answers.get(step);
  if (!answer || answer.code?.startsWith('ORDER_IS_')) return;
  const { drafts = [], partly = [] } = expected as { drafts?: string[]; partly?: string[] };
  const { made: _, request: __, id: ___, ...rest } = (answer.data ?? {}) as Record<string, unknown>;
  // A line of a request is named with the number of the request, which is no draft.
  const named = (answer.ok ? JSON.stringify(rest) : (answer.message ?? '')).replace(/\bRQ-\d+ · /g, '').match(/\b(WO|RQ|PO)-\d+/g) ?? [];
  const numbers = new Map<string, string>();
  for (const [object, field] of [['erp_work_order', 'order_number'], [REQUEST, 'request_number'], ['erp_purchase_order', 'order_number']] as const)
    for (const row of await room.rows(object)) numbers.set(row.id, row[field]);
  const wanted = [...new Set([...drafts, ...partly])].map((name) => numbers.get(workOrders.get(name) ?? requests.get(name) ?? orderIdOf(name)));
  expect([...new Set(named)].sort(), `${step.do}: ${answer.message ?? named.join()}`).toEqual(wanted.sort());
};

/** Requests, their buttons, and what is ordered from them, as the steps of a random story. */
export const requestActs: Acts = {
  async 'save request'({ request: { id: name, lines: wanted }, by }, stage) {
    const { room, unitOf } = stage;
    const token = TOKENS[by] as 'employee';
    const lines = await Promise.all(wanted.map(async ({ line, item, description = null, quantity, unit, warehouse, neededBy = null, for: link }) => ({
      line,
      values: {
        item: item ? room.idOf(item) : null, description, quantity: Number(quantity), ...(unit ? { unit: unitOf(unit) } : {}), warehouse: warehouse ? room.idOf(warehouse) : null,
        needed_by: neededBy, ...(link ? { sales_order_line: await orderLine(stage, link) } : {}), // whoever reads no sales orders may not enter it, empty neither
      },
    })));
    const old = requests.get(name);
    if (old) {
      // Whoever writes requests may delete lines with a button only.
      const kept = new Set(lines.map(({ line }) => line));
      for (const { id, line_number } of await room.rows(LINE, { purchase_request: old })) {
        if (kept.has(line_number)) continue;
        const gone = await press(stage, by, LINE, remove.DeleteRequestLine.name, id);
        if (!gone.ok) return refusedWith(gone, codesOf(remove.DeleteRequestLine));
      }
      return saveLines(stage, token, LINE, 'purchase_request', old, null, lines);
    }
    const made = await room.call(token, 'POST', `/data/${REQUEST}`, {});
    if (!made.ok) return made;
    const id = (made.data.record ?? made.data).id as string;
    const saved = await saveLines(stage, token, LINE, 'purchase_request', id, null, lines);
    if (saved.ok) requests.set(name, id);
    else expect(await press(stage, by, REQUEST, remove.DeleteRequest.name, id)).toMatchObject({ ok: true });
    return saved;
  },
  async 'delete request'({ request, by }, stage) {
    const answer = await button(remove.DeleteRequest)({ request, by }, stage);
    if (answer.ok) requests.delete(request);
    return answer;
  },
  submit: button(submit.SubmitRequest),
  withdraw: button(submit.WithdrawRequest),
  'close request': button(decide.CloseRequest),
  reject: async ({ request, reason, by }, stage) => {
    const answer = await press(stage, by, REQUEST, decide.RejectRequest.name, requests.get(request)!, { reason });
    // The dialog asks for a reason before the action is called.
    return !answer.ok && reason === '' ? { ok: false } : refusedWith(answer, codesOf(decide.RejectRequest));
  },
  /** What the step leaves out stays, as the dialog has filled it in. */
  async 'set request line'({ line, item, warehouse, by }, stage) {
    const { room } = stage;
    const id = await requestLine(stage, line);
    const [now] = await room.rows(LINE, { id });
    const params = { item: item ? room.idOf(item) : now.item, warehouse: warehouse ? room.idOf(warehouse) : now.warehouse };
    return refusedWith(await press(stage, by, LINE, decide.SetRequestedItem.name, id, params), codesOf(decide.SetRequestedItem));
  },
  async 'order requested'(step, stage) {
    const { lines, as, supplier, warehouse, by } = step;
    const ids = await Promise.all(lines.map((line) => requestLine(stage, line)));
    const answer = await press(stage, by, LINE, OrderRequested.name, null, {
      _selectedIds: ids, ...(supplier ? { supplier: stage.room.idOf(supplier) } : {}), ...(warehouse ? { warehouse: stage.room.idOf(warehouse) } : {}),
    });
    answers.set(step, answer);
    if (answer.ok) nameLater(as, answer.data.made);
    return nothing(answer) ? { ok: true } : refusedWith(answer, codesOf(OrderRequested));
  },
  async 'request low'(step, stage) {
    const { levels, as, by } = step;
    const { room } = stage;
    const rows = await room.rows('erp_reorder_level');
    const ids = levels.map(({ item, warehouse }) => rows.find((row) => row.item === room.idOf(item) && row.warehouse === room.idOf(warehouse))!.id);
    const answer = await press(stage, by, 'erp_reorder_level', make.RequestLowStock.name, null, { _selectedIds: ids });
    answers.set(step, answer);
    if (answer.ok) requests.set(as, (await room.rows(REQUEST, { request_number: answer.data.made[0].request }))[0].id);
    return nothing(answer) ? { ok: true } : refusedWith(answer, codesOf(make.RequestLowStock));
  },
  async 'request missing'(step, stage) {
    const { order, as, by } = step;
    const answer = await press(stage, by, 'erp_sales_order', make.RequestMissing.name, orderIdOf(order));
    answers.set(step, answer);
    if (answer.ok) requests.set(as, answer.data.id);
    // Of an order that is not live the app says why nothing is missing.
    return nothing(answer) || answer.code?.startsWith('ORDER_IS_') ? { ok: true } : refusedWith(answer, codesOf(make.RequestMissing));
  },
  'save order for requests': ({ order, by }, stage) => orderActs['save order']!({ do: 'save order', order, by: TOKENS[by] as 'purchasing' }, stage),
};

const signUp = async (room: Stage['room']) => {
  const tokens = room.tokens as Record<string, string>;
  tokens['employee 2'] ??= await room.stack.signUp('employee2@example.com');
  for (const [name, token] of Object.entries(TOKENS)) {
    const [user] = await room.rows('sys_user', { email: `${token.toLowerCase().replaceAll(' ', '')}@example.com` });
    writers.set(user.id, name);
  }
};

/** For `tellStories`: a story with orders and requests. */
export const requesting = (switches: Trade['switches'] = {}): Trade => {
  const orders = trade(switches);
  return {
    ...orders, requests: true, said,
    prepare: async (room, places, unitOf) => {
      await signUp(room);
      await orders.prepare(room, places, unitOf);
    },
  };
};
