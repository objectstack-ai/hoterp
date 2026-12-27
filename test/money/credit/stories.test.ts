import { afterAll, expect } from 'vitest';
import { ApproveCredit, TakeApprovalBack } from '../../../src/actions/customer-credit.action';
import type { Answer } from '../../kit/app';
import { refusedWith, tellStories, type Acts, type Trade } from '../../movements/storyteller';
import { goodsActs } from '../../orders/goods/story-acts';
import { returnActs } from '../../orders/returns/story-acts';
import { NOT_THEIRS, orderActs, orderIdOf } from '../../orders/storyteller';
import { reverse } from '../../reverse/reversing';
import { billActs, billsToCustomers, paymentActs } from '../storyteller';

const ROLES = { clerk: 'clerk', manager: 'manager', sales: 'sales', purchasing: 'purchasing', accounts: 'accounts', 'accounts manager': 'accountsManager' } as const;

const refused = { over: 0, onHold: 0 };
/** The orders whose approval was taken back, and how often one of them was refused by the limit or the hold after that. */
const takenBack = new Set<string>();
let refusedAfter = 0;
const pressed = (answer: Answer, { refusals }: { refusals?: object }) => refusedWith(answer, [...Object.keys(refusals!), ...NOT_THEIRS]);
const creditActs: Acts = {
  confirm: async (step, stage) => {
    const answer = await orderActs.confirm!(step, stage);
    if (/credit limit is|is on hold/.test(answer.message ?? '') && takenBack.has(orderIdOf((step as { order: string }).order))) refusedAfter++;
    if (/credit limit is/.test(answer.message ?? '')) refused.over++;
    if (/is on hold/.test(answer.message ?? '')) refused.onHold++;
    return answer;
  },
  'set credit': async ({ customer, limit, onHold, by }, { room }) =>
    room.call(ROLES[by], 'PATCH', `/data/erp_customer/${room.idOf(customer)}`, { credit_limit: limit === null ? null : Number(limit), on_hold: onHold }),
  'approve credit': async ({ order, by }, { room }) => {
    const answer = pressed(await room.call(ROLES[by], 'POST', `/actions/erp_sales_order/erp_approve_credit/${orderIdOf(order)}`, { params: {} }), ApproveCredit);
    if (answer.ok) takenBack.delete(orderIdOf(order));
    return answer;
  },
  'take approval back': async ({ order, by }, { room }) => {
    const answer = pressed(await room.call(ROLES[by], 'POST', `/actions/erp_sales_order/erp_take_approval_back/${orderIdOf(order)}`, { params: {} }), TakeApprovalBack);
    if (answer.ok) takenBack.add(orderIdOf(order));
    return answer;
  },
};

const trade = billsToCustomers({ credits: true, payments: true, matching: true, 'credit limits': true });
/** What the button Credit Limits says of each customer, held against what the second calculation has. */
const same: Trade['same'] = async (stage, model) => {
  await trade.same(stage, model);
  const { ok, data, message } = await stage.room.call('accounts', 'POST', '/actions/erp_customer/erp_credit_limits', { params: {} });
  expect(ok, message).toBe(true);
  for (const { code, owed, missing } of data.customers) expect({ code, missing, owed: Number(owed) }).toEqual({ code, missing: null, owed: Number(model.money.exposure(code)) });
};

// The stories meet what they were chosen for.
afterAll(() => process.env.STORIES || expect([refused.over > 0, refused.onHold > 0, refusedAfter > 0], JSON.stringify({ ...refused, refusedAfter })).toEqual([true, true, true]));

// Who is refused by the limit, and for whom goods still leave, is what every step compares.
tellStories('Random credit limits, customers on hold and approvals agree with the second calculation', {
  kinds: { reversal: true },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...billActs, ...paymentActs, ...creditActs },
  trade: { ...trade, same },
  seeds: [17, 24, 116, 494, 1118], // in 494 an approved order is confirmed and then refused for more; in 1118 an approval is taken back and the order refused after that; in 24 a cent depends on what is taxed apart; in 116 a customer is over the limit; in 17 one on hold is refused orders, deliveries and issues; in 17 and 116 an order is approved; in most others neither is ever asked
  length: 140,
});
