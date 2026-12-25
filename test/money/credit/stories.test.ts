import { expect } from 'vitest';
import { ApproveCredit } from '../../../src/actions/customer-credit.action';
import { refusedWith, tellStories, type Acts, type Trade } from '../../movements/storyteller';
import { goodsActs } from '../../orders/goods/story-acts';
import { returnActs } from '../../orders/returns/story-acts';
import { NOT_THEIRS, orderActs, orderIdOf } from '../../orders/storyteller';
import { reverse } from '../../reverse/reversing';
import { billActs, billsToCustomers, paymentActs } from '../storyteller';

const ROLES = { clerk: 'clerk', sales: 'sales', purchasing: 'purchasing', accounts: 'accounts', 'accounts manager': 'accountsManager' } as const;

const creditActs: Acts = {
  'set credit': async ({ customer, limit, onHold, by }, { room }) =>
    room.call(ROLES[by], 'PATCH', `/data/erp_customer/${room.idOf(customer)}`, { credit_limit: limit === null ? null : Number(limit), on_hold: onHold }),
  'approve credit': async ({ order, by }, { room }) =>
    refusedWith(await room.call(ROLES[by], 'POST', `/actions/erp_sales_order/erp_approve_credit/${orderIdOf(order)}`, { params: {} }), [...Object.keys(ApproveCredit.refusals!), ...NOT_THEIRS]),
};

const trade = billsToCustomers({ payments: true, matching: true, 'credit limits': true });
/** What the button Credit Limits says of each customer, held against what the second calculation has. */
const same: Trade['same'] = async (stage, model) => {
  await trade.same(stage, model);
  const { ok, data, message } = await stage.room.call('accounts', 'POST', '/actions/erp_customer/erp_credit_limits', { params: {} });
  expect(ok, message).toBe(true);
  for (const { code, owed, missing } of data.customers) expect({ code, missing, owed: Number(owed) }).toEqual({ code, missing: null, owed: Number(model.money.exposure(code)) });
};

// Who is refused by the limit, and for whom goods still leave, is what every step compares.
tellStories('Random credit limits, customers on hold and approvals agree with the second calculation', {
  kinds: { reversal: true },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...billActs, ...paymentActs, ...creditActs },
  trade: { ...trade, same },
  seeds: [1, 2],
  length: 200,
});
