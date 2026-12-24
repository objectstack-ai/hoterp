import { defineJob } from '@objectstack/spec';
import { STANDARD_UNIT_NAMES } from '@objectstack/spec/data';
import { DAYS } from '../posting/days.js';
import { QUANTITIES } from '../posting/quantities.js';

/**
 * Rule 24: works out for every reorder level what can be used, whether that is low and how much to order. A level whose item or
 * warehouse is inactive is not low and has neither quantity.
 *
 * It writes only the levels whose result has changed. The audit log keeps each write, which takes about 20 ms: 4 minutes for all of 10,000
 * levels, while a check that finds nothing new takes 2 seconds (PostgreSQL). A run that is cut short is finished by the next one,
 * because what it has written is then unchanged.
 *
 * Rule 25: a level that is low gets one `erp_low_stock_notice` for the moment it became low, and a flow sends that. The rows are
 * compared with what the levels say in the database and not with what this run has written. So several servers may check at the same
 * time, each at the full hour, and the next check makes up for a server that stopped half way. The platform only keeps one server from
 * starting a check while its last is still at work, and `trigger()` of the job service not even that.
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
      const Notice = ctx.api.object('erp_low_stock_notice');
      const standardUnits = ${JSON.stringify(STANDARD_UNIT_NAMES)};
      const now = new Date();
      const today = (await dayWhereTheCompanyIs())(now);
      const readBy = async (field, object, values, fields) => {
        const rows = await ctx.api.object(object).find({ where: { [field]: { $in: [...new Set(values)] } }, fields: [field, ...fields] });
        return new Map(rows.map((row) => [row[field], row]));
      };
      await Notice.delete({ multi: true, where: { level: null } }); // of levels that somebody has deleted
      for (let last = ''; ;) {
        const levels = await Level.find({ where: { id: { $gt: last } }, orderBy: [{ field: 'id', order: 'asc' }], limit: 200 });
        if (!levels.length) break;
        last = levels[levels.length - 1].id;
        // PLATFORM-GAP objectstack-ai/objectstack#44371: expanded with the levels, a warehouse that two of them share would be missing
        // from the second. So items and warehouses are read by themselves.
        const items = await readBy('id', 'erp_item', levels.map((level) => level.item), ['name', 'base_unit', 'active']);
        const warehouses = await readBy('id', 'erp_warehouse', levels.map((level) => level.warehouse), ['name', 'keeper', 'active']);
        const sums = await ctx.api.object('erp_stock_balance').aggregate({
          where: {
            item: { $in: [...items.keys()] },
            warehouse: { $in: [...warehouses.keys()] },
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
          const low_since = is_low ? now.toISOString() : null;
          await Level.update(
            { ...found, ...(is_low === level.is_low ? {} : { low_since }), checked_at: now.toISOString() },
            { multi: true, where: { id, item: item.id, warehouse: warehouse.id, minimum, target, is_low: level.is_low } },
          );
        }

        // The notices first: a level read after its notice is at least as new, so a notice of another time belongs to one that is over.
        const ids = levels.map((level) => level.id);
        const notices = await Notice.find({ where: { level: { $in: ids } } });
        const low = await Level.find({ where: { id: { $in: ids }, is_low: true } });
        const keyOf = (level) => level.id + ' ' + new Date(level.low_since).toISOString();
        const missing = new Map(low.map((level) => [keyOf(level), level]));
        for (const { id, key, told, created_at } of notices) {
          if (!missing.has(key)) {
            await Notice.delete({ multi: true, where: { id } });
            continue;
          }
          // Not sent within ten minutes, it will not be: the server stopped. It is written again by whoever gets to delete it.
          const lost = !told && Date.now() - new Date(created_at) > 600_000;
          if (!lost || (await Notice.delete({ multi: true, where: { id, told: false } })) !== 1) missing.delete(key);
        }
        if (!missing.size) continue;

        const about = [...missing.values()].filter((level) => items.has(level.item) && warehouses.has(level.warehouse));
        const users = await readBy('id', 'sys_user', about.map((level) => warehouses.get(level.warehouse).keeper), ['banned']);
        const ownUnits = await readBy('code', 'sys_unit', about.map((level) => level.unit), ['label']);
        for (const level of about) {
          const warehouse = warehouses.get(level.warehouse);
          const keeper = users.get(warehouse.keeper);
          const canRead = keeper && !keeper.banned;
          const unit = standardUnits[level.unit] ?? ownUnits.get(level.unit)?.label ?? level.unit;
          const quantity = (value) => fromWhole(whole(value)) + ' ' + unit;
          const notice = {
            level: level.id,
            low_since: level.low_since,
            key: keyOf(level),
            keeper: canRead ? keeper.id : null,
            title: items.get(level.item).name + ' runs low in ' + warehouse.name,
            message:
              'Usable: ' + quantity(level.usable_quantity) + '. Minimum: ' + quantity(level.minimum) +
              '. To order: ' + quantity(level.suggested_quantity) + ', up to the target of ' + quantity(level.target) + '.' +
              (canRead ? '' : ' This goes to the administrators because ' + warehouse.name + ' has no keeper who can sign in. Choose one.'),
          };
          try {
            await Notice.insert(notice);
          } catch (error) {
            if (error.code !== 'DUPLICATE_RECORD') throw error; // another server was first
          }
        }
      }
    `,
    capabilities: ['api.read', 'api.write'],
    memoryMb: 64,
  },
});
