import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day, UNITS } from '../fixtures/stock-company';
import type { Answer, User } from '../kit/app';
import { allAtOnce } from '../kit/concurrency';
import { runStockroom } from '../movements/stockroom';

// Rule 116 of stage 4: how much a row with `up_to` takes is worked out before its balance is held, and again after.
describe('rows that take up to their quantity, on PostgreSQL', () => {
  let room: Awaited<ReturnType<typeof runStockroom>>;
  let clerks: User[];
  beforeAll(async () => {
    room = await runStockroom('test/posting/objectstack.config.ts');
    clerks = await room.app.users(3, 'erp_stock_clerk');
  });
  afterAll(() => room?.close());

  /** A posting that is ready to go: of up to a quantity, or of all of it. */
  const take = async (by: User, quantity: number, up_to: boolean) => {
    const { id } = await room.create(by, 'erp_stock_movement', { movement_type: 'issue', reason: 'sale', from_warehouse: room.idOf('MAIN') });
    return async () => {
      const row = {
        item: room.idOf('LEG'), warehouse: room.idOf('MAIN'), batch: null, quantity: -quantity, up_to, unit: UNITS.piece, date: day(), reason: 'used_in_making',
        source: { object: 'erp_stock_movement', record: id, line: id, line_number: 1, document_number: 'PROBE' },
      };
      return by.action('erp_stock_movement', 'erp_probe_posting', { posting: JSON.stringify({ today: day(), date: day(), rows: [row] }) }, id);
    };
  };
  const takenBy = (answer: Answer) => {
    expect(answer.ok, `${answer.code} ${answer.message}`).toBe(true);
    return Number(answer.data.taken[0].taken);
  };
  const onHand = async () => (await room.rows('erp_stock_balance', { item: room.idOf('LEG') })).reduce((sum, row) => sum + Number(row.on_hand), 0);

  it('three people take up to 16 of 40 at the same moment: all 40 go out and nobody is refused', async () => {
    for (let round = 0; round < 15; round++) {
      await room.receive('MAIN', [{ item: 'LEG', quantity: 40 }]);
      const ready = await Promise.all(clerks.map((by) => take(by, 16, true)));
      const answers = await allAtOnce(clerks, (_, i) => ready[i]());
      expect(answers.map(takenBy).sort((a, b) => a - b), `round ${round}`).toEqual([8, 16, 16]);
      expect(await onHand()).toBe(0);
    }
    await room.addsUp();
  });

  it('two take up to 10 of 24 while a third issues 8: it is refused, or they take what it leaves', async () => {
    for (let round = 0; round < 15; round++) {
      await room.receive('MAIN', [{ item: 'LEG', quantity: 24 }]);
      const ready = await Promise.all(clerks.map((by, i) => (i ? take(by, 10, true) : take(by, 8, false))));
      const [issue, ...others] = await allAtOnce(clerks, (_, i) => ready[i]());
      if (!issue.ok) expect(issue.code).toBe('NOT_ENOUGH_STOCK');
      expect(others.reduce((sum, answer) => sum + takenBy(answer), 0), `round ${round}`).toBe(issue.ok ? 16 : 20);
      const left = await onHand();
      expect(left).toBe(issue.ok ? 0 : 4);
      if (left) await room.issue('MAIN', [{ item: 'LEG', quantity: left }]);
    }
    await room.addsUp();
  });
});
