import { afterAll, expect } from 'vitest';
import { ApproveCredit, TakeApprovalBack } from '../../../src/actions/customer-credit.action';
import type { Answer } from '../../kit/app';
import { refusedWith, tellStories, type Acts, type Trade } from '../../movements/storyteller';
import { goodsActs } from '../../orders/goods/story-acts';
import { returnActs } from '../../orders/returns/story-acts';
import { NOT_THEIRS, orderActs, orderIdOf } from '../../orders/storyteller';
import type { Model } from '../../oracle/model';
import { reverse } from '../../reverse/reversing';
import { billActs, billsToCustomers, paymentActs } from '../storyteller';

const ROLES = { clerk: 'clerk', manager: 'manager', sales: 'sales', purchasing: 'purchasing', accounts: 'accounts', 'accounts manager': 'accountsManager' } as const;

/** What Confirm of a sales order said its customer has overdue, until it is compared. */
let confirmed: { order: string; late: string | undefined } | undefined;
/** What was compared of customers who are late: on the pages of drafts, and at Confirm. */
const late = { drafts: 0, confirmed: 0, notUsed: 0 };
/** The lines of rule 85a in figures. */
const inFigures = (said: string | null | undefined) => (said ? said.split('\n') : []).map((line) => {
  const [, overdue, currency, days, notUsed] = /^([\d,.]+) (\w+) overdue, the longest for (\d+) days\.(?: Not used yet: ([\d,.]+) \w+\.)?$/.exec(line) ?? expect.fail(line);
  const amount = (text: string) => Number(text.replaceAll(',', ''));
  return { currency, overdue: amount(overdue), days: Number(days), notUsed: notUsed ? amount(notUsed) : 0 };
});

const refused = { over: 0, onHold: 0 };
/** The orders whose approval was taken back, and how often one of them was refused by the limit or the hold after that. */
const takenBack = new Set<string>();
let refusedAfter = 0;
const pressed = (answer: Answer, { refusals }: { refusals?: object }) => refusedWith(answer, [...Object.keys(refusals!), ...NOT_THEIRS]);
const creditActs: Acts = {
  confirm: async (step, stage) => {
    const answer = await orderActs.confirm!(step, stage);
    if (answer.ok) confirmed = { order: (step as { order: string }).order, late: answer.late };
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
/** Rule 85a: what the page of a draft says its customer has overdue, for one draft of each customer, and what Confirm has just said. */
const sameLate = async ({ room }: Parameters<Trade['same']>[0], model: Model) => {
  const there = (customer: string) => model.money.overdue(customer).map(({ currency, overdue, days, notUsed }) => ({ currency, overdue: Number(overdue), days, notUsed: Number(notUsed ?? 0) }));
  if (confirmed) {
    const { kind, partner } = model.order(confirmed.order);
    const said = inFigures(confirmed.late);
    expect(said, `Confirm of ${confirmed.order}`).toEqual(kind === 'sales' ? there(partner) : []);
    if (said.length) late.confirmed++;
    confirmed = undefined;
  }
  const drafts = new Map(model.orders().map((name) => ({ name, ...model.order(name) })).filter(({ kind, status }) => kind === 'sales' && status === 'draft').map(({ name, partner }) => [partner, name]));
  for (const [customer, name] of drafts) {
    const filter = encodeURIComponent(JSON.stringify([['sales_order', '=', orderIdOf(name)]]));
    const { ok, data, message } = await room.call('accounts', 'GET', `/data/erp_late_customer?$top=1&$filter=${filter}`);
    expect(ok, message).toBe(true);
    const said = inFigures(data.records[0].late);
    expect(said, `the page of ${name}`).toEqual(there(customer));
    if (said.length) late.drafts++;
    if (said.some(({ notUsed }) => notUsed)) late.notUsed++;
  }
};
/** What the button Credit Limits says of each customer, held against what the second calculation has. */
const same: Trade['same'] = async (stage, model) => {
  await trade.same(stage, model);
  await sameLate(stage, model);
  const { ok, data, message } = await stage.room.call('accounts', 'POST', '/actions/erp_customer/erp_credit_limits', { params: {} });
  expect(ok, message).toBe(true);
  for (const { code, owed, missing } of data.customers) expect({ code, missing, owed: Number(owed) }).toEqual({ code, missing: null, owed: Number(model.money.exposure(code)) });
};

// The stories meet what they were chosen for.
afterAll(() => process.env.STORIES || expect(Object.entries({ ...refused, refusedAfter, ...late }).filter(([, times]) => !times)).toEqual([]));

// Who is refused by the limit, and for whom goods still leave, is what every step compares.
tellStories('Random credit limits, customers on hold and approvals agree with the second calculation', {
  kinds: { reversal: true },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...billActs, ...paymentActs, ...creditActs },
  trade: { ...trade, same },
  seeds: [17, 24, 116, 494, 1118], // in 494 an approved order is confirmed and then refused for more; in 1118 an approval is taken back and the order refused after that; in 24 a cent depends on what is taxed apart; in 116 a customer is over the limit; in 17 one on hold is refused orders, deliveries and issues; in 17 and 116 an order is approved; in most others neither is ever asked
  length: 140,
});
