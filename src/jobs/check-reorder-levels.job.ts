import { defineJob } from '@objectstack/spec';
import { STANDARD_UNIT_NAMES } from '@objectstack/spec/data';
import { DAYS } from '../posting/days.js';
import { PROJECTED } from '../posting/projected.js';
import { QUANTITIES } from '../posting/quantities.js';
import { SUMS_BY_PLACE } from '../posting/reserved.js';

/**
 * Rule 24, with rule 48 of docs/stages/02/design.md: works out for every reorder level what can be used, what is projected once every order has
 * moved, whether that is low and how much to order. A level whose item or warehouse is inactive is not low and has none of these quantities.
 *
 * It writes only the levels whose result has changed. On PostgreSQL a check of 10,000 levels beside 100,000 order lines that finds nothing new takes 2 to 3
 * seconds, and one that changes many takes about 20 ms for each, or 50 ms where it also sends a notice. So a run may reach its limit when some ten
 * thousand change at once. The next one finishes it, because what this one has written is then unchanged.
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
      const inChunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
      ${SUMS_BY_PLACE}${PROJECTED}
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
      // Balances of before they stored the item's code: after the update each run fills in some, found by the index, until none is left.
      const Balance = ctx.api.object('erp_stock_balance');
      const withoutCode = await Balance.find({ where: { item_code: null }, fields: ['id', 'item'], limit: 500 });
      const codes = await readBy('id', 'erp_item', withoutCode.map((balance) => balance.item), ['code']);
      for (const { id, item } of withoutCode)
        if (codes.has(item)) await Balance.update({ item_code: codes.get(item).code }, { multi: true, where: { id, item_code: null } }); // or deleted since
      for (let last = ''; ;) {
        const levels = await Level.find({ where: { id: { $gt: last } }, orderBy: [{ field: 'id', order: 'asc' }], limit: 200 });
        if (!levels.length) break;
        last = levels[levels.length - 1].id;
        // PLATFORM-GAP objectstack-ai/objectstack#44371: expanded with the levels, a warehouse that two of them share would be missing
        // from the second. So items and warehouses are read by themselves.
        const items = await readBy('id', 'erp_item', levels.map((level) => level.item), ['code', 'name', 'base_unit', 'active']);
        const warehouses = await readBy('id', 'erp_warehouse', levels.map((level) => level.warehouse), ['name', 'keeper', 'active']);
        const places = levels.filter((level) => items.has(level.item) && warehouses.has(level.warehouse));
        const stock = await projectedIn(places, today);
        for (const level of levels) {
          const item = items.get(level.item);
          const warehouse = warehouses.get(level.warehouse);
          if (!item || !warehouse) continue; // deleted since the level was read, and the level with it
          // The copy of a level that was saved while the code changed. That is no change of what the check finds.
          const { item_code } = level;
          if (item_code !== item.code) await Level.update({ item_code: item.code }, { multi: true, where: { id: level.id, item: item.id, item_code } });
          const watched = item.active !== false && warehouse.active !== false;
          const { usable, projected } = stock.get(placeOf(level));
          const suggested = watched ? suggestedBy(level, projected) : null;
          const is_low = suggested !== null;
          const found = {
            is_low,
            usable_quantity: watched ? fromWhole(usable) : null,
            projected_quantity: watched ? fromWhole(projected) : null,
            suggested_quantity: is_low ? fromWhole(suggested) : null,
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
          // With $in this deletes as many as are there, and answers that number. One id alone would fail when another server was first.
          const remove = (condition) => Notice.delete({ multi: true, where: { id: { $in: [id] }, ...condition } });
          if (!missing.has(key)) {
            await remove();
            continue;
          }
          // Not sent within ten minutes, it will not be: the server stopped. It is written again by whoever gets to delete it.
          const lost = !told && Date.now() - new Date(created_at) > 600_000;
          if (!lost || (await remove({ told: false })) !== 1) missing.delete(key);
        }
        if (!missing.size) continue;

        const about = [...missing.values()].filter((level) => items.has(level.item) && warehouses.has(level.warehouse));
        const keepers = about.map((level) => warehouses.get(level.warehouse).keeper);
        const users = await readBy('id', 'sys_user', keepers, ['banned']);
        const members = await ctx.api.object('sys_member').find({ where: { user_id: { $in: keepers } }, fields: ['user_id', 'organization_id'] });
        const ownUnits = await readBy('code', 'sys_unit', about.map((level) => level.unit), ['label']);
        for (const level of about) {
          const warehouse = warehouses.get(level.warehouse);
          const keeper = users.get(warehouse.keeper);
          // Someone who has left the organization finds nothing of it in the inbox.
          const isMember = members.some((member) => member.user_id === warehouse.keeper && member.organization_id === level.organization_id);
          const canRead = keeper && !keeper.banned && isMember;
          const unit = standardUnits[level.unit] ?? ownUnits.get(level.unit)?.label ?? level.unit;
          const quantity = (value) => fromWhole(whole(value)) + ' ' + unit;
          const notice = {
            level: level.id,
            low_since: level.low_since,
            key: keyOf(level),
            keeper: canRead ? keeper.id : null,
            title: items.get(level.item).name + ' runs low in ' + warehouse.name,
            message:
              'Usable: ' + quantity(level.usable_quantity) + '. Projected: ' + quantity(level.projected_quantity) + '. Minimum: ' + quantity(level.minimum) +
              '. To order: ' + quantity(level.suggested_quantity) + ', up to the target of ' + quantity(level.target) + '.' +
              (canRead ? '' : ' This goes to the administrators because ' + warehouse.name + ' has no keeper who can read it. Choose one.'),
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
