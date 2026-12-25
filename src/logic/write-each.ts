import type { AppObjectName } from '@objectstack/spec/data';
import { rowsOf, type Ctx } from './context.js';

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
