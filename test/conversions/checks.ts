import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import { MONEY_RECORDS } from '../money/accounts-office';
import { openConversions, type Conversionroom } from './conversion-room';

/** One room for a file of examples: empty before each, and what always holds is checked after each. */
export const examples = () => {
  const held = {} as { room: Conversionroom };
  beforeAll(async () => { held.room = await openConversions(); });
  afterAll(() => held.room?.close());
  beforeEach(async () => {
    for (const object of ['erp_cost_entry_line', 'erp_cost_entry', 'erp_accounts_closing', ...MONEY_RECORDS]) await held.room.remove(object);
    await held.room.start();
  });
  afterEach(async () => {
    const { room } = held;
    await room.knowBatches();
    await room.addsUp();
    await room.valuesAddUp();
    expect(await room.conversionsOutOfBalance()).toEqual([]);
  });
  return held;
};
export const ok = { ok: true };
/** Refused with this code, and the message names all of these. */
export const refused = (code: string, ...named: string[]) => ({
  ok: false, code, ...(named.length && { message: expect.stringMatching(new RegExp(named.map((name) => `(?=[^]*${name.replaceAll('.', '\\.')})`).join(''))) }),
});
