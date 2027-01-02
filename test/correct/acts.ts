import assert from 'node:assert/strict';
import type { Role } from '../fixtures/stock-company';
import type { Answer, User } from '../kit/app';

type Room = {
  press: (object: string, action: string, id: string, by: Role | User, params?: Record<string, unknown>) => Promise<Answer>;
  call: (as: Role | User, method: string, path: string, body?: unknown) => Promise<Answer>;
  rows: (object: string, where?: Record<string, unknown>) => Promise<Record<string, any>[]>;
};
const BY_MONEY = /_bill$|_payment$/;

/** What the tests of *Correct* say on top of any room: rules 408 to 410 of docs/stages/07/design.md. */
export const correcting = ({ press, call, rows }: Room) => {
  const by = (object: string): Role => (BY_MONEY.test(object) ? 'accountsManager' : 'manager');
  const acts = {
    correct: (object: string, { id }: { id: string }, date?: string, as: Role | User = by(object)) =>
      press(object, `erp_correct_${object.slice('erp_'.length)}`, id, as, date ? { date } : {}),
    /** Corrects, and fails the test when it is refused. Answers the document, its reversal and the draft as they are stored, and what the button said. */
    async corrected(object: string, document: { id: string }, date?: string) {
      const answer = await acts.correct(object, document, date);
      if (!answer.ok) assert.fail(`correct: ${answer.status} ${answer.code} ${answer.message}`);
      const [original] = await rows(object, { id: document.id });
      const [reversal] = await rows(object, { reverses: document.id });
      const [draft] = await rows(object, { corrects: document.id });
      const lines = (await rows(`${object}_line`, { [object.slice('erp_'.length)]: draft.id })).sort((a, b) => a.line_number - b.line_number);
      assert.equal(original.corrected_by, draft.id);
      assert.deepEqual([original.status, reversal.status, draft.status], ['reversed', 'reversal', 'draft']);
      return { original, reversal, draft, lines, said: answer.data };
    },
    /** What the window says before anybody presses. */
    async proposed(object: string, { id }: { id: string }, as: Role | User = by(object)) {
      const answer = await call(as, 'GET', `/data/erp_correction?document_object=${object}&document=${id}&top=1`);
      assert.ok(answer.ok, answer.message);
      const [found] = answer.data.records as Record<string, any>[];
      return found && { date: found.proposed_date as string, counted: found.counted as string | null, left: found.left_since as string | null, ...(found.left_since_closed ? { left_closed: found.left_since_closed as string } : {}) };
    },
  };
  return acts;
};
