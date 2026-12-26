import { setTimeout as later } from 'node:timers/promises';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Role } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { runReworkRoom } from '../quality/rework-room';

/** Rules 213 and 214 of docs/stages/06-quality/design.md: *Rework* and the issues that it makes, with several people at once. Every race is run twenty times. */
describe('Rework of held goods with several people at once', () => {
  const ROUNDS = 20;
  let room: Awaited<ReturnType<typeof runReworkRoom>>;
  let deciders: User[];
  let clerks: User[];
  beforeAll(async () => {
    room = await runReworkRoom();
    [deciders, clerks] = await Promise.all([room.app.users(20, 'erp_quality_manager'), room.app.users(20, 'erp_stock_clerk')]);
  });
  afterAll(async () => {
    // The database broke no deadlock, also none that was tried again.
    if (room) expect(room.app.serverLog()).not.toMatch(/deadlock/i);
    await room?.close();
  });
  afterEach(async () => {
    await room.addsUp();
    await room.heldAddsUp();
    await room.workAddsUp();
  });

  /** For each round an item of its own, of which 20 are in stock and 8 of those held, and an order that needs 12. */
  let made = 0;
  const held = async () => {
    const item = `REWORK-${++made}`;
    room.know(item, (await room.create('masterData', 'erp_item', { code: item, name: item, base_unit: 'H87', decimals: 0 })).id);
    await room.holds(item, 20);
    const { ok, message, data } = await room.hold(item, 8);
    expect(ok, message).toBe(true);
    const order = await room.work(12, [[item, 1]], { reserve_stock: 'by_hand' });
    return { item, hold: data.id as string, order: order.id };
  };
  const drafted = async (...asked: Parameters<typeof room.rework>) => {
    const { ok, message, data } = await room.rework(...asked);
    expect(ok, message).toBe(true);
    return data.id as string;
  };
  const press = (action: 'post' | 'reverse', issue: string, by: Role | User) => room.press('erp_material_issue', `erp_${action}_material_issue`, issue, by);
  const stock = async (item: string) => {
    const { on_hand, held: put, usable } = await room.at(item);
    return [on_hand, put, usable];
  };

  it('its draft is posted while the hold is decided otherwise: one of the two finds less', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const otherwise = (['scrap', 'good', 'use', 'again'] as const)[round % 4];
      const { item, hold, order } = await held();
      const draft = await drafted(hold, order, 6);
      const params = { note: 'As good as new', ...(otherwise === 'again' ? { plan: room.idOf('LOOK') } : {}) };
      // To post takes longer than to decide, so the decision begins a little later each time. Without that it always came first.
      const [posted, decided] = await Promise.all([press('post', draft, clerks[round]), later(20 * round).then(() => room.decide(hold, otherwise, 5, params, deciders[round]))]);
      expect([posted.ok, decided.ok].filter(Boolean), `${otherwise}: ${posted.message} ${decided.message}`).toHaveLength(1);
      expect(posted.ok ? decided.code : posted.code).toBe(posted.ok ? 'HOLD_HAS_LESS' : 'HELD_GOODS_GONE');
      const left = posted.ok ? 2 : 3;
      expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left });
      expect((await stock(item))[1]).toBe(left);
      expect(await room.materialsOf(order)).toEqual([[item, posted.ok ? 6 : 0, posted.ok ? 6 : 12, 0]]);
      expect((await room.decisionsOn(hold)).map(({ quantity }) => quantity)).toEqual([posted.ok ? 6 : 5]);
    }
  }, 300_000);

  it('two drafts of one hold are made at once, of one kind or of both, and share what is left', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { hold, order } = await held();
      const back = (by: User) => room.decide(hold, 'back', 5, { supplier: room.idOf('BOARDMILL') }, by);
      const answers = await Promise.all([room.rework(hold, order, 5, {}, deciders[0]), round % 2 ? back(deciders[1]) : room.rework(hold, order, 5, {}, deciders[1])]);
      expect(outcomes(answers), answers.map(({ message }) => message).join('\n')).toEqual({ ok: 1, HOLD_HAS_LESS: 1 });
      const rest = await room.rework(hold, order);
      expect((await room.issues.lines(rest.data.id)).map(({ quantity }) => Number(quantity))).toEqual([3]);
    }
  }, 300_000);

  it('two drafts of one hold are posted at once, for two orders or for one and the supplier, and no more leaves than is held', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { item, hold, order } = await held();
      const issue = await drafted(hold, order, 4);
      const toSupplier = round % 2 === 1;
      const second = toSupplier
        ? (await room.decide(hold, 'back', 4, { supplier: room.idOf('BOARDMILL') })).data.id
        : await drafted(hold, (await room.work(12, [[item, 1]], { reserve_stock: 'by_hand' })).id, 4);
      // One of them is gone before: 2 fewer are left than the two drafts have.
      expect(await room.decide(hold, 'good', 2)).toMatchObject({ ok: true });
      const answers = await Promise.all([press('post', issue, clerks[0]), toSupplier ? room.post(second, clerks[1]) : press('post', second, clerks[1])]);
      expect(outcomes(answers), answers.map(({ message }) => message).join('\n')).toEqual({ ok: 1, HELD_GOODS_GONE: 1 });
      expect(await stock(item)).toEqual([16, 2, 14]);
      expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 2 });
    }
  }, 300_000);

  it('its issue is reversed beside a decision: both happen, and what comes back is held', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { item, hold, order } = await held();
      const issue = await drafted(hold, order, 5);
      expect(await press('post', issue, 'clerk')).toMatchObject({ ok: true });
      const answers = await Promise.all([press('reverse', issue, 'manager'), room.decide(hold, round % 2 ? 'scrap' : 'good', 3, {}, deciders[round])]);
      expect(outcomes(answers), answers.map(({ message }) => message).join('\n')).toEqual({ ok: 2 });
      expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 5 });
      expect(await stock(item)).toEqual(round % 2 ? [17, 5, 12] : [20, 5, 15]);
      expect((await room.decisionsOn(hold)).map(({ decision, taken_back }) => [decision, taken_back])).toEqual([['rework', true], [round % 2 ? 'scrap' : 'good_after_all', false]]);
      expect(await room.materialsOf(order)).toEqual([[item, 0, 12, 0]]);
    }
  }, 300_000);

  it('ten people issue the same goods while a rework of them is posted, and get nothing of what is held', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { item, hold, order } = await held();
      const issues = await Promise.all(clerks.slice(0, 5).map((by) => room.issues.draftIssue(order, { lines: [{ item, quantity: 3 }] }, by)));
      const others = await Promise.all(clerks.slice(5, 10).map((by) => room.draft({ type: 'issue', from: 'MAIN', lines: [{ item, quantity: 3 }] }, by)));
      const rework = await drafted(hold, order);
      const [taken, posted] = await Promise.all([
        allAtOnce(clerks.slice(0, 10), (by, i) => (i < 5 ? press('post', issues[i], by) : room.post(others[i - 5].id, by))), press('post', rework, 'manager'),
      ]);
      expect(posted.ok, posted.message).toBe(true);
      // 12 are usable, however the held ones leave meanwhile.
      expect(outcomes(taken), `round ${round}`).toEqual({ ok: 4, NOT_ENOUGH_STOCK: 6 });
      expect(await stock(item)).toEqual([0, 0, 0]);
      expect(await room.heldAs(hold)).toMatchObject({ status: 'decided', left: 0 });
    }
  }, 600_000);

  it('the order is reopened while a rework is made for it: no draft is made for an order that is being changed', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { hold, order } = await held();
      const [reworked, reopened] = await Promise.all([room.rework(hold, order, 3, {}, deciders[round]), room.press('erp_work_order', 'erp_reopen_work_order', order, 'production')]);
      expect(reopened.ok, reopened.message).toBe(true);
      if (!reworked.ok) expect(reworked.code, reworked.message).toBe('WORK_ORDER_NOT_RELEASED');
      expect(await room.rows('erp_material_issue', { work_order: order })).toHaveLength(reworked.ok ? 1 : 0);
    }
  }, 300_000);
});
