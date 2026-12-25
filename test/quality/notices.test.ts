import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { openHeldRoom } from './held-room';

const HOLD = 'erp_hold';
const ok = { ok: true };
const system = { context: { isSystem: true } };

/** The room of held goods with the inbox of everybody, in a company that has chosen its language or none. */
const openNotices = async (language?: string) => {
  const room = await openHeldRoom();
  const engine = room.stack.kernel.getService<any>('objectql');
  if (language) {
    const answer = await room.stack.raw('/api/settings/localization', {
      method: 'PUT', headers: { 'content-type': 'application/json', authorization: `Bearer ${await room.stack.signIn()}` }, body: JSON.stringify({ locale: language }),
    });
    expect(answer.status, await answer.text()).toBe(200);
  }
  const [{ user_id: owner }] = await room.rows('sys_member', { role: 'owner' });
  const names = new Map([...Object.entries(room.people).map(([name, id]) => [id, name] as const), [owner, 'ADMIN'] as const]);
  const forget = () => engine.delete('sys_inbox_message', { where: { id: { $ne: null } }, multi: true, ...system });
  return {
    ...room,
    engine,
    /** What came into the inboxes since the last look, once the flow of every hold is through. */
    async news() {
      await vi.waitFor(async () => {
        const untold = (await room.rows(HOLD)).filter(({ created_by, responsible, notice_title }) => !(responsible && created_by === responsible) && !notice_title);
        expect(untold.map(({ hold_number }) => hold_number)).toEqual([]);
        expect((await room.rows('sys_notification_delivery')).filter(({ status }) => status !== 'success')).toEqual([]);
      }, { timeout: 10_000 });
      const messages = (await room.rows('sys_inbox_message')).map(({ user_id, title, body_md, action_url }) => ({ to: names.get(user_id) ?? user_id, title, message: body_md, opens: action_url }));
      await forget();
      return messages.sort((a, b) => (`${a.title} ${a.to}` < `${b.title} ${b.to}` ? -1 : 1));
    },
    async empty() {
      await room.empty();
      await forget();
    },
    setBanned: (id: string, banned: boolean) => engine.update('sys_user', { id, banned }, system),
    numberOf: async (hold: string) => (await room.rows(HOLD, { id: hold }))[0].hold_number as string,
  };
};
type Notices = Awaited<ReturnType<typeof openNotices>>;
const opens = (hold: string) => `/${HOLD}/${hold}`;
const NOBODY = '\u2003This goes to the administrators because nobody who is responsible for these goods can read it. See to the inspection plan of the item, or the keeper of the warehouse.';

/** Rule 220 of docs/stages/06-quality/design.md: what comes to whose inbox. Over random stories the second calculation says the same: held-stories.test.ts. */
describe('Notices of held goods', () => {
  let room: Notices;
  beforeAll(async () => {
    room = await openNotices();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());

  /** An inspection of 100 PANEL that is finished with so many rejected. Answers its hold. */
  const finished = async (rejected: number, by: 'inspector' | 'qualityManager' = 'inspector') => {
    const { lines } = await room.receipt('PANEL', 100);
    const [{ id }] = await room.inspections({ source_line: lines[0] });
    return (await room.finished(id, rejected, by)).hold_id as string;
  };

  it('EX-06-167 Who hears of it', async () => {
    const theInspectors = await finished(2);
    await finished(0);
    await finished(1, 'qualityManager');
    await room.holds('LEG', 10);
    // Not by the clerk of these tests: that is Ben.
    const aside = await room.hold('LEG', 6, { by: 'manager', what_is_wrong: 'They are bent' });
    expect(aside).toMatchObject(ok);
    expect((await room.news()).map(({ to, opens }) => [to, opens]).sort()).toEqual([['Ana', opens(theInspectors)], ['Ben', opens(aside.data.id)]]);
  });

  it('the keeper is not told of what they put aside themselves', async () => {
    await room.holds('LEG', 10);
    expect(await room.hold('LEG', 6, { by: 'clerk' })).toMatchObject(ok);
    expect(await room.news()).toEqual([]);
  });

  it('it says what is held, how much of it and what is wrong, and opens the hold', async () => {
    await room.holds('LEG', 10);
    const { data: { id } } = await room.hold('LEG', 6, { by: 'manager', what_is_wrong: 'They are bent' });
    expect(await room.news()).toEqual([{ to: 'Ben', title: `${await room.numberOf(id)}: Leg is held`, message: '6 LEG wait for a decision. They are bent', opens: opens(id) }]);
    // What is wrong may be left out.
    const { data: { id: silent } } = await room.hold('LEG', 1, { by: 'manager' });
    expect(await room.news()).toEqual([{ to: 'Ben', title: `${await room.numberOf(silent)}: Leg is held`, message: '1 LEG wait for a decision. ', opens: opens(silent) }]);
  });

  it('goods with a plan are put aside for whoever is responsible for it, and not for the keeper', async () => {
    await room.holds('PANEL', 10);
    const { data: { id } } = await room.hold('PANEL', 2, { by: 'clerk' });
    expect((await room.news()).map(({ to, opens }) => [to, opens])).toEqual([['Ana', opens(id)]]);
  });

  it('nobody is told that something waits, nor of a decision or of what was reversed', async () => {
    const receipt = await room.receipt('PANEL', 100);
    const { hold } = await room.finishedOf(receipt.lines[0], 20);
    expect(await room.news()).toHaveLength(1);
    expect(await room.decide(hold, 'good', 5)).toMatchObject(ok);
    expect(await room.decide(hold, 'again', 5)).toMatchObject(ok);
    expect(await room.news()).toEqual([]);
    const other = await room.receipt('PANEL', 10);
    await room.finishedOf(other.lines[0], 1);
    await room.news();
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', other.id, 'manager')).toMatchObject(ok);
    expect(await room.news()).toEqual([]);
  });

  it('is not told when the goods are not held after all', async () => {
    await expect(room.engine.transaction(async (context: object) => {
      await room.engine.insert(HOLD, { kind: 'goods', status: 'open', item: room.idOf('LEG'), warehouse: room.idOf('MAIN'), quantity: 1, left_quantity: 1, unit: 'H87', reason: 'other', responsible: room.people.Ana }, { context: { ...context, isSystem: true } });
      throw new Error('and back');
    })).rejects.toThrow('and back');
    expect([await room.rows(HOLD), await room.news()]).toEqual([[], []]);
  });

  describe('someone who cannot read it is replaced by the administrators', () => {
    it('who is banned', async () => {
      try {
        await room.setBanned(room.people.Ana, true);
        const hold = await finished(2);
        expect(await room.news()).toEqual([{ to: 'ADMIN', title: `${await room.numberOf(hold)}: Panel, 18 mm is held`, message: `2 PANEL-18 wait for a decision. ${NOBODY}`, opens: opens(hold) }]);
        expect(await room.heldAs(hold)).toMatchObject({ responsible: null });
      } finally {
        await room.setBanned(room.people.Ana, false);
      }
    });

    // Last, because leaving signs them out.
    it('who is no longer a member', async () => {
      await room.holds('LEG', 10);
      const [membership] = await room.rows('sys_member', { user_id: room.people.Ben });
      await room.engine.delete('sys_member', { where: { id: membership.id }, ...system });
      const { data: { id } } = await room.hold('LEG', 1, { by: 'manager' });
      expect((await room.news()).map(({ to, opens }) => [to, opens])).toEqual([['ADMIN', opens(id)]]);
    });
  });
});

describe('Notices of held goods where the company speaks Chinese', () => {
  let room: Notices;
  beforeAll(async () => {
    room = await openNotices('zh-Hans');
  });
  afterAll(() => room?.close());

  it('are in Chinese, also why they come to the administrators', async () => {
    await room.holds('LEG', 10);
    const { data: { id } } = await room.hold('LEG', 6, { by: 'manager', what_is_wrong: '弯了' });
    expect(await room.news()).toEqual([{ to: 'Ben', title: `${await room.numberOf(id)}：Leg 已扣留`, message: 'LEG 有 6 等待决定。弯了', opens: opens(id) }]);
    await room.setBanned(room.people.Ben, true);
    const { data: { id: nobodys } } = await room.hold('LEG', 1, { by: 'manager' });
    expect(await room.news()).toEqual([{
      to: 'ADMIN', title: `${await room.numberOf(nobodys)}：Leg 已扣留`, opens: opens(nobodys),
      message: 'LEG 有 1 等待决定。\u2003这些货物没有可以接收通知的负责人，因此通知了管理员。请检查物料的检验方案，或仓库的负责人。',
    }]);
  });
});
