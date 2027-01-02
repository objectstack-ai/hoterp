import { setTimeout as wait } from 'node:timers/promises';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { runApprovalRoom } from '../approvals/approval-room';
import type { Role } from '../fixtures/stock-company';
import { User } from '../kit/app';
import { blankets } from '../orders/blanket/acts';
import type { Orderroom } from '../orders/orderroom';
import { askOverMcp } from '../reverse/reversing';

/** Part 7C of docs/stages/07/design.md, *Order of writes*: what several people do at once with an order that needs an approval, and a server that stops in between. */
let room: Awaited<ReturnType<typeof runApprovalRoom>>;
beforeAll(async () => {
  room = await runApprovalRoom();
  for (const name of ['BOSS', 'CHIEF']) await room.person(name, []);
  for (const name of ['ANNA', 'BEN']) await room.person(name, ['erp_purchasing'], false);
  expect(await room.rule('purchase_order', { above: 100, approvers: ['BOSS', 'CHIEF'] })).toMatchObject({ ok: true });
});
afterAll(() => room?.close());
afterEach(() => room.approvalsAreInStep());

const buy = () => room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 20, price: 100 }] }, 'ANNA' as Role);
const confirm = (id: string, by = 'ANNA') => room.pressed('purchase_order', id, by);
const order = (id: string) => room.head('purchase_order', id);

it('is asked about once, answered once and confirmed once', async () => {
  for (let round = 0; round < 5; round++) {
    const { id } = await buy();
    expect((await Promise.all([confirm(id), confirm(id, 'BEN'), confirm(id)])).sort()).toEqual(['WAITS_FOR_APPROVAL', 'WAITS_FOR_APPROVAL', 'asks BOSS, CHIEF']);
    const [request] = await room.requests('purchase_order', id);
    const answers = await Promise.all([
      room.call('BOSS' as Role, 'POST', `/approvals/requests/${request.id}/approve`, {}), room.call('CHIEF' as Role, 'POST', `/approvals/requests/${request.id}/reject`, { comment: 'no' }),
    ]);
    expect(answers.filter(({ ok }) => ok)).toHaveLength(1);
    const approved = answers[0].ok;
    expect(await order(id)).toMatchObject(approved ? { approval: 'approved', approved_by: room.personId('BOSS'), to_go_on: true } : { approval: 'rejected', approved_by: null, to_go_on: false });
    const again = (await Promise.all([confirm(id), confirm(id, 'BEN')])).sort();
    expect(again).toEqual(approved ? ['ORDER_ALREADY_CONFIRMED', 'went on'] : ['WAITS_FOR_APPROVAL', 'asks BOSS, CHIEF']);
    const { status, revision } = await order(id);
    if (approved) expect([status, Number(revision)]).toEqual(['confirmed', 1]);
  }
});

it('of several people who save the same active row of Approvals at once one is saved, and the others read why not', async () => {
  for (let round = 1; round <= 4; round++) {
    const saves = await Promise.all([1, 2, 3, 4].map(() => room.rule('sales_order', { above: round, approvers: ['BOSS'] })));
    expect(saves.map(({ ok, code }) => (ok ? 'saved' : code)).sort()).toEqual(['APPROVAL_ROW_TAKEN', 'APPROVAL_ROW_TAKEN', 'APPROVAL_ROW_TAKEN', 'saved']);
    expect(await room.rows('erp_approval_rule', { kind: 'sales_order', above: round })).toHaveLength(1);
  }
});

it('of two approved orders that want the same pieces of a blanket order one goes on', async () => {
  const { blanket, typed, state, didBlanket } = blankets(room as unknown as Orderroom);
  for (let round = 0; round < 5; round++) {
    const from = await blanket('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 100, price: 90 }] });
    const orders = [];
    for (let i = 0; i < 2; i++) {
      const { id, lines } = await typed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 60 }] });
      expect((await room.rows('erp_purchase_order_line', { id: lines[0] }))[0].blanket_order_line).toBe(from.lines[0]);
      expect(await confirm(id)).toBe('asks BOSS, CHIEF');
      await room.approve('purchase_order', id);
      orders.push(id);
    }
    expect((await Promise.all([confirm(orders[0]), confirm(orders[1], 'BEN')])).sort()).toEqual(['BLANKET_NOT_ENOUGH', 'went on']);
    expect((await Promise.all(orders.map(order))).map(({ status, approval }) => [status, approval]).sort()).toEqual([['confirmed', 'approved'], ['draft', 'approved']]);
    expect(await state('purchase', from)).toEqual({ agreed: 100, taken: 60, left: 40 });
    await didBlanket('purchase', 'close', from);
  }
});

it('an assistant of somebody who sees no prices finds none, and one of an approver does', async () => {
  await room.person('CARL', ['erp_stock_clerk'], false);
  const { id } = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 20, price: 77.77 }] }, 'ANNA' as Role);
  expect(await confirm(id)).toBe('asks BOSS, CHIEF');
  const found = async (by: string) => {
    const user = (room.users as Record<string, User>)[by]!;
    const answers = [];
    for (const [objectName, where] of [['erp_purchase_order', { id }], ['erp_purchase_order_line', { purchase_order: id }], ['sys_approval_request', { record_id: id }]] as const)
      answers.push(await askOverMcp(room.app.origin, user, 'query_records', { objectName, where }));
    expect(answers[0]).toContain('PO-');
    return answers.map((answer) => /77\.77|1555\.4/.test(answer));
  };
  expect(await found('CARL')).toEqual([false, false, false]);
  expect((await found('BOSS')).slice(0, 2)).toEqual([true, true]);
});

it('a change in the moment of the press is in what is asked for, or refused', async () => {
  for (let pause = 0; pause < 160; pause += 20) {
    const { id, lines } = await buy();
    const [asked, changed] = await Promise.all([confirm(id), wait(pause).then(() => room.call('ANNA' as Role, 'PATCH', `/data/erp_purchase_order_line/${lines[0]}`, { quantity: 30 }))]);
    const { approval, asked_version } = await order(id);
    const quantity = Number((await room.rows('erp_purchase_order_line', { id: lines[0] }))[0].quantity);
    expect(quantity).toBe(changed.ok ? 30 : 20);
    if (asked === 'DRAFT_JUST_CHANGED') expect(approval).toBeNull();
    else expect([asked, approval, asked_version.lines[0][2]]).toEqual(['asks BOSS, CHIEF', 'pending', quantity]);
  }
});

it('a server that stops before anybody is asked leaves nothing that nobody can move', async () => {
  const { email, password } = (room.users as Record<string, User>).ANNA!;
  const { token } = (await (room.users as Record<string, User>).ANNA!.call('POST', '/auth/sign-in/email', { email, password })).data;
  const { id } = await buy();
  const other = await room.app.startAnother();
  const press = new User(other, email, password, token).action('erp_purchase_order', 'erp_confirm_purchase_order', {}, id).catch(() => 'gone');
  for (const until = Date.now() + 20_000; !(await order(id)).approval && Date.now() < until; );
  await room.app.kill(other);
  await press;
  expect(await order(id)).toMatchObject({ status: 'draft', approval: 'pending' });
  // The request can have been opened in that moment. Then somebody is asked, and there is nothing to put right.
  if (!(await room.requests('purchase_order', id)).length) {
    expect(await confirm(id)).toBe('WAITS_FOR_APPROVAL'); // the request opens a moment after the order says that it waits
    await wait(11_000);
    expect(await confirm(id, 'BEN')).toBe('asks BOSS, CHIEF');
  }
  await room.approve('purchase_order', id);
  expect(await confirm(id)).toBe('went on');
});
