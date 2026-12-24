import { expect, vi } from 'vitest';
import { openJobs } from '../jobs/bench';

/** The buttons of maintenance jobs and the hourly check, with the inbox of everybody, in a company that has chosen its language or none. */
export const openNotices = async (language?: string) => {
  const room = await openJobs();
  const engine = room.stack.kernel.getService<any>('objectql');
  const owner = await room.stack.signIn();
  if (language) {
    const answer = await room.stack.raw('/api/settings/localization', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${owner}` },
      body: JSON.stringify({ locale: language }),
    });
    expect(answer.status, await answer.text()).toBe(200);
  }
  // Dana, Priya and Marcus by their names, and everybody else by what they are: employee, or the address of the administrator.
  const names = new Map<string, string>((await room.rows('sys_user')).map(({ id, email }) => [id, email.replace('@example.com', '')]));
  for (const [person, id] of Object.entries(room.people)) names.set(id, person);
  const forget = (object: string) => engine.delete(object, { where: { id: { $ne: null } }, multi: true, context: { isSystem: true } });
  return {
    ...room,
    engine,
    owner,
    /** Waits until every notice is sent. Answers who has read what since the last look, by title and then by name, and with the job or the draft that it opens. */
    async news() {
      await vi.waitFor(async () => {
        expect((await room.rows('erp_maintenance_notice')).filter(({ told }) => !told)).toEqual([]);
        // The platform brings what the flow has sent to the inboxes a moment later.
        expect((await room.rows('sys_notification_delivery')).filter(({ status }) => status !== 'success')).toEqual([]);
      }, { timeout: 10_000 });
      const messages = (await room.rows('sys_inbox_message')).map(({ user_id, title, body_md, action_url }) => ({
        to: names.get(user_id) ?? user_id, title: title as string, message: body_md as string, opens: action_url as string,
      }));
      await forget('sys_inbox_message');
      return messages.sort((a, b) => (`${a.title} ${a.to}` < `${b.title} ${b.to}` ? -1 : 1));
    },
    async empty() {
      await room.empty();
      await forget('sys_inbox_message');
    },
  };
};
export type Notices = Awaited<ReturnType<typeof openNotices>>;
/** Who has got something, and its title. */
export const titles = (news: Awaited<ReturnType<Notices['news']>>) => news.map(({ to, title }) => `${to}: ${title}`);
