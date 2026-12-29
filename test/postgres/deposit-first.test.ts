import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../kit/app';
import { runCrediting } from '../money/credits/acts';
import { beside, codes, ROUNDS, TIMEOUT } from '../money/credits/at-once';
import { till } from '../money/till';

// Rule 61a of docs/stages/03/design.md: a delivery beside what it asks about. Each answer is one that would come out if they had been pressed one after the other.
describe('A delivery beside the deposit of its order, on PostgreSQL', () => {
  let office: Awaited<ReturnType<typeof runCrediting>>;
  let desk: ReturnType<typeof till>;
  let clerk: User;
  let manager: User;
  let settings: string;
  beforeAll(async () => {
    office = await runCrediting();
    desk = till(office);
    [[clerk], [manager]] = [await office.app.users(1, 'erp_stock_clerk'), await office.app.users(1, 'erp_accounts_manager')];
    settings = (await office.rows('erp_settings'))[0].id as string;
    await office.desks(200);
    expect(await asks(true)).toMatchObject({ ok: true });
  }, 300_000);
  afterAll(() => office?.close());

  const asks = (deliver_after_deposit: boolean) => office.call(manager, 'PATCH', `/data/erp_settings/${settings}`, { deliver_after_deposit });
  /** An order of 100.00 with a deposit of 30.00, and a draft of its delivery. */
  const waiting = async () => {
    const order = await office.ordered({ deposit_percent: 30, lines: [{ item: 'DESK', quantity: 1, price: 100 }] });
    return { order, delivery: await office.draftGoods('sales', { with: 'NORTH', lines: [{ for: order.lines[0], quantity: 1 }] }) };
  };
  const post = (delivery: { id: string }) => office.postGoods('sales', delivery, clerk);
  const status = async ({ id }: { id: string }) => (await office.rows('erp_delivery', { id }))[0].status;
  const letThrough = ({ id }: { id: string }, button = 'erp_deliver_without_deposit') => office.press('erp_sales_order', button, id, manager);

  it('Post beside the reversal of the deposit: posted before it, or refused after it', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { order, delivery } = await waiting();
      const deposit = await desk.paid({ amount: 30, lines: [{ order: order.id, amount: 30 }] });
      const answers = codes(await beside(round, () => post(delivery), () => desk.reversePayment(deposit.id, {}, manager)));
      expect(['ok ok', 'DEPOSIT_NOT_IN ok'], `round ${round}: ${answers}`).toContain(answers);
      expect(await status(delivery)).toBe(answers === 'ok ok' ? 'posted' : 'draft');
    }
  }, TIMEOUT);

  it('Post beside the switch in Settings, and beside Deliver without Deposit', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const [{ delivery }, other] = [await waiting(), await waiting()];
      expect(await asks(false)).toMatchObject({ ok: true });
      const answers = codes(await beside(round, () => post(delivery), () => asks(true)));
      expect(['ok ok', 'DEPOSIT_NOT_IN ok'], `round ${round}: ${answers}`).toContain(answers);
      expect(await status(delivery)).toBe(answers === 'ok ok' ? 'posted' : 'draft');

      const let_through = codes(await beside(round, () => post(other.delivery), () => letThrough(other.order)));
      expect(['ok ok', 'DEPOSIT_NOT_IN ok'], `round ${round}: ${let_through}`).toContain(let_through);
      expect(await status(other.delivery)).toBe(let_through === 'ok ok' ? 'posted' : 'draft');
      expect((await office.rows('erp_sales_order', { id: other.order.id }))[0].deposit_waived_by).toBeTruthy();
    }
  }, TIMEOUT);

  it('Post of a delivery beside a bill that uses the deposit: the deposit counts all the time', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const order = await office.ordered({ deposit_percent: 30, lines: [{ item: 'DESK', quantity: 2, price: 50 }] });
      await desk.paid({ amount: 30, lines: [{ order: order.id, amount: 30 }] });
      await office.moved('sales', { with: 'NORTH', lines: [{ for: order.lines[0], quantity: 1 }] });
      const delivery = await office.draftGoods('sales', { with: 'NORTH', lines: [{ for: order.lines[0], quantity: 1 }] });
      const [posted, billed] = await beside(round, () => post(delivery), async () => {
        await office.billed(order);
        return { ok: true } as Awaited<ReturnType<typeof post>>;
      });
      expect(codes([posted, billed]), `round ${round}`).toBe('ok ok');
    }
  }, TIMEOUT);
});
