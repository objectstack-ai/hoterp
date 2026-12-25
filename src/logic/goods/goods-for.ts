import type { AppRecord } from '@objectstack/spec/data';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { dayText } from '../days.js';
import { fromWhole, whole } from '../quantities.js';
import { rowsById } from '../records.js';
import type { Lock } from '../stock/posting.js';
import type { Release } from '../stock/reserved.js';
import { openOn, takeOrders, type AnyOrder, type OrderLine, type OrderObject } from './orders.js';

/**
 * Goods that come in for somebody: rules 42 and 45 of docs/stages/02/design.md, and 126 and 128 of docs/stages/04/design.md. A purchase order line and a work order
 * can name the line of a sales order that they are for, or the material of a work order. What they bring in is reserved for it at once, and what goes back releases
 * it.
 *
 * ```ts
 * const goodsFor = await takeGoodsFor(ctx, naming);                     // step 2: the orders of what these name, after those of the document itself
 * const meant = meantFor(goods, goodsFor, warehouse, today);
 * const reservations = toReserve(meant);                                // goods that come in, or `toRelease(meant)` for goods that go out again
 * await postRows(ctx, {
 *   …, locks: locksOf(goods, warehouse), releases: toRelease(meant),    // the locks for goods that come in, the releases for goods that go out
 *   check: async () => writeReservations(ctx, reservations),                 // or `afterRelease(meant, releases)`, which is only known here
 * });
 * ```
 */

/** What says who goods are for: a purchase order line, or a work order. */
export interface Naming {
  sales_order_line?: string | null;
  work_order_material?: string | null;
}

/** What it names, the object that is in, and its order. */
export type NamedLine = Row & { item: string; warehouse: string | null; object: string; link: Link; order: AnyOrder };

/** What a document moves in stock, of one item. */
export interface Goods {
  /** The purchase order line or the work order that brings it, with the item and its base unit. */
  source: Naming & { item: string; base_unit: string };
  /** The record of its batch, if it has one. */
  batch: Pick<AppRecord<'erp_batch'>, 'expires_on' | 'blocked_since'> | null;
  /** In the base unit, as a whole number above zero. */
  quantity: number;
}

export interface MeantFor extends Goods {
  line: NamedLine;
}

/** `reserved` is a whole number. */
interface Reservation {
  object: string;
  id: string;
  reserved: number;
}

const NAMED = {
  sales_order_line: { object: 'erp_sales_order_line', of: 'sales_order', waits: 'confirmed' },
  work_order_material: { object: 'erp_work_order_material', of: 'work_order', waits: 'released' },
} as const;
type Link = keyof typeof NAMED;
const LINKS = Object.keys(NAMED) as Link[];

/** What these name, by id, with the order of each as it is now, or with that of `orders` once those are held. */
export const readGoodsFor = async (ctx: Ctx, naming: Naming[], orders?: Map<string, AnyOrder>): Promise<Map<string, NamedLine>> => {
  const found = new Map<string, NamedLine>();
  for (const link of LINKS) {
    const { object, of } = NAMED[link];
    const lines = [...(await rowsById(ctx, object, naming.map((one) => one[link]))).values()];
    const theirs = orders || ((await rowsById(ctx, 'erp_' + of, lines.map((line) => line[of]))) as Map<string, AnyOrder>);
    // Without the order that somebody has deleted between the two reads.
    for (const line of lines) if (theirs.has(line[of])) found.set(line.id, { ...line, object, link, order: theirs.get(line[of])! } as NamedLine);
  }
  return found;
};

/** The orders of what `readGoodsFor` answers, for `takeOrders`: in whatever state they are. */
export const ordersOf = (named: Map<string, NamedLine>): { object: OrderObject; ids: string[] }[] => Object.values(NAMED).map(({ object, of }) => (
  { object: `erp_${of}` as const, ids: [...named.values()].filter((line) => line.object === object).map((line) => line[of]) }));

/**
 * The same, with the orders held in whatever state they are: sales orders, then work orders. One that somebody has just deleted is not in the answer, and the
 * goods are for nobody then. `also` are orders that somebody else needs held, because those of one kind are taken together, by id.
 */
export const takeGoodsFor = async (ctx: Ctx, naming: Naming[], also: Parameters<typeof takeOrders>[1] = []): Promise<Map<string, NamedLine>> => {
  for (let tries = 1; ; tries++) {
    const found = await readGoodsFor(ctx, naming);
    if (!found.size && !also.length) return found;
    try {
      return await readGoodsFor(ctx, naming, await takeOrders(ctx, [...ordersOf(found), ...also]));
    } catch (refusal: any) {
      // A draft order that somebody has just deleted. The next look finds its lines no more, and the goods are for nobody.
      if (!refusal || refusal.code !== 'DOCUMENT_NOT_FOUND' || tries === 10) throw refusal;
    }
  }
};

export const isFor = (source: Naming) => source.sales_order_line || source.work_order_material;

/**
 * The goods that are for a line or a material, each with that as it is now: of the same item, and moved in its warehouse. What has expired or is
 * blocked is not among them, because it is neither reserved nor given back (rule 215 of docs/stages/06-quality/design.md).
 */
export const meantFor = (goods: Goods[], named: Map<string, NamedLine>, warehouse: string | null, today: string): MeantFor[] => goods.flatMap((some) => {
  const line = named.get(isFor(some.source) ?? '');
  if (!line || line.item !== some.source.item || line.warehouse !== warehouse) return [];
  const { expires_on, blocked_since } = some.batch || {};
  return blocked_since || (expires_on && dayText(expires_on) < today) ? [] : [{ ...some, line }];
});

/** Rule 45: the places of these goods, which who reserves has to hold. For `createMissingBalances` and `postRows`. */
export const locksOf = (goods: Goods[], warehouse: string): Lock[] =>
  goods.filter(({ source }) => isFor(source)).map(({ source: { item, base_unit } }) => ({ item, warehouse, unit: base_unit }));

export const reservedOf = (line: NamedLine) => whole(line.reserved_quantity || 0);

const reservationsOf = (meant: MeantFor[], counts: Map<string, number>): Reservation[] => {
  const lines = new Map(meant.map(({ line }) => [line.id, line]));
  return [...counts].map(([id, reserved]) => ({ object: lines.get(id)!.object, id, reserved }));
};

/** Rule 45: the new reservation of each line that gets more. Only a confirmed sales order and a released work order take any. */
export const toReserve = (meant: MeantFor[]): Reservation[] => {
  const counts = new Map<string, number>();
  for (const { line, quantity } of meant) {
    if (line.order.status !== NAMED[line.link].waits) continue;
    const reserved = counts.get(line.id) ?? reservedOf(line);
    const wanted = line.link === 'sales_order_line' ? openOn(line as Row as OrderLine, line.order) : whole(line.still_needed_quantity || 0);
    const more = Math.min(quantity, wanted - reserved);
    if (more > 0) counts.set(line.id, reserved + more);
  }
  return reservationsOf(meant, counts);
};

/**
 * Rule 42, for goods that go out again: the most each line may give back, in the document's order. `postRows` lowers it to what it needs, so call
 * `afterRelease` in its `check`.
 */
export const toRelease = (meant: MeantFor[]): Release[] => {
  const left = new Map(meant.map(({ line }) => [line.id, reservedOf(line)]));
  return meant.map(({ line: { id, item, warehouse }, quantity }) => {
    const most = Math.min(quantity, left.get(id)!);
    left.set(id, left.get(id)! - most);
    return { item, warehouse: warehouse!, order_line: id, quantity: most, if_needed: true };
  });
};

/** What the lines have reserved when the posting has taken what it needs. */
export const afterRelease = (meant: MeantFor[], releases: Release[]): Reservation[] => {
  const lines = new Map(meant.map(({ line }) => [line.id, line]));
  const counts = new Map<string, number>();
  for (const { order_line, quantity } of releases) if (quantity > 0) counts.set(order_line, (counts.get(order_line) ?? reservedOf(lines.get(order_line)!)) - quantity);
  return reservationsOf(meant, counts);
};

export const writeReservations = async (ctx: Ctx, reservations: Reservation[]): Promise<void> => {
  for (const { object, id, reserved } of reservations) await rowsOf(ctx, object).update({ id, reserved_quantity: fromWhole(reserved) });
};
