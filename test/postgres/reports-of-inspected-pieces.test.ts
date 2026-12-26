import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { outcomes } from '../kit/concurrency';
import { rounds, runPieces, said, together, type Pieces } from '../quality/workshop/pieces';

/** *Reversing the report* in rule 211 of docs/stages/06-quality/design.md, with several people at once. */
describe('The reversal of a report whose pieces are inspected, with several people at once', () => {
  let room: Pieces;
  beforeAll(async () => {
    room = await runPieces();
  });
  afterAll(() => room?.close());
  afterEach(() => room.allAddsUp());

  const reverse = (report: string) => room.press('erp_production_report', 'erp_reverse_production_report', report, 'production');
  /** What is left of the only report of an order when it is reversed. */
  const nothing = async (code: string, step: string) => {
    expect([await room.pieces(step), await room.onHandOf(code)]).toEqual([[0, 0, 0, 0], 0]);
    for (const { left_quantity, status } of await room.rows('erp_hold', { operation: step })) expect([status, Number(left_quantity)]).toEqual(['cancelled', 0]);
  };

  it('beside Finish of the second inspection: nothing is left of the pieces, whoever is first', () => rounds(async () => {
    const { code, steps, report, inspection, hold } = await room.rejected(4, ['Assemble']);
    expect((await room.decide(hold, 'again')).ok).toBe(true);
    const [{ id: second }] = await room.inspections({ hold });
    const [reversed, finished] = await together(() => reverse(report), () => room.finish(second, { rejected: 1, reason: 'work' }));
    expect(reversed.ok, said([reversed])).toBe(true);
    if (!finished.ok) expect(finished.code).toBe('INSPECTION_CLOSED');
    await nothing(code, steps[0]);
    expect([await room.one(inspection), await room.one(second)]).toMatchObject([{ status: 'done', source_reversed: true }, { status: finished.ok ? 'done' : 'cancelled', source_reversed: true }]);
    return finished.ok ? 'finished before' : 'cancelled';
  }), 240_000);

  it('beside a decision about what is held: nothing is left of the pieces, whoever is first', () => rounds(async () => {
    const { code, steps, report, hold } = await room.rejected(4, ['Assemble']);
    const [reversed, decided] = await together(() => reverse(report), () => room.decide(hold, 'good', 3));
    expect(reversed.ok, said([reversed])).toBe(true);
    if (!decided.ok) expect(decided.code).toBe('HOLD_CLOSED');
    await nothing(code, steps[0]);
    return decided.ok ? 'decided before' : 'cancelled';
  }), 240_000);

  it('beside a delivery of the goods: one of the two succeeds', () => rounds(async () => {
    const { code, steps, report, inspection } = await room.inspected(['Assemble']);
    expect((await room.finish(inspection)).ok).toBe(true);
    const order = await room.confirmed('sales', { with: 'NORTH', reserve_stock: 'by_hand', lines: [{ item: code, quantity: 3 }] });
    const delivery = await room.draftGoods('sales', { with: 'NORTH', lines: [{ for: order.lines[0], quantity: 3 }] });
    const [reversed, delivered] = await together(() => reverse(report), () => room.postGoods('sales', delivery));
    expect(outcomes([reversed, delivered]), said([reversed, delivered])).toEqual({ ok: 1, NOT_ENOUGH_STOCK: 1 });
    if (reversed.ok) await nothing(code, steps[0]);
    else expect([await room.pieces(steps[0]), await room.onHandOf(code)]).toEqual([[10, 0, 0, 0], 7]);
    return reversed.ok ? 'reversed' : 'delivered';
  }), 240_000);

  it('beside a report of the next operation: one of the two succeeds', () => rounds(async () => {
    const { code, steps, report } = await room.rejected(4, ['Assemble', 'Pack']);
    const [reversed, packed] = await together(() => reverse(report), () => room.reports(steps[1], 6));
    expect(outcomes([reversed, packed]), said([reversed, packed])).toEqual({ ok: 1, MORE_THAN_GIVEN: 1 });
    if (reversed.ok) await nothing(code, steps[0]);
    else expect([await room.pieces(steps[0]), await room.onHandOf(code)]).toEqual([[10, 0, 0, 4], 6]);
    return reversed.ok ? 'reversed' : 'packed';
  }), 240_000);
});
