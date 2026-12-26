import assert from 'node:assert/strict';
import type { Role } from '../../fixtures/stock-company';
import type { Answer, User } from '../../kit/app';
import { workshop } from '../../making/workshop';
import { runHeldRoom } from '../held-room';

/** What the tests on PostgreSQL need to race what happens to pieces at an operation: test/postgres/held-pieces*.test.ts. */

const ROUNDS = 20;
const jitter = (milliseconds = 60) => new Promise((done) => setTimeout(done, Math.random() * milliseconds));
/** In the same instant, each a moment before or after the others. */
export const together = (...presses: (() => Promise<Answer>)[]) => Promise.all(presses.map((press) => jitter().then(press)));
/** What was refused, for the message of a test. */
export const said = (answers: Answer[]) => [...new Set(answers.filter(({ ok }) => !ok).map(({ code, message }) => `${code} ${message}`))].join('\n');
/** Races `ROUNDS` times, and says how often each came out. */
export const rounds = async (race: () => Promise<string>) => {
  const seen: Record<string, number> = {};
  for (let round = 0; round < ROUNDS; round++) {
    const what = await race();
    seen[what] = (seen[what] ?? 0) + 1;
  }
  console.log(JSON.stringify(seen));
};
const well = (answer: Answer) => {
  assert.ok(answer.ok, said([answer]));
  return answer.data;
};

/** The built app on PostgreSQL. */
export const runPieces = async () => {
  const held = await runHeldRoom();
  const room = { ...held, ...workshop(held), press: held.press };
  let made = 0;
  const reports = (step: string, good_quantity: number, by: Role | User = 'shopFloor') => room.press('erp_work_order_operation', 'erp_report_operation', step, by, { good_quantity, minutes: 5 });
  return {
    ...room,
    reports,
    /**
     * An order for 10 of a product of its own, so that each round starts with empty stock. The first operation is inspected, and its 10 pieces wait. Answers the order, its operations,
     * the report and its inspection.
     */
    async inspected(operations: string[]) {
      const code = `PIECE-${++made}`;
      room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', decimals: 0 })).id);
      const { id } = await room.draftWorkOrder({ product: code, quantity: 10, bill: null });
      const steps: string[] = [];
      for (const [i, name] of operations.entries())
        steps.push((await room.create('production', 'erp_work_order_operation', { work_order: id, operation_number: (i + 1) * 10, name, reported: true, ...(i ? {} : { plan: room.idOf('LOOK') }) })).id);
      well(await room.press('erp_work_order', 'erp_release_work_order', id, 'production'));
      const { id: report } = well(await reports(steps[0], 10));
      const [{ id: inspection }] = await room.inspections({ source_record: report });
      return { code, order: id, steps, report: report as string, inspection };
    },
    /** The same, and so many of the 10 are rejected. Answers the hold too. */
    async rejected(count: number, operations: string[]) {
      const pieces = await this.inspected(operations);
      return { ...pieces, hold: well(await room.finish(pieces.inspection, { rejected: count, reason: 'work' })).hold_id as string };
    },
    /** Good, scrapped, to inspect and held of an operation. */
    async pieces(step: string) {
      const [row] = await room.rows('erp_work_order_operation', { id: step });
      return ['good_quantity', 'scrapped_quantity', 'to_inspect_quantity', 'held_quantity'].map((field) => Number(row[field] ?? 0));
    },
    onHandOf: async (code: string) => (await room.rows('erp_stock_balance', { item: room.idOf(code) })).reduce((sum, row) => sum + Number(row.on_hand), 0),
    async allAddsUp() {
      await room.addsUp();
      await room.ordersAddUp();
      await room.heldAddsUp();
      await room.workAddsUp();
    },
  };
};
export type Pieces = Awaited<ReturnType<typeof runPieces>>;
