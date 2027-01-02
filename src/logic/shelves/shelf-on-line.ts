import { isBackAlone, isByPerson, isFirstBack, rowsOf, type Ctx, type LineHook, type Row } from '../context.js';
import { byId, inChunks } from '../records.js';
import { checkShelves, NO_PLACE, usualShelves } from './shelves.js';

/**
 * The shelf of a line of a document, as it is saved and as it is posted: rules 381, 383, 386 and 389 of docs/stages/07/design.md. For the hooks and for Post of all documents whose lines can name one. A
 * line that an action writes past its hook gets its place and its usual shelf from the action: `shelfFields`.
 */

interface OfLine {
  line_number?: number | null;
  item?: string | null;
  shelf?: string | null;
  to_shelf?: string | null;
  hold?: string | null;
}
interface Places {
  /** The warehouse of *shelf*, and whether goods come onto it. */
  warehouse: string | null | undefined;
  comesIn: boolean;
  /** The warehouse of *to shelf*. Only on a transfer: left out, a line that names one is refused. */
  to?: string | null;
}

/** What needs nothing but the line. A line that names a hold takes the goods from the shelf that its hold names (rule 389). */
const refuseNamed = ({ line_number, shelf, to_shelf, hold }: OfLine, { to }: Places) => {
  const reason = hold && shelf ? 'hold' : to_shelf && to === undefined ? 'no_transfer' : null;
  if (reason) throw { code: 'SHELF_ON_LINE', reason, params: { line: String(line_number) } };
};
const named = ({ line_number, shelf, to_shelf }: OfLine, { warehouse, comesIn, to }: Places) => [
  { line_number: line_number ?? 0, shelf, warehouse, comesIn }, { line_number: line_number ?? 0, shelf: to_shelf, warehouse: to, comesIn: true },
];

/** For Post: checks the shelves of all lines again. `noGoods` says which of them bring nothing into stock by themselves, as a service or outside work. */
export const checkShelvesOfLines = async <Line extends OfLine>(ctx: Ctx, lines: Line[], places: Places, noGoods?: (line: Line) => boolean): Promise<void> => {
  for (const line of lines) {
    refuseNamed(line, places);
    if (line.shelf && noGoods?.(line)) throw { code: 'SHELF_ON_LINE', reason: 'no_goods', params: { line: String(line.line_number) } };
  }
  await checkShelves(ctx, lines.flatMap((line) => named(line, places)));
};

/**
 * For the hook of a line: checks and fills in what it says of shelves. `line` is the line as it will be; what is changed goes into `ctx.input` too. Only a new line that a person enters or imports gets the
 * usual shelf of its item: when somebody empties it, it stays empty. `joins`: the line comes from another document. `noGoods`: a line of outside work.
 */
export const shelfSavedOnLine = async (ctx: LineHook, line: OfLine, places: Places, { joins = !ctx.previous, noGoods = false } = {}): Promise<void> => {
  const { warehouse, comesIn, to } = places;
  refuseNamed(line, places);
  const within = Boolean(to) && to === warehouse;
  const field = to !== undefined ? 'to_shelf' : comesIn ? 'shelf' : null;
  const at = to !== undefined ? to : warehouse;
  if (!ctx.previous && isByPerson(ctx) && field && at && line.item && !line.hold && !line[field] && !within && !noGoods) {
    const usual = (await usualShelves(ctx, [{ item: line.item, warehouse: at }])).get(line.item + '|' + at);
    if (usual) line[field] = ctx.input[field] = usual.shelf;
  }
  const changed = (name: 'shelf' | 'to_shelf') => joins || (line[name] || null) !== (ctx.previous?.[name] || null);
  const isNew = { shelf: changed('shelf'), to_shelf: changed('to_shelf') };
  if (line.shelf && isNew.shelf && (noGoods || (await ctx.api.object('erp_item').findOne({ where: { id: line.item! }, fields: ['id', 'kind'] }))?.kind === 'service'))
    throw { code: 'SHELF_ON_LINE', reason: 'no_goods', params: { line: String(line.line_number) } };
  const [from, onto] = named(line, places);
  const shelves = await checkShelves(ctx, [...(isNew.shelf ? [from] : []), ...(isNew.to_shelf ? [onto] : [])]);
  if (isNew.shelf) ctx.input.shelf_place = line.shelf ? shelves.get(line.shelf)!.place : NO_PLACE;
};

/** For an action that inserts lines which bring goods in, past their hook: the usual shelf of each, and its place. */
export const usualOnLines = async (ctx: Ctx, lines: { item?: string | null; hold?: string | null }[], warehouse: string | null | undefined): Promise<{ shelf: string | null; shelf_place: string }[]> => {
  const usual = warehouse ? await usualShelves(ctx, lines.flatMap(({ item, hold }) => (item && !hold ? [{ item, warehouse }] : []))) : new Map<string, { shelf: string; place: string }>();
  return lines.map(({ item, hold }) => {
    const found = hold ? undefined : usual.get(item + '|' + warehouse);
    return { shelf: found?.shelf ?? null, shelf_place: found?.place ?? NO_PLACE };
  });
};

/**
 * *Screens*: when the warehouse of a draft changes, the shelves of its lines are emptied. In writes of many lines at once, which start no hook because each changes the place: what a hook adds to one line would
 * go to all of them. `fields` are those whose warehouse has changed.
 */
export const emptyShelves = async (ctx: Ctx, object: string, field: string, id: string, fields: ('shelf' | 'to_shelf')[]): Promise<void> => {
  if (!fields.length) return;
  const Line = rowsOf(ctx, object);
  const lines = await Line.find({ where: { [field]: id, $or: fields.map((name) => ({ [name]: { $ne: null } })) }, fields: ['id', 'shelf', 'shelf_place'], limit: 5000 });
  const values = Object.fromEntries(fields.map((name) => [name, null]));
  const write = async (some: typeof lines, more: Record<string, unknown>) => {
    for (const page of inChunks(some.map((line) => line.id), 100)) await Line.update(more, { multi: true, where: { id: { $in: page } } });
  };
  const stay = lines.filter(({ shelf }) => !fields.includes('shelf') || !shelf);
  await write(lines.filter((line) => !stay.includes(line)), { ...values, shelf_place: NO_PLACE });
  // These keep their place, so it is taken away and put back.
  await write(stay, { ...values, shelf_place: null });
  for (const place of new Set(stay.map(({ shelf, shelf_place }) => (shelf ? shelf_place : NO_PLACE)))) await write(stay.filter(({ shelf, shelf_place }) => (shelf ? shelf_place : NO_PLACE) === place), { shelf_place: place ?? NO_PLACE });
};

/**
 * Rule 25a of docs/stages/01/design.md, for the lines that come back from the recycle bin, with their document or by themselves: a shelf that they name is refused as if it were entered now, and each gets the
 * place that its shelf has by now. The platform brings a line back without a shelf that was deleted, and then only the place that is left says that it named one. Runs after the restore, once for all lines, because their document may come back with them.
 */
export const shelvesAreBack = async (
  ctx: Ctx & { object: string; result: any; dispatch?: { mode: string; index: number } }, object: string, field: string, placesOf: (document: Row) => Places,
): Promise<void> => {
  if (!isFirstBack(ctx)) return;
  const { [field]: id } = ctx.result;
  const all = isBackAlone(ctx) ? [ctx.result as Row] : ((await rowsOf(ctx, ctx.object).find({ where: { [field]: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 5000 })) as Row[]);
  const without = all.find(({ shelf, shelf_place }) => !shelf && shelf_place && shelf_place !== NO_PLACE);
  if (without) throw { code: 'SHELF_ON_LINE', reason: 'gone', params: { line: String(without.line_number) } };
  const lines = all.filter(({ shelf, to_shelf }) => shelf || to_shelf);
  const document = lines.length ? await rowsOf(ctx, object).findOne({ where: { id } }) : null;
  if (!document) return;
  await checkShelvesOfLines(ctx, lines as (Row & OfLine)[], placesOf(document as Row));
  const shelves = await byId(ctx, 'erp_shelf', lines.map(({ shelf }) => shelf), ['place']);
  for (const line of lines) {
    const shelf_place = line.shelf ? shelves.get(line.shelf)!.place : NO_PLACE;
    if (shelf_place !== line.shelf_place) await rowsOf(ctx, ctx.object).update({ shelf_place }, { multi: true, where: { id: line.id } });
  }
};

/** For the hook of a document with one warehouse: empties the shelves of its lines when it gets another one. */
export const warehouseOfLinesSaved = async (ctx: LineHook, before: { id?: string; warehouse?: string | null } | null | undefined, object: string, field: string): Promise<void> => {
  if (!before?.id || ctx.event !== 'beforeUpdate' || !('warehouse' in ctx.input) || (ctx.input.warehouse || null) === (before.warehouse || null)) return;
  await emptyShelves(ctx, object, field, before.id, ['shelf']);
};
