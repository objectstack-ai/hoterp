import { afterAll, beforeAll, expect } from 'vitest';
import type { Answer, User } from '../kit/app';
import { ordering } from './ordering';
import { runShop } from './shop';

export const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
export const jitter = (most: number) => later(Math.random() * most);
export const said = (answers: Answer[]) => answers.map(({ code, message }) => `${code} ${message}`).join();
const ROUNDS = 20;

/** The shop on PostgreSQL with several people of each kind, for the tests of what they do at once: `test/postgres/outside-ordering*.test.ts`. Call it inside `describe`. */
export const severalInTheShop = () => {
  const here = {} as { room: Awaited<ReturnType<typeof runShop>> & ReturnType<typeof ordering>; makers: User[]; buyers: User[]; leads: User[] };
  beforeAll(async () => {
    const shop = await runShop();
    const room = (here.room = { ...shop, ...ordering(shop) });
    await room.ready();
    await room.receive('MAIN', [{ item: 'TUBE', quantity: 100_000 }]);
    [here.makers, here.buyers, here.leads] = [await room.app.users(3, 'erp_shop_floor'), await room.app.users(5, 'erp_purchasing'), await room.app.users(2, 'erp_production')];
  });
  afterAll(async () => {
    // The database broke no deadlock, also none that was tried again.
    if (here.room) expect(here.room.app.serverLog()).not.toMatch(/deadlock/i);
    await here.room?.close();
  });
  return {
    here,
    /** Plays 20 rounds, and says how often each thing happened. After them every number that is kept is what it has to be. */
    async rounds(play: (round: number) => Promise<string>) {
      const seen: Record<string, number> = {};
      for (let round = 0; round < ROUNDS; round++) {
        const what = await play(round);
        seen[what] = (seen[what] ?? 0) + 1;
      }
      console.log(`${expect.getState().currentTestName!.split(' > ').at(-1)}: ${JSON.stringify(seen)}`);
      await here.room.workAddsUp();
      return seen;
    },
    both: (...calls: (() => Promise<Answer>)[]) => Promise.all(calls.map((call) => jitter(60).then(call))),
  };
};
