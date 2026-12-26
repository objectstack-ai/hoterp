import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { outcomes } from '../kit/concurrency';
import { runBackRoom } from './back-room';

describe('Goods of a rework that come back with several people at once', () => {
  let room: Awaited<ReturnType<typeof runBackRoom>>;
  beforeAll(async () => {
    room = await runBackRoom();
  });
  afterAll(() => room?.closeAfterRaces());
  afterEach(() => room.addsUpAfterRaces());

  it('a return beside a decision on the same hold: both happen, and nothing is held twice or lost', async () => {
    await room.rounds(async () => {
      const ready = await room.out();
      return { ...ready, draft: await room.back(ready.order, 4) };
    }, async ({ item, hold, draft }, round) => {
      const otherwise = (['scrap', 'good', 'use', 'again'] as const)[round % 4];
      const params = { note: 'As good as new', ...(otherwise === 'again' ? { plan: room.idOf('LOOK') } : {}) };
      const answers = await Promise.all([room.act('post', draft, room.clerks[0]), room.decide(hold, otherwise, 2, params, room.deciders[0])]);
      expect(outcomes(answers), room.says(answers)).toEqual({ ok: 2 });
      // Two were left and are decided, and four are back.
      expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 4 });
      expect((await room.stock(item)).slice(0, 2)).toEqual([otherwise === 'scrap' ? 14 : 16, 4]);
      expect(await room.reworks(hold)).toEqual([[2, false], [0, true]]);
    });
  }, 300_000);

  it('two returns to one hold at once: as much comes back as both bring', async () => {
    await room.rounds(async () => {
      const ready = await room.out();
      return { ...ready, drafts: [await room.back(ready.order, 2), await room.back(ready.order, 3)] };
    }, async ({ item, hold, drafts }) => {
      const answers = await Promise.all(drafts.map((draft, i) => room.act('post', draft, room.clerks[i])));
      expect(outcomes(answers), room.says(answers)).toEqual({ ok: 2 });
      expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 7 });
      expect(await room.stock(item)).toEqual([17, 7, 10]);
      expect(await room.reworks(hold)).toEqual([[1, false], [0, true]]);
      // And both are reversed at once: each puts back what it took.
      const reversals = await Promise.all(drafts.map((draft) => room.act('reverse', draft, 'manager')));
      expect(outcomes(reversals), room.says(reversals)).toEqual({ ok: 2 });
      expect(await room.stock(item)).toEqual([12, 2, 10]);
      expect(await room.reworks(hold)).toEqual([[3, false], [3, false]]);
    });
  }, 300_000);

  it('two returns at once that together bring more than can come back: one of them is refused', async () => {
    await room.rounds(async (round) => {
      const { item, hold, order, issues } = await room.out();
      const drafts: string[] = [];
      // Two were issued without the hold, and each brings back two.
      const byHand = round % 2 === 1;
      if (byHand) for (let i = 0; i < 2; i++) drafts.push(await room.issues.draftIssue(order, { kind: 'return', lines: [{ item, quantity: 2 }] }));
      else {
        // All six are on the way back to the hold, and then one issue is reversed: three are out.
        await room.issues.issued(order, [{ item, quantity: 2 }]);
        for (let i = 0; i < 2; i++) drafts.push(await room.back(order, 3));
        expect(await room.act('reverse', issues[1], 'manager')).toMatchObject({ ok: true });
      }
      return { item, hold, drafts, byHand };
    }, async ({ item, hold, drafts, byHand }) => {
      const answers = await Promise.all(drafts.map((draft, i) => room.act('post', draft, room.clerks[i])));
      expect(outcomes(answers), room.says(answers)).toEqual({ ok: 1, OUT_FROM_HOLD: 1 });
      expect(await room.stock(item)).toEqual(byHand ? [14, 2, 12] : [16, 8, 8]);
      expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: byHand ? 2 : 8 });
    });
  }, 300_000);
});
