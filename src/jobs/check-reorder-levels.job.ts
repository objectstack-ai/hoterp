import { defineJob } from '@objectstack/spec';
import { DAYS } from '../posting/days.js';
import { QUANTITIES } from '../posting/quantities.js';

/**
 * Rule 24: works out for every reorder level what can be used, whether that is low and how much to order. A level whose item or
 * warehouse is inactive is not low and has neither quantity. The notice of rule 25 is a flow that starts when this marks a level low.
 *
 * It writes only the levels whose result has changed. The audit log keeps each write, which takes about 20 ms: 4 minutes for all of 10,000
 * levels, while a check that finds nothing new takes 2 seconds (PostgreSQL). A run that is cut short is finished by the next one,
 * because what it has written is then unchanged. Runs do not overlap: the platform skips one while the last is still at work.
 */
export const CheckReorderLevels = defineJob({
  name: 'erp_check_reorder_levels',
  label: 'Check Reorder Levels',
  description: 'Finds what runs low, every hour.',
  schedule: { type: 'cron', expression: '0 * * * *' },
  timeoutMs: 600_000,
  body: {
    language: 'js',
    source: `${QUANTITIES}${DAYS}
      const Level = ctx.api.object('erp_reorder_level');
      const now = new Date();
      const today = (await dayWhereTheCompanyIs())(now);
      const byId = async (object, ids, fields) => {
        const rows = await ctx.api.object(object).find({ where: { id: { $in: ids } }, fields });
        return new Map(rows.map((row) => [row.id, row]));
      };
      for (let last = ''; ;) {
        const levels = await Level.find({ where: { id: { $gt: last } }, orderBy: [{ field: 'id', order: 'asc' }], limit: 200 });
        if (!levels.length) break;
        last = levels[levels.length - 1].id;
        const itemIds = [...new Set(levels.map((level) => level.item))];
        const warehouseIds = [...new Set(levels.map((level) => level.warehouse))];
        // PLATFORM-GAP objectstack-ai/objectstack#44371: expanded with the levels, a warehouse that two of them share would be missing
        // from the second. So items and warehouses are read by themselves.
        const items = await byId('erp_item', itemIds, ['id', 'base_unit', 'active']);
        const warehouses = await byId('erp_warehouse', warehouseIds, ['id', 'active']);
        const sums = await ctx.api.object('erp_stock_balance').aggregate({
          where: {
            item: { $in: itemIds },
            warehouse: { $in: warehouseIds },
            on_hand: { $gt: 0 },
            // A batch can be used through its last day.
            $or: [{ batch: null }, { batch: { expires_on: null } }, { batch: { expires_on: { $gte: today } } }],
          },
          groupBy: ['item', 'warehouse', 'unit'], // one unit for each item; the platform adds no quantities without it
          aggregations: [{ function: 'sum', field: 'on_hand', alias: 'usable' }],
        });
        const usableOf = new Map(sums.map((sum) => [sum.item + '|' + sum.warehouse, whole(sum.usable)]));
        for (const level of levels) {
          const usable = usableOf.get(level.item + '|' + level.warehouse) ?? 0;
          const item = items.get(level.item);
          const warehouse = warehouses.get(level.warehouse);
          if (!item || !warehouse) continue; // deleted since the level was read, and the level with it
          const watched = item.active !== false && warehouse.active !== false;
          const is_low = watched && usable < whole(level.minimum);
          const found = {
            is_low,
            usable_quantity: watched ? fromWhole(usable) : null,
            suggested_quantity: is_low ? fromWhole(whole(level.target) - usable) : null,
            unit: item.base_unit,
          };
          if (Object.keys(found).every((field) => level[field] === found[field])) continue;
          // Not if someone has changed the level since it was read: the next check sees it as it is then.
          const { id, minimum, target } = level;
          await Level.update(
            { ...found, checked_at: now.toISOString() },
            { multi: true, where: { id, item: item.id, warehouse: warehouse.id, minimum, target, is_low: level.is_low } },
          );
        }
      }
    `,
    capabilities: ['api.read', 'api.write'],
    memoryMb: 64,
  },
});
