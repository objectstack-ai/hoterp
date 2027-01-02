import { rowsOf, type Ctx, type Row } from '../context.js';
import { whole } from '../quantities.js';
import { byId, inChunks } from '../records.js';
import { placeOf, type Place } from '../stock/reserved.js';

/**
 * What of some goods is on hand and nobody can take, because it waits for inspection, is held or is of a blocked batch: for *Deliver* and *Issue*, which put no more than
 * is usable on their drafts there and name it in their answers (rule 218 of docs/stages/06-quality/design.md).
 */

export interface Aside {
  /** Without what waits or is held of a blocked batch: that is in `blocked`, with the rest of the batch. */
  waiting: number;
  held: number;
  blocked: number;
  inspections: string[];
  holds: string[];
  batches: string[];
}

/** By `item|warehouse`, as whole numbers. A place where there is nothing of the kind is not in the Map. */
export const setAsideIn = async (ctx: Ctx, places: Place[]): Promise<Map<string, Aside>> => {
  const wanted = [...new Map(places.map((place) => [placeOf(place), place])).values()];
  const aside = new Map<string, Aside>();
  for (const some of inChunks(wanted, 100)) {
    const of = { item: { $in: [...new Set(some.map(({ item }) => item))] }, warehouse: { $in: [...new Set(some.map(({ warehouse }) => warehouse))] } };
    const keys = new Set(some.map(placeOf));
    const every = async (object: 'erp_stock_balance' | 'erp_inspection' | 'erp_hold', where: Record<string, unknown>, fields: string[]) => {
      const found: (Row & Place)[] = [];
      for (let page: (Row & Place)[] | undefined; !page || page.length === 1000; found.push(...page))
        page = await rowsOf(ctx, object).find({
          where: { $and: [{ ...of, ...where }, ...(page ? [{ id: { $gt: page[page.length - 1].id } }] : [])] },
          fields: ['id', 'item', 'warehouse', 'batch', ...fields], orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
        }) as (Row & Place)[];
      return found.filter((row) => keys.has(placeOf(row)));
    };
    const balances = await every('erp_stock_balance', { on_hand: { $gt: 0 }, $or: [{ waiting: { $gt: 0 } }, { held: { $gt: 0 } }, { batch: { blocked_since: { $ne: null } } }] }, ['on_hand', 'waiting', 'held']);
    if (!balances.length) continue;
    const batches = await byId(ctx, 'erp_batch', balances.map(({ batch }) => batch), ['batch_number', 'blocked_since']);
    const isBlocked = (batch: string | null) => Boolean(batch && batches.get(batch)?.blocked_since);
    for (const row of balances) {
      const key = placeOf(row);
      if (!aside.has(key)) aside.set(key, { waiting: 0, held: 0, blocked: 0, inspections: [], holds: [], batches: [] });
      const sum = aside.get(key)!;
      if (isBlocked(row.batch)) {
        sum.blocked += whole(row.on_hand);
        // It can lie on several shelves.
        const { batch_number } = batches.get(row.batch)!;
        if (!sum.batches.includes(batch_number!)) sum.batches.push(batch_number!);
      } else [sum.waiting, sum.held] = [sum.waiting + whole(row.waiting || 0), sum.held + whole(row.held || 0)];
    }
    // Pieces at an operation are in no stock.
    const name = (rows: (Row & Place)[], list: 'inspections' | 'holds', number: string) => {
      for (const row of rows) if (!isBlocked(row.batch) && aside.has(placeOf(row))) aside.get(placeOf(row))![list].push(row[number]);
    };
    name(await every('erp_inspection', { status: { $in: ['open', 'in_progress'] }, operation: null }, ['inspection_number']), 'inspections', 'inspection_number');
    name(await every('erp_hold', { status: 'open', operation: null }, ['hold_number']), 'holds', 'hold_number');
  }
  for (const { inspections, holds, batches } of aside.values()) for (const names of [inspections, holds, batches]) names.sort((a, b) => (a < b ? -1 : 1));
  return aside;
};

export const upToTen = (names: string[]) => [...names.slice(0, 10), ...(names.length > 10 ? ['…'] : [])].join(', ');

/** The numbers of the inspections and holds and the batches, as one text. */
export const numbersOfAside = ({ inspections, holds, batches }: Aside): string => upToTen([...inspections, ...holds, ...batches]);
