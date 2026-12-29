import assert from 'node:assert/strict';
import type { Answer } from '../kit/app';

interface Room {
  stack: { signIn(): Promise<string>; apiAs(token: string, method: string, path: string, body?: unknown): Promise<Response> };
  rows(object: string, where?: Record<string, unknown>): Promise<Record<string, any>[]>;
}
/** The owner of the installation, who alone restores from the recycle bin, and here enters, changes and deletes everything else too. */
export const ownerOf = async (room: Room) => {
  const token = await room.stack.signIn();
  const call = async (method: string, path: string, body?: unknown): Promise<Answer> => {
    const response = await room.stack.apiAs(token, method, `/data/${path}`, body);
    const json = await response.json().catch(() => ({}));
    if (response.ok && json.success !== false) return { ok: true, status: response.status, data: json.data ?? json };
    const error = typeof json.error === 'object' ? json.error : { code: json.code, message: json.message ?? json.error };
    return { ok: false, status: response.status, code: error.declaredCode ?? error.code, message: error.userMessage ?? error.message };
  };
  const done = async (answer: Promise<Answer>) => {
    const { ok, status, message, data } = await answer;
    assert.ok(ok, `${status} ${message}`);
    return data;
  };
  return {
    async enter(object: string, values: Record<string, unknown>): Promise<string> {
      const made = await done(call('POST', object, values));
      return (made.record ?? made).id;
    },
    change: (object: string, id: string, values: Record<string, unknown>) => done(call('PATCH', `${object}/${id}`, values)),
    remove: (object: string, id: string) => done(call('DELETE', `${object}/${id}`)),
    async restore(object: string, id: string): Promise<Answer> {
      const [entry] = await room.rows('sys_recycle_bin', { object_name: object, record_id: id });
      assert.ok(entry, 'It is not in the recycle bin');
      return call('POST', `${object}/recycle-bin/${entry.id}/restore`, {});
    },
    one: async (object: string, id: string) => (await room.rows(object, { id }))[0],
  };
};
