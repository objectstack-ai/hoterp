import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Role } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { outcomes } from '../kit/concurrency';
import { runReworkRoom } from '../quality/rework-room';

/** The end of rule 214 of docs/stages/06-quality/design.md: goods of a rework that come back, with several people at once. Every race is run twenty times. */
describe('Goods of a rework that come back with several people at once', () => {
  const ROUNDS = 20;
  let room: Awaited<ReturnType<typeof runReworkRoom>>;
  let deciders: User[];
  let clerks: User[];
  beforeAll(async () => {
    room = await runReworkRoom();
    [deciders, clerks] = await Promise.all([room.app.users(4, 'erp_quality_manager'), room.app.users(4, 'erp_stock_clerk')]);
  });
  afterAll(async () => {
    if (room) expect(room.app.serverLog()).not.toMatch(/deadlock/i);
    await room?.close();
  });
  afterEach(async () => {
    await room.addsUp();
    await room.heldAddsUp();
    await room.workAddsUp();
    await room.reworkAddsUp();
  });

  const press = (action: 'post' | 'reverse', issue: string, by: Role | User) => room.press('erp_material_issue', `erp_${action}_material_issue`, issue, by);
  const drafted = async (hold: string, order: string, quantity: number) => {
    const { ok, message, data } = await room.rework(hold, order, quantity);
    expect(ok, message).toBe(true);
    return data.id as string;
  };
  /**
   * For each round an item of its own, of which 20 are in stock and 8 of those held, and an order that needs 12: 6 of the held ones are out with it, by two decisions of 3, and 2 others are
   * issued.
   */
  let made = 0;
  const out = async () => {
    const item = `BACK-${++made}`;
    room.know(item, (await room.create('masterData', 'erp_item', { code: item, name: item, base_unit: 'H87', decimals: 0 })).id);
    await room.holds(item, 20);
    const { ok, message, data } = await room.hold(item, 8);
    expect(ok, message).toBe(true);
    const { id: order } = await room.work(12, [[item, 1]], { reserve_stock: 'by_hand' });
    const issues: string[] = [];
    for (let i = 0; i < 2; i++) {
      issues.push(await drafted(data.id, order, 3));
      expect(await press('post', issues[i], 'clerk')).toMatchObject({ ok: true });
    }
    await room.issues.issued(order, [{ item, quantity: 2 }]);
    return { item, hold: data.id as string, order, issues };
  };
  const rounds = async <Ready>(prepare: (round: number) => Promise<Ready>, race: (ready: Ready, round: number) => Promise<void>) => {
    for (let round = 0; round < ROUNDS; round++) await race(await prepare(round), round);
  };
  /** *Return*, with the line of the hold lowered and the other deleted. Two of them can be there at once: the second has what the first leaves. */
  const back = async (order: string, quantity: number) => {
    const { id, ...refusal } = await room.issues.returnMaterials(order);
    expect(refusal.code, refusal.message).toBeUndefined();
    const [ofHold, ...others] = await room.issues.lines(id);
    expect(ofHold.hold).toBeTruthy();
    expect(await room.call('clerk', 'PATCH', `/data/erp_material_issue_line/${ofHold.id}`, { quantity })).toMatchObject({ ok: true });
    for (const other of others) expect(await room.call('clerk', 'DELETE', `/data/erp_material_issue_line/${other.id}`)).toMatchObject({ ok: true });
    return id as string;
  };
  const stock = async (item: string) => {
    const { on_hand, held, usable } = await room.at(item);
    return [on_hand, held, usable];
  };
  const reworks = async (hold: string) => (await room.decisionsOn(hold)).filter(({ decision }) => decision === 'rework').map(({ quantity, taken_back }) => [quantity, taken_back]);
  const says = (answers: { message?: string }[]) => answers.map(({ message }) => message).join('\n');

  it('a return beside a decision on the same hold: both happen, and nothing is held twice or lost', async () => {
    await rounds(async () => {
      const ready = await out();
      return { ...ready, draft: await back(ready.order, 4) };
    }, async ({ item, hold, draft }, round) => {
      const otherwise = (['scrap', 'good', 'use', 'again'] as const)[round % 4];
      const params = { note: 'As good as new', ...(otherwise === 'again' ? { plan: room.idOf('LOOK') } : {}) };
      const answers = await Promise.all([press('post', draft, clerks[0]), room.decide(hold, otherwise, 2, params, deciders[0])]);
      expect(outcomes(answers), says(answers)).toEqual({ ok: 2 });
      // Two were left and are decided, and four are back.
      expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 4 });
      expect((await stock(item)).slice(0, 2)).toEqual([otherwise === 'scrap' ? 14 : 16, 4]);
      expect(await reworks(hold)).toEqual([[2, false], [0, true]]);
    });
  }, 300_000);

  it('two returns to one hold at once: as much comes back as both bring', async () => {
    await rounds(async () => {
      const ready = await out();
      return { ...ready, drafts: [await back(ready.order, 2), await back(ready.order, 3)] };
    }, async ({ item, hold, drafts }) => {
      const answers = await Promise.all(drafts.map((draft, i) => press('post', draft, clerks[i])));
      expect(outcomes(answers), says(answers)).toEqual({ ok: 2 });
      expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 7 });
      expect(await stock(item)).toEqual([17, 7, 10]);
      expect(await reworks(hold)).toEqual([[1, false], [0, true]]);
      // And both are reversed at once: each puts back what it took.
      const reversals = await Promise.all(drafts.map((draft) => press('reverse', draft, 'manager')));
      expect(outcomes(reversals), says(reversals)).toEqual({ ok: 2 });
      expect(await stock(item)).toEqual([12, 2, 10]);
      expect(await reworks(hold)).toEqual([[3, false], [3, false]]);
    });
  }, 300_000);

  it('two returns at once that together bring more than can come back: one of them is refused', async () => {
    await rounds(async (round) => {
      const { item, hold, order, issues } = await out();
      const drafts: string[] = [];
      // Two were issued without the hold, and each brings back two.
      const byHand = round % 2 === 1;
      if (byHand) for (let i = 0; i < 2; i++) drafts.push(await room.issues.draftIssue(order, { kind: 'return', lines: [{ item, quantity: 2 }] }));
      else {
        // All six are on the way back to the hold, and then one issue is reversed: three are out.
        await room.issues.issued(order, [{ item, quantity: 2 }]);
        for (let i = 0; i < 2; i++) drafts.push(await back(order, 3));
        expect(await press('reverse', issues[1], 'manager')).toMatchObject({ ok: true });
      }
      return { item, hold, drafts, byHand };
    }, async ({ item, hold, drafts, byHand }) => {
      const answers = await Promise.all(drafts.map((draft, i) => press('post', draft, clerks[i])));
      expect(outcomes(answers), says(answers)).toEqual({ ok: 1, OUT_FROM_HOLD: 1 });
      expect(await stock(item)).toEqual(byHand ? [14, 2, 12] : [16, 8, 8]);
      expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: byHand ? 2 : 8 });
    });
  }, 300_000);

  it('a return is reversed while what it brought is decided: one of the two finds less', async () => {
    await rounds(async () => {
      const ready = await out();
      const draft = await back(ready.order, 4);
      expect(await press('post', draft, 'clerk')).toMatchObject({ ok: true });
      return { ...ready, draft };
    }, async ({ item, hold, draft }) => {
      const answers = await Promise.all([press('reverse', draft, 'manager'), room.decide(hold, 'scrap', 5, {}, deciders[0])]);
      const [reversed, scrapped] = answers;
      expect([reversed.ok, scrapped.ok].filter(Boolean), says(answers)).toHaveLength(1);
      expect(reversed.ok ? scrapped.code : reversed.code).toBe(reversed.ok ? 'HOLD_HAS_LESS' : 'HELD_GOODS_GONE');
      expect(await stock(item)).toEqual(reversed.ok ? [12, 2, 10] : [11, 1, 10]);
      expect(await reworks(hold)).toEqual(reversed.ok ? [[3, false], [3, false]] : [[2, false], [0, true]]);
    });
  }, 300_000);

  it('an issue is reversed while its goods come back: one of the two is refused, and the goods are held once', async () => {
    await rounds(async () => {
      const ready = await out();
      return { ...ready, draft: await back(ready.order, 4) };
    }, async ({ item, hold, draft, issues }) => {
      const answers = await Promise.all([press('post', draft, clerks[0]), press('reverse', issues[1], 'manager')]);
      const [posted, reversed] = answers;
      expect(outcomes(answers), says(answers)).toEqual({ ok: 1, OUT_FROM_HOLD: 1 });
      expect(posted.ok).toBe(!reversed.ok);
      expect(await stock(item)).toEqual(posted.ok ? [16, 6, 10] : [15, 5, 10]);
      expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: posted.ok ? 6 : 5 });
    });
  }, 300_000);
});
