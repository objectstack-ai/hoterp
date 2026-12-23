import type { Answer, User } from './app';

/** Every user makes their call at the same moment. Resolves when all have been answered. */
export const allAtOnce = (users: User[], call: (user: User, index: number) => Promise<Answer>) => Promise.all(users.map(call));

/** How many calls ended how: `{ ok: 16, NOT_ENOUGH_STOCK: 24 }`. */
export const outcomes = (answers: Answer[]) => {
  const count: Record<string, number> = {};
  for (const answer of answers) {
    const outcome = answer.ok ? 'ok' : (answer.code ?? String(answer.status));
    count[outcome] = (count[outcome] ?? 0) + 1;
  }
  return count;
};
