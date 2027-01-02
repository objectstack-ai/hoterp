import type { Ctx } from '../context.js';
import { byId, inChunks } from '../records.js';

/** What a posting, a line and *Move* ask of shelves: rules 381 and 383 of docs/stages/07/design.md. */

/** The place of a line without a shelf, which comes before every shelf (rule 382). */
export const NO_PLACE = '000000';

/** A shelf that a line names. `comesIn`: goods come onto it, so it has to be active. */
export interface NamedShelf {
  line_number: number | null | undefined;
  shelf: string | null | undefined;
  warehouse: string | null | undefined;
  comesIn?: boolean;
}

/** Rule 388: a count can be for one shelf with everything in it. Refuses a line that names none of these. `at` is the shelf of the count. */
export const checkCounted = (at: { code: string | null; place: string | null }, line_number: number, shelf: { code: string | null; place: string | null } | null): void => {
  if (shelf?.place!.startsWith(at.place!)) return;
  throw { code: 'SHELF_ON_LINE', reason: shelf ? 'not_counted' : 'which_counted', params: { line: String(line_number), other: at.code!, ...(shelf ? { shelf: shelf.code! } : {}) } };
};

/** Those of these shelves that have others under them. */
export const notLowest = async (ctx: Ctx, ids: string[]): Promise<Set<string>> => {
  const above = new Set<string>();
  for (const some of inChunks(ids, 100)) {
    const rows = await ctx.api.object('erp_shelf').aggregate({ where: { stands_in: { $in: some } }, groupBy: ['stands_in'], aggregations: [{ function: 'count', field: 'id', alias: 'under' }] });
    for (const { stands_in } of rows) above.add(stands_in as string);
  }
  return above;
};

/** What is wrong with a shelf for goods of this warehouse, as a reason of SHELF_NOT_POSSIBLE, or null. */
const wrongWith = (shelf: { warehouse: string; active: boolean | null } | undefined, { warehouse, comesIn }: NamedShelf, above: Set<string>, id: string) => {
  if (!shelf) return 'gone';
  if (shelf.warehouse !== warehouse) return 'elsewhere';
  if (above.has(id)) return 'not_lowest';
  return comesIn && shelf.active === false ? 'inactive' : null;
};

/** Rule 381: each names a lowest shelf of its warehouse. Answers the shelves by id, in the order in which they are named. */
export const checkShelves = async (ctx: Ctx, lines: NamedShelf[]) => {
  const named = lines.filter(({ shelf }) => shelf);
  const shelves = await byId(ctx, 'erp_shelf', named.map(({ shelf }) => shelf), ['code', 'warehouse', 'active', 'place', 'used']);
  // On a used one no other can stand, and that is what most are.
  const above = await notLowest(ctx, [...shelves.values()].filter(({ used }) => !used).map(({ id }) => id));
  for (const line of named) {
    const shelf = shelves.get(line.shelf!);
    const reason = wrongWith(shelf as never, line, above, line.shelf!);
    if (!reason) continue;
    const params = { shelf: shelf?.code ?? '' };
    throw line.line_number == null ? { code: 'SHELF_NOT_POSSIBLE', reason, params } : { code: 'SHELF_ON_LINE', reason, params: { ...params, line: String(line.line_number) } };
  }
  return shelves;
};

/**
 * Rule 386: the usual shelf of each of these items in its warehouse, by `item|warehouse`. One that is not a lowest and active shelf counts as none.
 */
export const usualShelves = async (ctx: Ctx, places: { item: string; warehouse: string }[]) => {
  const usual = new Map<string, { shelf: string; place: string }>();
  for (const some of inChunks(places, 100)) {
    const wanted = new Set(some.map(({ item, warehouse }) => item + '|' + warehouse));
    const rows = (await ctx.api.object('erp_usual_shelf').find({
      where: { item: { $in: [...new Set(some.map(({ item }) => item))] }, warehouse: { $in: [...new Set(some.map(({ warehouse }) => warehouse))] } }, fields: ['id', 'item', 'warehouse', 'shelf'], limit: 5000,
    })).filter(({ item, warehouse }) => wanted.has(item + '|' + warehouse));
    if (!rows.length) continue;
    const shelves = await byId(ctx, 'erp_shelf', rows.map(({ shelf }) => shelf), ['warehouse', 'active', 'place', 'used']);
    const above = await notLowest(ctx, [...shelves.values()].filter(({ used }) => !used).map(({ id }) => id));
    for (const { item, warehouse, shelf } of rows) {
      const found = shelves.get(shelf!);
      if (found && !wrongWith(found as never, { line_number: null, shelf, warehouse, comesIn: true }, above, shelf!)) usual.set(item + '|' + warehouse, { shelf: found.id, place: found.place! });
    }
  }
  return usual;
};

/**
 * *Order of writes*: whatever first brings goods onto a shelf, or counts it, writes *used* on it before the balance rows, sorted by id. Then nobody puts a shelf under one of these any more, or
 * deletes one.
 */
export const useShelves = async (ctx: Ctx, ids: (string | null | undefined)[]): Promise<void> => {
  const Shelves = ctx.api.object('erp_shelf');
  const shelves = await byId(ctx, 'erp_shelf', ids, ['code', 'used']);
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const first = wanted.filter((id) => !shelves.get(id)?.used).sort((a, b) => (a < b ? -1 : 1));
  for (const id of first) {
    if ((await Shelves.update({ used: true }, { multi: true, where: { id, used: { $ne: true } } })) === 1) continue;
    if (!(await Shelves.findOne({ where: { id }, fields: ['id'] }))) throw { code: 'SHELF_NOT_POSSIBLE', reason: 'gone', params: { shelf: shelves.get(id)?.code ?? '' } };
  }
  const [under] = await notLowest(ctx, first);
  if (under) throw { code: 'SHELF_NOT_POSSIBLE', reason: 'not_lowest', params: { shelf: shelves.get(under)!.code! } };
};

/** In walking order (rule 382): the ids of these, what is not on a shelf first. */
export const inWalkingOrder = async (ctx: Ctx, ids: (string | null | undefined)[]): Promise<Map<string, number>> => {
  const shelves = await byId(ctx, 'erp_shelf', ids, ['place']);
  const sorted = [...shelves.values()].sort((a, b) => (a.place! < b.place! ? -1 : a.place! > b.place! ? 1 : 0));
  return new Map([['', 0], ...sorted.map(({ id }, i): [string, number] => [id, i + 1])]);
};
