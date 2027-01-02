import type { AppFieldName, AppObjectName, AppRecord } from '@objectstack/spec/data';
import { fromCoins } from '../amounts.js';
import { rowsOf, type Ctx } from '../context.js';
import { decimalsOf } from '../currencies.js';
import { many } from '../pages.js';
import { inChunks as inParts } from '../records.js';

const PAGE = 1000;
/** Every row of which `field` is one of these, however many there are. In no order that means anything. */
export const rowsBy = async <O extends AppObjectName>(ctx: Ctx, object: O, field: AppFieldName<O>, values: Iterable<string>, fields: AppFieldName<O>[], where: object = {}): Promise<AppRecord<O>[]> => {
  const found: AppRecord<O>[] = [];
  await pagesBy(ctx, object, field, values, fields, where, (rows) => { found.push(...rows); });
  return found;
};
/** The same, page by page: for what is added up and not kept. ⛔ So whatever is asked of one item: that can have very many rows. */
export const pagesBy = async <O extends AppObjectName>(ctx: Ctx, object: O, field: AppFieldName<O>, values: Iterable<string>, fields: AppFieldName<O>[], where: object, take: (rows: AppRecord<O>[]) => unknown) => {
  for (const some of inParts([...new Set(values)], 200))
    for (let last = ''; ;) {
      const rows = await rowsOf(ctx, object).find({
        where: { ...where, id: { $gt: last }, [field]: { $in: some, ...(field === 'id' && { $gt: last }) } }, fields: ['id', ...fields], orderBy: [{ field: 'id', order: 'asc' }], limit: PAGE,
      });
      await take(rows);
      if (rows.length < PAGE) break;
      last = rows[rows.length - 1].id;
    }
};

/** An empty map. */
export const newMap = <K, V>() => new Map<K, V>();
/** By the id of these work orders, their numbers. */
export const numbersOf = async (ctx: Ctx, orders: Iterable<string>) => new Map((await rowsBy(ctx, 'erp_work_order', 'id', orders, ['order_number'])).map((order) => [order.id, order.order_number!]));
/** Changes all of these rows, or deletes them when there is nothing to `set`, as far as the condition still selects them. In parts: the platform takes only so many in one write. */
export const writeAll = async (ctx: Ctx, object: AppObjectName, rows: { id: string }[], set: object | null, where: object = {}) => {
  const Rows = ctx.api.object(object as 'erp_item_cost');
  for (const some of inParts(rows, 200)) {
    const these = many({ ...where, id: { $in: some.map(({ id }) => id) } });
    await (set ? Rows.update(set, these) : Rows.delete(these));
  }
};

export { inParts };

/** By a key, each list in the order in which its rows came. */
export const grouped = <T>(rows: T[], key: (row: T) => string) => {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const own = groups.get(key(row));
    if (own) own.push(row);
    else groups.set(key(row), [row]);
  }
  return groups;
};
/** Sorts by each of these in turn. ⛔ Never by the database: what decides about an amount is put into order here, in one way for every database. */
export const sortedBy = <T>(rows: T[], ...keys: ((row: T) => string | number)[]) =>
  [...rows].sort((a, b) => {
    for (const key of keys) if (key(a) !== key(b)) return key(a) < key(b) ? -1 : 1;
    return 0;
  });
/** A moment as a number, whichever way the driver writes it. */
export const moment = (at: unknown) => new Date(at as string).getTime();
type Posted = Pick<AppRecord<'erp_stock_ledger'>, 'posted_at' | 'source_document_number' | 'source_line_number'>;
/** For `sortedBy`: the order in which rows were posted. */
export const AS_POSTED = [(row: Posted) => moment(row.posted_at), (row: Posted) => row.source_document_number, (row: Posted) => Number(row.source_line_number)];
/** The other way round, or now. */
export const textOf = (time: string | number = Date.now()) => new Date(time).toISOString();

/** An amount for people to read, with the decimals of its currency. */
export const inWords = (coins: bigint, currency: string | null) => fromCoins(coins, currency).toFixed(decimalsOf(currency));
