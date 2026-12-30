import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { runCosts } from '../costs/costs-office';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';

/** Rules 402, 404 and 406 of docs/stages/07/design.md at the same moment: two servers whose jobs both look for work, people who press *Check Now* together, and people who post what is being checked and rebuilt. */
describe('A check of what is kept, at the same moment', () => {
  let room: Awaited<ReturnType<typeof runCosts>>;
  let clerks: User[];
  let managers: User[];
  beforeAll(async () => {
    room = await runCosts('test/costs/objectstack.config.ts');
    await room.app.startAnother('test/costs/objectstack.config.ts');
    clerks = await room.app.users(5, 'erp_stock_clerk');
    managers = await room.app.users(5, 'erp_stock_manager');
  });
  afterAll(() => room?.close());

  const press = (by: User) => by.call('POST', '/actions/erp_check/erp_check_now', { params: {} });
  const isDone = (check_number: string) => vi.waitFor(async () => {
    const [check] = await room.rows('erp_check', { check_number });
    expect(check.status, check.error).toBe('done');
    return check;
  }, { timeout: 60_000, interval: 200 });
  const open = () => room.rows('erp_difference', { status: 'open' });
  const onHand = async () => {
    const [{ kept, ledger }] = await room.app.database.query<{ kept: string; ledger: string }>('select (select sum(on_hand) from erp_stock_balance) as kept, (select sum(quantity) from erp_stock_ledger) as ledger');
    return [Number(kept), Number(ledger)];
  };

  it('five who press together get one check, and two servers work it once', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 1_000_000, unit_cost: 5 }]);
    for (let round = 0; round < 10; round++) {
      const answers = await allAtOnce(managers, press);
      expect(outcomes(answers), JSON.stringify(answers)).toEqual({ ok: 5 });
      const numbers = [...new Set(answers.map(({ data }) => data.check as string))];
      expect(numbers.length, 'one that had ended between two presses').toBeLessThanOrEqual(2);
      for (const number of numbers) {
        const { tries, found, slot } = await isDone(number);
        expect([Number(tries), Number(found), slot]).toEqual([1, 0, null]);
      }
    }
    expect(await open()).toEqual([]);
  });

  it('what is posted meanwhile is no difference, and what is wrong is found and rebuilt beside those who post', async () => {
    let goesOn = true;
    const posting = clerks.map(async (clerk, who) => {
      for (let turn = 0; goesOn; turn++) {
        const { ok, message } = await room.move({ type: 'issue', reason: 'own_use', from: 'MAIN', lines: [{ item: 'DESK', quantity: 1 + ((who + turn) % 3) }] } as never, clerk);
        expect(ok, message).toBe(true);
      }
    });
    try {
      for (let round = 0; round < 10; round++) {
        await isDone((await press(managers[0])).data.check);
        expect(await open(), `round ${round}`).toEqual([]);
        await room.app.database.query(`update erp_stock_balance set on_hand = on_hand + 7 where item = '${room.idOf('DESK')}'`);
        await isDone((await press(managers[0])).data.check);
        const wrong = await open();
        expect(wrong.map(({ kind, kept, worked_out }) => [kind, Number(kept) - Number(worked_out)]), `round ${round}`).toEqual([['on_hand', 7]]);
        // Two rebuild it together: one does it, and the other finds that it is done.
        const answers = await allAtOnce(managers.slice(0, 2), (by) => by.call('POST', '/actions/erp_difference/erp_rebuild', { params: { _selectedIds: [wrong[0].id], note: 'Counted' } }));
        expect(answers.map(({ ok, message }) => ok || message)).toEqual([true, true]);
        expect(answers.reduce((sum, { data }) => sum + Number(data.rebuilt), 0), JSON.stringify(answers)).toBe(1);
      }
    } finally {
      goesOn = false;
      await Promise.all(posting);
    }
    const [kept, ledger] = await onHand();
    expect(kept).toBe(ledger);
    await isDone((await press(managers[0])).data.check);
    expect(await open()).toEqual([]);
  });
});
