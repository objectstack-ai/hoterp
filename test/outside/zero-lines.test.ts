import { expect, it } from 'vitest';
import { LINE_CHECKS } from '../../src/posting/lines';
import { QUANTITIES } from '../../src/posting/quantities';

/** Rule 276 of docs/stages/05/design.md: a receipt line of which every piece was scrapped has no quantity, and the lines behind it are checked like any other. */
it('a line that may be zero is checked, and so are those behind it', async () => {
  const items = new Map([['COATING', { id: 'COATING', code: 'COATING', base_unit: 'C62', decimals: 0 }]]);
  const line = (line_number: number, quantity: number | null) => ({ line_number, item: 'COATING', unit: 'C62', quantity });
  const check = new Function('byId', 'inChunks', 'callerMay', 'refuseBlocked', 'LEAVES_UNUSED', `${QUANTITIES}${LINE_CHECKS}\nreturn checkLines;`)(
    async (object: string) => (object === 'erp_item' ? items : new Map()), () => [], () => true, () => {}, {},
  );
  const asked = { date: '2026-01-05', today: '2026-01-05', reason: 'received', issue: false };
  const checked = await check([line(1, 0), line(2, 3), line(3, null)], { ...asked, mayBeZero: () => true });
  expect(checked.map((one: Record<string, any>) => [one.line.line_number, one.base_quantity])).toEqual([[1, 0], [2, 3], [3, 0]]);
  // Without a word from the document, a line without a quantity is refused.
  for (const mayBeZero of [undefined, () => false]) await expect(check([line(1, 0)], { ...asked, mayBeZero })).rejects.toMatchObject({ code: 'QUANTITY_NOT_ABOVE_ZERO' });
});
