import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { openGoods } from '../orders/goods/acts';
import { requesting } from './acts';

/** docs/stages/02/design.md, *Who may do what*: the writer of a request gets a notice when it is rejected, with the reason. */
let room: Awaited<ReturnType<typeof openGoods>> & ReturnType<typeof requesting>;
beforeAll(async () => {
  const goods = await openGoods();
  room = { ...goods, ...requesting(goods) };
});
afterAll(() => room?.close());

const notices = async () => {
  const users = new Map((await room.rows('sys_user')).map(({ id, email }) => [id, email]));
  return (await room.rows('sys_inbox_message')).map(({ user_id, title, body_md, source_id }) => ({ to: users.get(user_id), title, message: body_md, about: source_id }));
};
const rejected = async (reason: string) => {
  const request = await room.requested([['DESK', 2]]);
  await room.asks('reject', request.id, { reason });
  return request;
};

it('tells the writer why, and nobody of a request that stays, is closed or is withdrawn', async () => {
  const ordered = await room.requested([['DESK', 2]]);
  await room.order(ordered.lines, 'MILL');
  expect(await room.ask('reject', ordered.id, { reason: 'No' })).toMatchObject({ ok: false });
  await room.asks('close', ordered.id);
  const withdrawn = await room.requested([['DESK', 2]]);
  await room.asks('withdraw', withdrawn.id);
  const { id, number } = await rejected('There are three in the cellar.');
  await vi.waitFor(async () => expect(await notices()).toHaveLength(1), 5_000);
  expect(await notices()).toMatchObject([{ to: 'employee@example.com', title: `${number} was rejected`, message: 'There are three in the cellar.' }]);
  const [{ action_url }] = await room.rows('sys_inbox_message');
  expect(action_url).toContain(id);
});

it('says so in the language of the company', async () => {
  const answer = await room.stack.raw('/api/settings/localization', {
    method: 'PUT',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${await room.stack.signIn()}` },
    body: JSON.stringify({ locale: 'zh-CN' }),
  });
  expect(answer.status, await answer.text()).toBe(200);
  const { number } = await rejected('仓库里还有三张。');
  await vi.waitFor(async () => expect(await notices()).toHaveLength(2), 5_000);
  expect((await notices()).map(({ title }) => title)).toContain(`${number} 已驳回`);
});
