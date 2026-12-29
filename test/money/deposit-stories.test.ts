import { afterAll, expect } from 'vitest';
import { AskForDepositAgain, DeliverWithoutDeposit } from '../../src/actions/deposit-first.action';
import type { Answer } from '../kit/app';
import { refusedWith, tellStories, type Acts, type Trade } from '../movements/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { NOT_THEIRS, orderActs, orderIdOf } from '../orders/storyteller';
import { reverse } from '../reverse/reversing';
import { billActs, billsToCustomers, paymentActs } from './storyteller';

const ROLES = { clerk: 'clerk', manager: 'manager', sales: 'sales', purchasing: 'purchasing', accounts: 'accounts', 'accounts manager': 'accountsManager' } as const;

/** How often the stories met what they are for. */
const met = { refused: 0, letThrough: 0, isIn: 0, takenBack: 0, collected: 0 };
const pressed = (answer: Answer, { refusals }: { refusals?: object }) => refusedWith(answer, [...Object.keys(refusals!), ...NOT_THEIRS]);
const depositActs: Acts = {
  async 'post document'(step, stage) {
    const answer = await goodsActs['post document']!(step, stage);
    if (/deposit is not in yet/.test(answer.message ?? '')) met.refused++;
    return answer;
  },
  async 'set deposit first'({ on, by }, { room }) {
    const [{ id }] = await room.rows('erp_settings');
    return room.call(ROLES[by], 'PATCH', `/data/erp_settings/${id}`, { deliver_after_deposit: on });
  },
  async 'deliver without deposit'({ order, by }, { room }) {
    const answer = await room.call(ROLES[by], 'POST', `/actions/erp_sales_order/erp_deliver_without_deposit/${orderIdOf(order)}`, { params: {} });
    if (answer.ok) met[answer.data?.outcome === 'is_in' ? 'isIn' : 'letThrough']++;
    return pressed(answer, DeliverWithoutDeposit);
  },
  async 'ask for deposit again'({ order, by }, { room }) {
    const answer = pressed(await room.call(ROLES[by], 'POST', `/actions/erp_sales_order/erp_ask_for_deposit_again/${orderIdOf(order)}`, { params: {} }), AskForDepositAgain);
    if (answer.ok) met.takenBack++;
    return answer;
  },
};

const trade = billsToCustomers({ credits: true, payments: true, matching: true, 'deposits first': true });
const prepare: Trade['prepare'] = async (room, places, unitOf) => {
  await trade.prepare(room, places, unitOf);
  const [row] = await room.rows('erp_settings');
  if (row) await room.stack.kernel.getService<any>('objectql').update('erp_settings', { id: row.id, deliver_after_deposit: false }, { context: { isSystem: true } });
  else await room.stack.seed('erp_settings', [{ key: 'settings' }]);
};
/** What the page of every sales order says of its deposit, held against what the second calculation has. */
const same: Trade['same'] = async (stage, model) => {
  await trade.same(stage, model);
  const number = (value: unknown) => (value == null ? null : Number(value));
  for (const order of model.orders()) {
    if (model.order(order).kind !== 'sales') continue;
    const { data } = await stage.room.call('accounts', 'GET', `/data/erp_sales_order/${orderIdOf(order)}`);
    const { status, deposit_missing, deposit_waived_amount, deposit_waived_by } = data.record;
    const state = model.money.depositState(order, ['accounts']);
    if (state && Number(state.missing) === 0) met.collected++;
    // While an order is changed the app shows what is missing of the *Deposit Amount* beside it, which follows the percentage at once, and the second calculation keeps to the last Confirm. Nothing is delivered then.
    const isChanged = status === 'draft';
    expect({ order, missing: isChanged ? null : number(deposit_missing), letThrough: number(deposit_waived_amount), by: deposit_waived_by != null }).toEqual({
      order, missing: isChanged ? null : number(state?.missing), letThrough: number(state?.letThrough?.deposit), by: state?.letThrough != null,
    });
  }
};

// The stories meet what they were chosen for.
afterAll(() => {
  if (process.env.STORIES) process.stderr.write(`${JSON.stringify(met)}\n`);
  else expect(Object.values(met).every((times) => times > 0), JSON.stringify(met)).toBe(true);
});

tellStories('Random deposits, orders let through without them and deliveries agree with the second calculation', {
  kinds: { reversal: true },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...billActs, ...paymentActs, ...depositActs },
  trade: { ...trade, prepare, same },
  seeds: [2, 5], // in 2 deliveries are refused, orders are let through and one is asked again; in 5 the deposit of an order that is let through is in
  length: 140,
});
