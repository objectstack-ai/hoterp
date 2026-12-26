import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer, User } from '../../kit/app';
import { allAtOnce, outcomes } from '../../kit/concurrency';
import { workshop } from '../../making/workshop';
import { runProbes, type Probes } from './room';

const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
const jitter = (most: number) => later(Math.random() * most);
const said = (answers: Answer[]) => answers.map(({ code, message }) => `${code} ${message}`).join();

// The races under *To try in the skeleton PR* of docs/stages/06-quality/design.md. What came out is in docs/stages/06-quality/trials.md.
// Accept by two with overlapping ticks and Finish beside Confirm of another order are tests of the real buttons by now: test/postgres/inspections.test.ts. So is a line that names a
// hold, posted while the hold is decided otherwise: test/postgres/held-goods.test.ts. Reports whose pieces are inspected, and their Finish: test/postgres/workshop-inspections.test.ts. The
// decisions about them, and Take Back: test/postgres/held-pieces.test.ts. The reversal of such a report: test/postgres/reports-of-inspected-pieces.test.ts. Rework:
// test/postgres/rework.test.ts.
describe('goods that are inspected, held and blocked, with several people at once', () => {
  let room: Probes;
  let making: ReturnType<typeof workshop>;
  let inspectors: User[];
  let deciders: User[];
  let clerks: User[];
  beforeAll(async () => {
    room = await runProbes();
    making = workshop(room);
    inspectors = await room.app.users(5, 'erp_inspector');
    deciders = await room.app.users(5, 'erp_quality_manager');
    clerks = await room.app.users(5, 'erp_stock_clerk');
  });
  afterAll(() => room?.close());

  /** What waits and is held on the balance rows is what the open inspections and holds say, and nothing is below zero. */
  const agrees = async (item: string) => {
    const state = await room.stateOf(item);
    expect([state.waiting, state.held], item).toEqual([state.inspected, state.left]);
    for (const { on_hand, waiting, held } of state.balances) {
      expect(Math.min(Number(waiting), Number(held))).toBeGreaterThanOrEqual(0);
      expect(Number(on_hand)).toBeGreaterThanOrEqual(Number(waiting) + Number(held));
    }
    return state;
  };
  const rounds = async (count: number, play: (round: number) => Promise<string>) => {
    const seen: Record<string, number> = {};
    for (let round = 0; round < count; round++) {
      const what = await play(round);
      seen[what] = (seen[what] ?? 0) + 1;
    }
    console.log(`${expect.getState().currentTestName!.split(' > ').at(-1)}: ${JSON.stringify(seen)}`);
    await room.addsUp();
    await room.ordersAddUp();
    await making.workAddsUp();
  };

  it('Split beside the reversal of the receipt', () =>
    rounds(20, async () => {
      const item = await room.item();
      const { id, inspections: [inspection] } = await room.received([{ item, quantity: 100 }]);
      const [split, reversed] = await Promise.all([
        jitter(60).then(() => room.press('erp_inspection', 'erp_split_inspection', inspection.id, inspectors[0], { quantity: 20 })), jitter(60).then(() => room.press('erp_purchase_receipt', 'erp_reverse_receipt', id, 'manager')),
      ]);
      expect(reversed.ok, said([reversed])).toBe(true);
      if (!split.ok) expect(split.code).toBe('INSPECTION_CLOSED');
      const state = await agrees(item);
      expect([state.on_hand, state.waiting]).toEqual([0, 0]);
      expect(state.inspections.map(({ status }) => status)).toEqual(split.ok ? ['cancelled', 'cancelled'] : ['cancelled']);
      return split.ok ? 'split, then reversed' : 'reversed, and Split refused';
    }), 600_000);

  it('20 decisions of 3 on a hold of 20, beside Hold Goods on the same row', () =>
    rounds(3, async () => {
      const item = await room.item();
      const { inspections: [inspection] } = await room.received([{ item, quantity: 50 }]);
      const { data: { hold } } = await room.finish(inspection.id, inspectors[0], 20);
      const { balances: [balance] } = await room.stateOf(item);
      const [decisions, held] = await Promise.all([
        allAtOnce([...deciders, ...deciders, ...deciders, ...deciders], (by) => room.press('erp_hold', 'erp_held_goods_good_after_all', hold, by, { quantity: 3 })),
        allAtOnce(clerks, (by) => room.press('erp_stock_balance', 'erp_hold_goods', balance.id, by, { quantity: 10, reason: 'other', what_is_wrong: 'Wet' })),
      ]);
      expect(outcomes(decisions), said(decisions)).toEqual({ ok: 6, HOLD_HAS_LESS: 14 });
      const kept = outcomes(held).ok;
      expect(kept).toBeGreaterThanOrEqual(3); // 30 were usable from the start, and up to 18 more came with the decisions
      expect(await agrees(item)).toMatchObject({ on_hand: 50, held: 2 + kept * 10 });
      return `6 decided, ${kept} of 5 holds made`;
    }), 600_000);
});
