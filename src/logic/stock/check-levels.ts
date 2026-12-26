import type { AppObjectName, AppRecord } from '@objectstack/spec/data';
import type { JobContext } from '@objectstack/spec/system';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { dayOf } from '../days.js';
import { fromWhole } from '../quantities.js';
import { inChunks } from '../records.js';
import { beyondStock } from './beyond-stock.js';
import { projectedIn, suggestedBy } from './projected.js';
import { placeOf } from './reserved.js';

/**
 * The hourly check of the reorder levels: rules 24 and 25 of docs/stages/01/design.md, and rules 42 and 48 of docs/stages/02/design.md. What it writes and why, and how
 * long it takes: src/jobs/check-reorder-levels.job.ts.
 */

/** What the check reads of a level. Whole records of 10,000 levels cost it a fifth of its time. */
const LEVEL = [
  'id', 'item', 'item_code', 'warehouse', 'minimum', 'target', 'is_low', 'usable_quantity', 'held_quantity', 'projected_quantity', 'suggested_quantity', 'unit',
] as const;
type LevelRead = Pick<AppRecord<'erp_reorder_level'>, (typeof LEVEL)[number]>;

/** Records by one of their fields, with these other ones. */
const readBy = async <O extends AppObjectName>(ctx: Ctx, field: string, object: O, values: unknown[], fields: string[]): Promise<Map<unknown, AppRecord<O>>> => {
  const rows = await rowsOf(ctx, object).find({ where: { [field]: { $in: [...new Set(values)] } }, fields: [field, ...fields] });
  return new Map(rows.map((row) => [row[field], row as AppRecord<O>]));
};

/** Balances of before they stored the item's code: after the update each run fills in some, found by the index, until none is left. */
const fillInCodes = async (ctx: Ctx) => {
  const Balance = ctx.api.object('erp_stock_balance');
  const withoutCode = await Balance.find({ where: { item_code: null }, fields: ['id', 'item'], limit: 500 });
  const codes = await readBy(ctx, 'id', 'erp_item', withoutCode.map((balance) => balance.item), ['code']);
  for (const { id, item } of withoutCode)
    if (codes.has(item)) await Balance.update({ item_code: codes.get(item)!.code }, { multi: true, where: { id, item_code: null } }); // or deleted since
};

export const checkReorderLevels = async (ctx: JobContext) => {
  const Level = ctx.api.object('erp_reorder_level');
  const now = new Date();
  const today = dayOf(ctx, now);
  await ctx.api.object('erp_low_stock_notice').delete({ multi: true, where: { level: null } }); // of levels that somebody has deleted
  await fillInCodes(ctx);
  /** What can be used at the places of the levels, for `keepNotices`. */
  const usableAt = new Map<string, number>();
  for (let last = ''; ;) {
    const levels: LevelRead[] = await Level.find({ where: { id: { $gt: last } }, orderBy: [{ field: 'id', order: 'asc' }], limit: 200, fields: [...LEVEL] });
    if (!levels.length) break;
    last = levels[levels.length - 1].id;
    // Not expanded with the levels: a warehouse that they share would come into the memory of this job with each of them.
    const items = await readBy(ctx, 'id', 'erp_item', levels.map((level) => level.item), ['code', 'base_unit', 'active', 'planned_by']);
    const warehouses = await readBy(ctx, 'id', 'erp_warehouse', levels.map((level) => level.warehouse), ['keeper', 'active']);
    const places = levels.filter((level) => items.has(level.item) && warehouses.has(level.warehouse));
    const stock = await projectedIn(ctx, places, today);
    for (const level of levels) {
      const item = items.get(level.item);
      const warehouse = warehouses.get(level.warehouse);
      if (!item || !warehouse) continue; // deleted since the level was read, and the level with it
      // The copy of a level that was saved while the code changed. That is no change of what the check finds.
      const { item_code } = level;
      if (item_code !== item.code) await Level.update({ item_code: item.code }, { multi: true, where: { id: level.id, item: item.id, item_code } });
      const watched = item.active !== false && warehouse.active !== false;
      const { usable, held, projected } = stock.get(placeOf(level))!;
      usableAt.set(placeOf(level), usable);
      // Rule 251 of docs/stages/05/design.md: of an item that is planned by need, the plan says what to order. Its minimum is what the plan keeps.
      const by_level = watched && item.planned_by !== 'need';
      const suggested = by_level ? suggestedBy(level, projected) : null;
      const is_low = suggested !== null;
      const found = {
        is_low,
        usable_quantity: watched ? fromWhole(usable) : null,
        // What is held belongs to what can be used, so a level of an item that is planned by need says both.
        held_quantity: watched && held ? fromWhole(held) : null,
        projected_quantity: by_level ? fromWhole(projected) : null,
        suggested_quantity: is_low ? fromWhole(suggested) : null,
        unit: item.base_unit,
      };
      if ((Object.keys(found) as (keyof typeof found)[]).every((field) => level[field] === found[field])) continue;
      // Not if someone has changed the level since it was read: the next check sees it as it is then.
      const { id, minimum, target } = level;
      const low_since = is_low ? now.toISOString() : null;
      await Level.update(
        { ...found, ...(is_low === level.is_low ? {} : { low_since }), checked_at: now.toISOString() },
        { multi: true, where: { id, item: item.id, warehouse: warehouse.id, minimum, target, is_low: level.is_low } },
      );
    }
    await keepNoticesOfLevels(ctx, levels, items, warehouses);
  }
  await keepNoticesBeyondStock(ctx, today, usableAt);
};

/** Who can read a notice: whoever is not banned and still belongs to the organization. Someone who has left it finds nothing of it in the inbox. */
const readersAmong = async (ctx: Ctx, keepers: (string | null)[]) => {
  const users = new Map((await ctx.api.object('sys_user').find({ where: { id: { $in: [...new Set(keepers)] } }, fields: ['id', 'banned'] })).map((user) => [user.id, user]));
  const members = await rowsOf(ctx, 'sys_member').find({ where: { user_id: { $in: keepers } }, fields: ['user_id', 'organization_id'] });
  return (keeper: string | null | undefined, organization_id: string | null | undefined) => {
    const user = users.get(keeper!);
    return Boolean(user && !user.banned && members.some((member) => member.user_id === keeper && member.organization_id === organization_id));
  };
};
/** Another server was first. */
const isDuplicate = (error: unknown) => (error as { code?: string }).code === 'DUPLICATE_RECORD';
/** Not sent within ten minutes, it will not be: the server stopped. */
const isLost = ({ told, created_at }: Row) => !told && Date.now() - new Date(created_at).getTime() > 600_000;

/**
 * Rule 25. The notices are read first: a level read after its notice is at least as new, so a notice of another time belongs to one that is over. A lost one is
 * written again by whoever gets to delete it.
 */
const keepNoticesOfLevels = async (
  ctx: Ctx, levels: LevelRead[], items: Map<unknown, unknown>, warehouses: Map<unknown, { keeper: string | null }>,
) => {
  const Notice = ctx.api.object('erp_low_stock_notice');
  const ids = levels.map((level) => level.id);
  const notices = await Notice.find({ where: { level: { $in: ids } }, fields: ['id', 'key', 'told', 'created_at'] });
  const low = await ctx.api.object('erp_reorder_level').find({ where: { id: { $in: ids }, is_low: true }, fields: ['id', 'item', 'warehouse', 'low_since', 'organization_id'] });
  const keyOf = (level: { id: string; low_since: string | null }) => level.id + ' ' + new Date(level.low_since!).toISOString();
  const missing = new Map(low.map((level) => [keyOf(level), level]));
  for (const notice of notices) {
    // With $in this deletes as many as are there, and answers that number. One id alone would fail when another server was first.
    const remove = (condition: { told?: boolean } = {}) => Notice.delete({ multi: true, where: { id: { $in: [notice.id] }, ...condition } });
    if (!missing.has(notice.key)) {
      await remove();
      continue;
    }
    if (!isLost(notice) || (await remove({ told: false })) !== 1) missing.delete(notice.key);
  }
  if (!missing.size) return;

  const about = [...missing.values()].filter((level) => items.has(level.item) && warehouses.has(level.warehouse));
  const canRead = await readersAmong(ctx, about.map((level) => warehouses.get(level.warehouse)!.keeper));
  for (const level of about) {
    const { keeper } = warehouses.get(level.warehouse)!;
    try {
      await Notice.insert({ level: level.id, low_since: level.low_since!, key: keyOf(level), keeper: canRead(keeper, level.organization_id) ? keeper : null });
    } catch (error) {
      if (!isDuplicate(error)) throw error;
    }
  }
};

/**
 * Rule 42: one `erp_reserved_beyond_notice` for each place on the list *Reserved Beyond Stock*, as long as it is there. Its hook writes the words, and a flow sends it.
 * `usableAt` is what the check has found usable in the places it looked at, so that these are not read again.
 */
const keepNoticesBeyondStock = async (ctx: Ctx, today: string, usableAt: Map<string, number>) => {
  const Beyond = ctx.api.object('erp_reserved_beyond_notice');
  await Beyond.delete({ multi: true, where: { $or: [{ item: null }, { warehouse: null }] } }); // of what somebody has deleted
  // The notices first: the list is then at least as new, so a notice of a place that is not on it belongs to one that is over.
  const written: AppRecord<'erp_reserved_beyond_notice'>[] = [];
  for (let last = ''; ;) {
    const some = await Beyond.find({ where: { id: { $gt: last } }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 });
    written.push(...some);
    if (some.length < 1000) break;
    last = some[some.length - 1].id;
  }
  const placeOfNotice = ({ item, warehouse }: { item: string | null; warehouse: string | null }) => placeOf({ item: item!, warehouse: warehouse! });
  // Read anew where a notice is: what the check found usable there is older than what is reserved now.
  for (const notice of written) usableAt.delete(placeOfNotice(notice));
  const untold = new Map((await beyondStock(ctx, today, {}, usableAt)).map((place) => [placeOf(place), place]));
  for (const notice of written) {
    const remove = (condition: { told?: boolean } = {}) => Beyond.delete({ multi: true, where: { id: { $in: [notice.id] }, ...condition } });
    const place = placeOfNotice(notice);
    if (!untold.has(place)) {
      await remove();
      continue;
    }
    if (!isLost(notice) || (await remove({ told: false })) !== 1) untold.delete(place);
  }
  for (const some of inChunks([...untold.values()], 200)) {
    const warehouses = await readBy(ctx, 'id', 'erp_warehouse', some.map((place) => place.warehouse), ['keeper', 'organization_id']);
    const canRead = await readersAmong(ctx, [...warehouses.values()].map((warehouse) => warehouse.keeper).filter(Boolean));
    for (const { item, warehouse } of some) {
      const { keeper = null, organization_id = null } = warehouses.get(warehouse) ?? {};
      try {
        await Beyond.insert({ item, warehouse, keeper: canRead(keeper, organization_id) ? keeper : null });
      } catch (error) {
        if (!isDuplicate(error)) throw error;
      }
    }
  }
};
