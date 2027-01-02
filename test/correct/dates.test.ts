import { expect, it, vi } from 'vitest';
import { correct } from '../../src/logic/correct/correcting';

/** Rule 409 of docs/stages/07/design.md, on which day *Correct* tries, with a Reverse that answers what the test says. */
const TODAY = '2026-03-10', DAY = '2026-03-04';
const pressed = (document: Record<string, unknown> = {}, systemPermissions = ['erp_reverse_movement', 'erp_enter_stock']) => {
  const ctx = {
    recordId: 'one', record: { id: 'one' }, user: { systemPermissions },
    api: { object: () => ({ findOne: async () => ({ id: 'one', today: TODAY, movement_date: DAY, ...document }) }) },
  } as unknown as Parameters<typeof correct>[0];
  return (reverse: (date: string) => Promise<object>, wanted?: string) =>
    correct(ctx, { object: 'erp_stock_movement', dated: 'movement_date', capabilities: ['erp_reverse_movement', 'erp_enter_stock'], wanted }, reverse);
};
const draft = { redirectUrl: '/draft', openIn: 'self' };

it.each([['erp_reverse_movement', 'erp_enter_stock'], ['erp_enter_stock', 'erp_reverse_movement']])('asks for %s, and not only for %s', async (missing, held) => {
  const reverse = vi.fn(async (_: string) => draft);
  await expect(pressed({}, [held])(reverse)).rejects.toEqual({ code: 'NOT_ALLOWED' });
  expect(missing).not.toBe(held);
  expect(reverse).not.toHaveBeenCalled();
});

it('takes the day of the document and leads on to the draft', async () => {
  const reverse = vi.fn(async (_: string) => draft);
  expect(await pressed()(reverse)).toEqual(draft);
  expect(reverse.mock.calls).toEqual([[DAY]]);
});

it('says that it took today, where the day of the document was refused', async () => {
  const reverse = vi.fn(async (date: string) => {
    if (date === DAY) throw { code: 'WRONG_DATE' };
    return draft;
  });
  expect(await pressed()(reverse)).toEqual({ ...draft, dated_today: TODAY });
  expect(reverse.mock.calls).toEqual([[DAY], [TODAY]]);
});

it.each(['STOCK_BUSY', 'DOCUMENT_BUSY', 'MONEY_BUSY'])('does not go on to today after %s, which says nothing about the day', async (code) => {
  const reverse = vi.fn(async (_: string) => { throw { code }; });
  await expect(pressed()(reverse)).rejects.toEqual({ code });
  expect(reverse.mock.calls).toEqual([[DAY]]);
});

it('tries no other day than the one that was entered', async () => {
  const reverse = vi.fn(async (_: string) => { throw { code: 'WRONG_DATE' }; });
  await expect(pressed()(reverse, '2026-03-05')).rejects.toEqual({ code: 'WRONG_DATE' });
  expect(reverse.mock.calls).toEqual([['2026-03-05']]);
});
