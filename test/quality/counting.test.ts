import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openAside, type Aside } from './aside';

/** Rule 217 of docs/stages/06-quality/design.md: what waits or is held is counted with the rest. */
describe('Counting what waits for inspection and what is held', () => {
  let room: Aside;
  beforeAll(async () => {
    room = await openAside();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(() => room.addsUp());

  const has = (item: string, quantity: number, batch?: string) => room.receive('MAIN', [{ item, quantity, ...(batch ? { batch } : {}) }], { reason: 'opening_stock' });
  const counted = async (...lines: [item: string, quantity: number, batch?: string][]) => {
    const count = await room.startCount();
    for (const line of lines) await room.add(count.id, ...line);
    return count;
  };
  const ADVICE = 'Finish these inspections with the missing goods rejected, and scrap them from the held goods. Then count again.';

  it('EX-06-140 counted: there is enough', async () => {
    await has('PANEL', 100);
    await room.held({ item: 'PANEL', quantity: 20 });
    expect(await room.postCount((await counted(['PANEL', 85])).id)).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 85, held: 20, usable: 65 });
  });

  it('EX-06-140 counted: held goods are gone', async () => {
    await has('PANEL', 100);
    const hold = await room.held({ item: 'PANEL', quantity: 20 });
    const count = await counted(['PANEL', 15]);
    const refused = await room.postCount(count.id);
    expect(refused).toMatchObject({ ok: false, status: 409, code: 'COUNT_BELOW_HELD' });
    expect(refused.message).toContain(ADVICE);
    expect(refused.message).toContain(`The count would leave 15 PANEL-18, but 20 are held (${hold.number}).`);
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 100, held: 20 });
    await room.scrapped(hold, 5);
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 95, held: 15, usable: 80 });
    expect(await room.postCount(count.id)).toMatchObject({ ok: false, code: 'COUNT_AGAIN' });
    await room.enter(count.id, 'PANEL', null);
    await room.enter(count.id, 'PANEL', 15);
    expect(await room.postCount(count.id)).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 15, held: 15, usable: 0 });
  });

  it('EX-06-162 fewer came than the paper says', async () => {
    await has('PANEL', 100);
    const inspection = await room.waits({ item: 'PANEL', quantity: 100 });
    const count = await counted(['PANEL', 90]);
    const refused = await room.postCount(count.id);
    expect(refused).toMatchObject({ ok: false, code: 'COUNT_BELOW_HELD' });
    expect(refused.message).toContain(`The count would leave 90 PANEL-18, but 100 wait for inspection (${inspection.number}).`);
    const hold = await room.finished(inspection, 10);
    await room.scrapped(hold!, 10);
    await room.enter(count.id, 'PANEL', null);
    await room.enter(count.id, 'PANEL', 90);
    expect(await room.postCount(count.id)).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 90, held: 0, waiting: 0, usable: 90 });
    expect(await room.corrections(count.id)).toEqual({});
  });

  it('EX-06-179 a count that leaves less than is reserved: Deliver makes the draft all the same, and it is refused', async () => {
    await has('DESK', 10);
    const order = await room.sold(5);
    expect(await room.postCount((await counted(['DESK', 3])).id)).toMatchObject({ ok: true });
    const { answer, drafts: [draft] } = await room.makes('sales', order);
    expect(draft.lines).toEqual([[`${order.number}/1`, 5, expect.any(String)]]);
    expect(answer.data).not.toHaveProperty('aside');
    expect(await room.postGoods('sales', draft)).toMatchObject({ ok: false, code: 'NOT_ENOUGH_STOCK' });
  });

  it('names every such line, of a batch too, and what moved since the counting counts', async () => {
    await room.batch('GLUE', 'L1', day(30));
    await has('GLUE', 10, 'L1');
    await has('LEG', 30);
    const [waits, held] = [await room.waits({ item: 'GLUE', batch: 'L1', quantity: 4 }), await room.held({ item: 'GLUE', batch: 'L1', quantity: 2.5 })];
    const legs = await room.held({ item: 'LEG', quantity: 8 });
    const count = await counted(['GLUE', 7, 'L1'], ['LEG', 9]);
    await room.issue('MAIN', [{ item: 'GLUE', quantity: 1, batch: 'L1' }]); // 6 are left of what was counted
    const { message } = await room.postCount(count.id);
    expect(message).toContain(`The count would leave 6.000 GLUE of batch L1, but 4.000 wait for inspection (${waits.number}) and 2.500 are held (${held.number}).`);
    expect(message).not.toContain('LEG'); // 9 are more than 8
    await room.enter(count.id, 'LEG', 7);
    expect((await room.postCount(count.id)).message).toContain(`The count would leave 7 LEG, but 8 are held (${legs.number}).`);
  });

  it('where more is missing than there was, that comes first (rule 23)', async () => {
    await has('LEG', 30);
    await room.held({ item: 'LEG', quantity: 8 });
    const count = await counted(['LEG', 2]);
    await room.issue('MAIN', [{ item: 'LEG', quantity: 5 }]);
    expect(await room.postCount(count.id)).toMatchObject({ ok: false, code: 'COUNT_AGAIN' });
    expect((await room.workOut(count.id)).data).toEqual({ outcome: 'count_again', count_again: 'LEG' });
  });

  it('Work Out Differences names the lines, and works out the numbers all the same', async () => {
    await has('PANEL', 100);
    await has('LEG', 30);
    await has('DESK', 5);
    const [waits, held] = [await room.waits({ item: 'PANEL', quantity: 30 }), await room.held({ item: 'PANEL', quantity: 20 })];
    const count = await counted(['PANEL', 45], ['LEG', 29], ['DESK', 5]);
    expect((await room.workOut(count.id)).data).toEqual({ outcome: 'below_held', below_held: `PANEL-18 (${waits.number}, ${held.number})` });
    expect(await room.differences(count.id)).toEqual({ PANEL: [100, -55], LEG: [30, -1], DESK: [5, 0] });
    await room.issue('MAIN', [{ item: 'DESK', quantity: 1 }], { reason: 'scrap' }); // a correction, so rule 22 has it counted again
    expect((await room.workOut(count.id)).data).toEqual({
      outcome: 'count_again_and_below_held', count_again: 'DESK', below_held: `PANEL-18 (${waits.number}, ${held.number})`,
    });
    await room.enter(count.id, 'PANEL', 50);
    expect((await room.workOut(count.id)).data).toEqual({ outcome: 'count_again', count_again: 'DESK' });
  });

  it('a count that finds the same or more is never in the way', async () => {
    await has('LEG', 10);
    await room.held({ item: 'LEG', quantity: 10 });
    expect(await room.postCount((await counted(['LEG', 10])).id)).toMatchObject({ ok: true });
    expect(await room.postCount((await counted(['LEG', 12])).id)).toMatchObject({ ok: true });
    expect(await room.at('LEG')).toMatchObject({ on_hand: 12, held: 10, usable: 2 });
  });
});
