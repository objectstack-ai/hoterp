import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../kit/app';
import { outcomes } from '../kit/concurrency';
import { rounds, runPieces, said, together, type Pieces } from '../quality/workshop/pieces';

/** The last column of rule 213 of docs/stages/06-quality/design.md, with several people at once. */
describe('Decisions about held pieces, with several people at once', () => {
  let room: Pieces;
  let makers: User[];
  let deciders: User[];
  beforeAll(async () => {
    room = await runPieces();
    [makers, deciders] = await Promise.all([room.app.users(2, 'erp_shop_floor'), room.app.users(2, 'erp_quality_manager')]);
  });
  afterAll(() => room?.close());
  afterEach(() => room.allAddsUp());

  it('Scrap beside a report of the next operation: it gets what was passed on, and never a piece that was scrapped', () => rounds(async () => {
    const { code, steps, hold } = await room.rejected(4, ['Assemble', 'Pack']);
    const [scrapped, packed, more] = await together(() => room.decide(hold, 'scrap', 3, {}, deciders[0]), () => room.reports(steps[1], 6, makers[0]), () => room.reports(steps[1], 1, makers[1]));
    expect(scrapped.ok, said([scrapped])).toBe(true);
    // The two reports ask for one more than the 6 that are there.
    expect(outcomes([packed, more]), said([packed, more])).toEqual({ ok: 1, MORE_THAN_GIVEN: 1 });
    expect([await room.pieces(steps[0]), await room.onHandOf(code)]).toEqual([[7, 3, 0, 1], packed.ok ? 6 : 1]);
    return packed.ok ? 'six packed' : 'one packed';
  }), 240_000);

  it('Good after All beside Finish of the work order: either it is finished with all its pieces, or it says what is held', () => rounds(async () => {
    const { code, order, steps, hold } = await room.rejected(4, ['Assemble']);
    const [decided, finished] = await together(() => room.decide(hold, 'good', 4, {}, deciders[0]), () => room.press('erp_work_order', 'erp_finish_work_order', order, 'production', { finish_anyway: true }));
    expect(decided.ok, said([decided])).toBe(true);
    if (!finished.ok) expect(finished.code).toBe('PIECES_NOT_PASSED_ON');
    const [{ status, made_quantity }] = await room.rows('erp_work_order', { id: order });
    expect([status, Number(made_quantity), await room.onHandOf(code), await room.pieces(steps[0])]).toEqual([finished.ok ? 'finished' : 'released', 10, 10, [10, 0, 0, 0]]);
    return finished.ok ? 'finished' : 'not finished';
  }), 240_000);

  it.each([['of all that is held', undefined, 'HOLD_CLOSED'], ['of three of four', 3, 'HOLD_HAS_LESS']] as const)('two people who decide about the same pieces, %s: one succeeds', (_, quantity, refusal) => rounds(async () => {
    const { code, steps, hold } = await room.rejected(4, ['Assemble']);
    const [good, scrapped] = await together(() => room.decide(hold, 'good', quantity, {}, deciders[0]), () => room.decide(hold, 'scrap', quantity, {}, deciders[1]));
    expect(outcomes([good, scrapped]), said([good, scrapped])).toEqual({ ok: 1, [refusal]: 1 });
    const [some, left] = [quantity ?? 4, 4 - (quantity ?? 4)];
    expect([await room.onHandOf(code), await room.pieces(steps[0])]).toEqual(good.ok ? [6 + some, [10, 0, 0, left]] : [6, [10 - some, some, 0, left]]);
    expect(await room.decisionsOn(hold)).toMatchObject([{ decision: good.ok ? 'good_after_all' : 'scrap', quantity: some }]);
    return good.ok ? 'good' : 'scrapped';
  }), 240_000);

  it('rule 115: Take Back beside the report that makes the pieces again: one of the two succeeds', () => rounds(async () => {
    const { steps, hold } = await room.rejected(2, ['Assemble', 'Pack']);
    const scrapped = await room.decide(hold, 'scrap');
    expect(scrapped.ok, said([scrapped])).toBe(true);
    const [{ id: decision }] = await room.decisionsOn(hold);
    const [back, again] = await together(() => room.takeBack(decision, deciders[0]), () => room.reports(steps[0], 2, makers[0]));
    expect(outcomes([back, again]), said([back, again])).toEqual({ ok: 1, MORE_THAN_WANTED: 1 });
    expect(await room.pieces(steps[0])).toEqual(back.ok ? [10, 0, 0, 2] : [10, 2, 2, 0]);
    return back.ok ? 'taken back' : 'made again';
  }), 240_000);

  it('two people who take the same decision back: the pieces are held once', () => rounds(async () => {
    const { steps, hold } = await room.rejected(3, ['Assemble']);
    expect((await room.decide(hold, 'scrap')).ok).toBe(true);
    const [{ id: decision }] = await room.decisionsOn(hold);
    const answers = await together(...deciders.map((by) => () => room.takeBack(decision, by)));
    expect(outcomes(answers), said(answers)).toEqual({ ok: 1, DECISION_STAYS: 1 });
    expect([await room.pieces(steps[0]), (await room.heldAs(hold)).left]).toEqual([[10, 0, 0, 3], 3]);
    return 'once';
  }), 240_000);
});
