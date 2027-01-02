import type { Ctx } from '../context.js';
import { byId } from '../records.js';

/** Codes for people instead of ids. The warehouse of what lies on a shelf is named with it, by the full code of the shelf: MAIN A1. */
export const namesOf = async (ctx: Ctx, rows: { item: string; warehouse: string; batch?: string | null; shelf?: string | null }[]) => {
  const items = await byId(ctx, 'erp_item', rows.map((row) => row.item), ['code', 'decimals']);
  const warehouses = await byId(ctx, 'erp_warehouse', rows.map((row) => row.warehouse), ['code']);
  const batches = await byId(ctx, 'erp_batch', rows.map((row) => row.batch), ['batch_number']);
  const shelves = await byId(ctx, 'erp_shelf', rows.map((row) => row.shelf), ['full_code']);
  return rows.map((row) => ({
    item: items.get(row.item)!.code,
    decimals: Number(items.get(row.item)!.decimals),
    warehouse: (row.shelf && shelves.get(row.shelf)?.full_code) || warehouses.get(row.warehouse)!.code,
    ...(row.batch ? { batch: batches.get(row.batch)!.batch_number } : {}),
  }));
};
