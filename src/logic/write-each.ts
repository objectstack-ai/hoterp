import type { AppObjectName } from '@objectstack/spec/data';
import { rowsOf, type Ctx } from './context.js';
import { inChunks } from './records.js';

/** The ids of all rows that fit, in the order of JavaScript. */
const idsOf = async (ctx: Ctx, object: AppObjectName, where: Record<string, unknown>) => {
  const ids: string[] = [];
  for (let some: { id: string }[] | undefined; !some || some.length === 500; ids.push(...some.map(({ id }) => id)))
    some = await rowsOf(ctx, object).find({ where: { ...where, ...(some ? { id: { $gt: some[some.length - 1].id } } : {}) }, orderBy: [{ field: 'id', order: 'asc' }], fields: ['id'], limit: 500 });
  return ids.sort((a, b) => (a < b ? -1 : 1));
};

/**
 * For the hooks that write every row of an item, or delete what goes with an item or a warehouse.
 *
 * Each row by itself, in the order of the ids as JavaScript sorts them, which is the order posting takes. ⛔ Never one call for all rows, and never
 * in the order the database sorts them: most databases put the id "a" before "B", and JavaScript "B" before "a". Two that go over the same rows could
 * then wait for each other, and so could a deletion and the first posting of the item.
 */
export const writeEach = async (ctx: Ctx, object: AppObjectName, item: string, values: Record<string, unknown>) => {
  // By id alone the platform reads each row again for its formulas, with its item, warehouse and batch, which takes as long again.
  for (const id of await idsOf(ctx, object, { item })) await rowsOf(ctx, object).update(values, { multi: true, where: { id, item } });
};
export const deleteEach = async (ctx: Ctx, object: AppObjectName, where: Record<string, unknown>) => {
  for (const id of await idsOf(ctx, object, where)) await rowsOf(ctx, object).delete({ multi: true, where: { ...where, id } });
};

/**
 * For the lines of a document or an order that this transaction holds: one write for all lines that get the same values. A line that is written by its id alone is read
 * four times more, with its item and its document, for its formulas: of a receipt with 500 lines that was half the time (#694). ⛔ Not for lines of which one keeps all
 * its values: the hook for what a person writes would run for it, and what it adds would go to the others too.
 */
export const writeAlike = async (ctx: Ctx, object: string, lines: { id: string; values: Record<string, unknown> }[]) => {
  const alike = new Map<string, { values: Record<string, unknown>; ids: string[] }>();
  for (const { id, values } of lines) {
    const key = JSON.stringify(values);
    if (!alike.has(key)) alike.set(key, { values, ids: [] });
    alike.get(key)!.ids.push(id);
  }
  for (const { values, ids } of alike.values())
    for (const some of inChunks(ids.sort((a, b) => (a < b ? -1 : 1)), 100)) {
      const written = await rowsOf(ctx, object).update(values, { multi: true, where: { id: { $in: some } } });
      if (written !== some.length) throw new Error(`Of ${some.length} lines of ${object} ${written} were written`);
    }
};
