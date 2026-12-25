import { expect, it } from 'vitest';
import type { Ctx } from '../../src/logic/context';
import { checkLines } from '../../src/logic/stock/lines';

/** Rule 276 of docs/stages/05/design.md: a receipt line of which every piece was scrapped has no quantity, and the lines behind it are checked like any other. */
it('a line that may be zero is checked, and so are those behind it', async () => {
  const item = { id: 'COATING', code: 'COATING', base_unit: 'C62', decimals: 0 };
  const ctx = { api: { object: (object: string) => ({ find: async () => (object === 'erp_item' ? [item] : []) }) }, timezone: 'UTC' } as unknown as Ctx;
  const line = (line_number: number, quantity: number | null) => ({ id: String(line_number), line_number, item: 'COATING', unit: 'C62', quantity: quantity as number });
  const asked = { date: '2026-01-05', today: '2026-01-05', reason: 'received', issue: false };
  const checked = await checkLines(ctx, [line(1, 0), line(2, 3), line(3, null)], { ...asked, mayBeZero: () => true });
  expect(checked.map((one) => [one.line.line_number, one.base_quantity])).toEqual([[1, 0], [2, 3], [3, 0]]);
  // Without a word from the document, a line without a quantity is refused.
  for (const mayBeZero of [undefined, () => false]) await expect(checkLines(ctx, [line(1, 0)], { ...asked, mayBeZero })).rejects.toMatchObject({ code: 'QUANTITY_NOT_ABOVE_ZERO' });
});
