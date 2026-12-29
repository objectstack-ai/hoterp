import { afterAll, expect } from 'vitest';
import { SIDES } from '../../src/objects/money';
import type { Answer } from '../kit/app';
import { tellStories, type Acts, type Stage, type Trade } from '../movements/storyteller';
import { goodsActs } from '../orders/goods/story-acts';
import { returnActs } from '../orders/returns/story-acts';
import { orderActs, orderIdOf, ordersTold, saveLines } from '../orders/storyteller';
import { reverse } from '../reverse/reversing';
import { billActs, billsOfBothSides, documentsTold, paymentActs } from './storyteller';

const ROLES = { clerk: 'clerk', sales: 'sales', purchasing: 'purchasing', accounts: 'accounts', 'accounts manager': 'accountsManager' } as const;
const underscored = (words: string) => words.replaceAll(' ', '_');
const PAYMENTS = ['erp_supplier_payment', 'erp_customer_payment'] as const;

/** How often the stories met what they are for. */
const met = { held: 0, refused: 0, olderThanHold: 0, approved: 0 };
const rowOf = async (name: string, { room }: Stage) => {
  const id = documentsTold().get(name);
  for (const object of PAYMENTS) for (const row of await room.rows(object, { id })) return { object, row };
  throw new Error(`No payment ${name}`);
};
const press = async (action: (kind: string) => string, name: string, by: keyof typeof ROLES, stage: Stage): Promise<Answer> => {
  const { object, row } = await rowOf(name, stage);
  const answer = await stage.room.call(ROLES[by], 'POST', `/actions/${object}/${action(object.slice(4))}/${row.id}`, { params: /approve/.test(action('')) ? { updated_at: row.updated_at } : {} });
  // The second calculation answers that nothing was needed, and does not refuse it.
  return answer.code === 'NO_APPROVAL_NEEDED' ? { ...answer, ok: true } : answer;
};
const holdActs: Acts = {
  async 'hold payments'({ supplier, reason, by }, { room }) {
    const answer = await room.call(ROLES[by], 'PATCH', `/data/erp_supplier/${room.idOf(supplier)}`, reason === null ? { payments_on_hold: false } : { payments_on_hold: true, payments_held_because: reason });
    if (answer.ok && reason) met.held++;
    return answer;
  },
  // Saved again it is changed where it stands, because an approval may stay.
  async 'save payment'(step, stage) {
    const { room } = stage;
    const { id: name, kind, partner, date, account, currency, amount, inAccount, lines = [] } = step.payment;
    if (!documentsTold().has(name)) return paymentActs['save payment']!(step, stage);
    const { object, row } = await rowOf(name, stage);
    const { party, item } = SIDES[object === 'erp_customer_payment' ? 'sales' : 'purchase'];
    const [named, ordered] = [new Map([...documentsTold()].map(([one, id]) => [id, one])), new Map([...ordersTold()].map(([one, { id }]) => [id, one]))];
    const open = new Map((await room.rows(`erp_${item}`)).map((one) => [named.get(one.source_record) + (one.order ? `/${ordered.get(one.order)}` : ''), one.id as string]));
    const head = {
      kind: underscored(kind), [party]: room.idOf(partner), payment_date: date, money_account: room.idOf(account), ...(currency ? { currency } : {}), amount: Number(amount),
      account_amount: inAccount ? Number(inAccount) : null,
    };
    return saveLines(stage, ROLES[step.by], `${object}_line`, object.slice(4), row.id, head, lines.map((line) => ({
      line: line.line,
      values: {
        amount: Number(line.amount), ...(line.item ? { [item]: open.get(line.item)! } : {}), ...(line.order ? { order: orderIdOf(line.order) } : {}),
        ...(line.writeOff ? { written_off: Number(line.writeOff), write_off_reason: underscored(line.reason!) } : {}),
      },
    })));
  },
  async 'post payment'(step, stage) {
    const answer = await paymentActs['post payment']!(step, stage);
    if (/Payments to .* are on hold/.test(answer.message ?? '')) met.refused++;
    if (/is older than the hold/.test(answer.message ?? '')) met.olderThanHold++;
    return answer;
  },
  async 'approve payment'({ payment, by }, stage) {
    const answer = await press((kind) => `erp_approve_${kind}`, payment, by, stage);
    if (answer.ok && answer.code === undefined) met.approved++;
    return answer;
  },
  'take payment approval back': ({ payment, by }, stage) => press((kind) => `erp_take_${kind}_approval_back`, payment, by, stage),
};

const trade = billsOfBothSides({ credits: true, payments: true, matching: true, 'payment holds': true });
const prepare: Trade['prepare'] = async (room, places, unitOf) => {
  await trade.prepare(room, places, unitOf);
  await room.stack.kernel.getService<any>('objectql').update('erp_supplier', { payments_on_hold: false, payments_held_because: null, payments_held_at: null }, { where: { id: { $ne: '' } }, multi: true, context: { isSystem: true } });
};
/** Which payments are approved, and for how much, held against the second calculation. */
const same: Trade['same'] = async (stage, model) => {
  await trade.same(stage, model);
  const told = documentsTold();
  const here = new Map((await Promise.all(PAYMENTS.map((object) => stage.room.rows(object)))).flat().map((row) => [row.id as string, row]));
  const both = model.money.payments().filter((name) => told.has(name)).map((name) => ({ name, row: here.get(told.get(name)!)!, approval: model.money.payment(name).approval }));
  expect(both.map(({ name, row }) => [name, row.approved_by == null ? null : [Number(row.approved_amount), Number(row.approved_left_over ?? 0)]])).toEqual(
    both.map(({ name, approval }) => [name, approval && [Number(approval.amount), Number(approval.leftOver)]]));
};

// The stories meet what they were chosen for.
afterAll(() => {
  if (process.env.STORIES) process.stderr.write(`${JSON.stringify(met)}\n`);
  else expect(Object.values(met).every((times) => times > 0), JSON.stringify(met)).toBe(true);
});

tellStories('Random payments to suppliers on hold agree with the second calculation', {
  kinds: { reversal: true },
  acts: { reverse, ...orderActs, ...goodsActs, ...returnActs, ...billActs, ...paymentActs, ...holdActs },
  trade: { ...trade, prepare, same },
  seeds: [3, 4], // in both an approval is older than the hold; in 3 one supplier is on hold more than once
  length: 140,
});
