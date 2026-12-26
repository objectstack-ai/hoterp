import type { AppFieldName, AppObjectName, AppRecord, AppWhere } from '@objectstack/spec/data';
import { rowsOf, type Ctx, type Row } from './context.js';

/** Reading many records, however many a document has. */
export const inChunks = <T>(list: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** By UTF-16 code unit, never by the collation of the database. */
export const compare = <T extends string | number>(a: T, b: T) => (a < b ? -1 : a > b ? 1 : 0);

type Ids = readonly (string | null | undefined)[];
/**
 * The records of an object with these ids, in a Map and in the order of the ids: the database has none, and a refusal names the first record that is wrong. All
 * their fields when none are named.
 */
export const byId = async <O extends AppObjectName>(ctx: Ctx, object: O, ids: Ids, fields?: readonly AppFieldName<O>[]): Promise<Map<string, AppRecord<O>>> => {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const found = new Map<string, AppRecord<O>>();
  for (const some of inChunks(wanted, 100))
    for (const record of await rowsOf(ctx, object).find({ where: { id: { $in: some } }, limit: 100, ...(fields ? { fields: ['id', ...fields] } : {}) }))
      found.set(record.id, record);
  return new Map(wanted.filter((id) => found.has(id)).map((id) => [id, found.get(id)!]));
};

/** The same for an object whose name is known only when the function runs. */
export const rowsById = (ctx: Ctx, object: string, ids: Ids, fields?: string[]) =>
  byId(ctx, object as AppObjectName, ids, fields as never) as unknown as Promise<Map<string, Row>>;

/** The records that the condition selects, in the order of their ids and one page after the other, for whoever keeps only a sum of many. All their fields when none are named. */
export async function* pagesOf<O extends AppObjectName>(ctx: Ctx, object: O, where: AppWhere<O>, fields?: readonly AppFieldName<O>[]): AsyncGenerator<AppRecord<O>[]> {
  for (let last = ''; ; ) {
    const page = await rowsOf(ctx, object).find({
      where: { $and: [where, { id: { $gt: last } }] }, ...(fields ? { fields: ['id', ...fields] } : {}), orderBy: [{ field: 'id', order: 'asc' }], limit: 2000,
    });
    yield page as AppRecord<O>[];
    if (page.length < 2000) return;
    last = page[page.length - 1].id;
  }
}
/** All of them at once. */
export const allOf = async <O extends AppObjectName>(ctx: Ctx, object: O, where: AppWhere<O>, fields?: readonly AppFieldName<O>[]): Promise<AppRecord<O>[]> => {
  const found: AppRecord<O>[] = [];
  for await (const page of pagesOf(ctx, object, where, fields)) found.push(...page);
  return found;
};
