import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { outcomes } from '../kit/concurrency';
import { runBackRoom } from './back-room';

describe('Goods of a rework that come back while a document of theirs is reversed', () => {
  let room: Awaited<ReturnType<typeof runBackRoom>>;
  beforeAll(async () => {
    room = await runBackRoom();
  });
  afterAll(() => room?.closeAfterRaces());
  afterEach(() => room.addsUpAfterRaces());

  it('a return is reversed while what it brought is decided: one of the two finds less', async () => {
    await room.rounds(async () => {
      const ready = await room.out();
      const draft = await room.back(ready.order, 4);
      expect(await room.act('post', draft, 'clerk')).toMatchObject({ ok: true });
      return { ...ready, draft };
    }, async ({ item, hold, draft }) => {
      const answers = await Promise.all([room.act('reverse', draft, 'manager'), room.decide(hold, 'scrap', 5, {}, room.deciders[0])]);
      const [reversed, scrapped] = answers;
      expect([reversed.ok, scrapped.ok].filter(Boolean), room.says(answers)).toHaveLength(1);
      expect(reversed.ok ? scrapped.code : reversed.code).toBe(reversed.ok ? 'HOLD_HAS_LESS' : 'HELD_GOODS_GONE');
      expect(await room.stock(item)).toEqual(reversed.ok ? [12, 2, 10] : [11, 1, 10]);
      expect(await room.reworks(hold)).toEqual(reversed.ok ? [[3, false], [3, false]] : [[2, false], [0, true]]);
    });
  }, 300_000);

  it('an issue is reversed while its goods come back: one of the two is refused, and the goods are held once', async () => {
    await room.rounds(async () => {
      const ready = await room.out();
      return { ...ready, draft: await room.back(ready.order, 4) };
    }, async ({ item, hold, draft, issues }) => {
      const answers = await Promise.all([room.act('post', draft, room.clerks[0]), room.act('reverse', issues[1], 'manager')]);
      const [posted, reversed] = answers;
      expect(outcomes(answers), room.says(answers)).toEqual({ ok: 1, OUT_FROM_HOLD: 1 });
      expect(posted.ok).toBe(!reversed.ok);
      expect(await room.stock(item)).toEqual(posted.ok ? [16, 6, 10] : [15, 5, 10]);
      expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: posted.ok ? 6 : 5 });
    });
  }, 300_000);
});
