import { BEYOND_STOCK } from '../posting/beyond-stock.js';

/**
 * The part of the hourly check that keeps the notices of rule 42: one `erp_reserved_beyond_notice` for each place on the list *Reserved Beyond Stock*, as
 * long as it is there. Its hook writes the words, and a flow sends it. Keeper, repetition and stand-ins are those of rule 25, see the check itself.
 *
 * The source text goes at the end of the check, whose `today`, `readBy` and `SUMS_BY_PLACE` it uses, with `usableAt`: what the check has found usable in the
 * places it looked at, so that these are not read again.
 */
export const BEYOND_STOCK_NOTICES = `${BEYOND_STOCK}
      const Beyond = ctx.api.object('erp_reserved_beyond_notice');
      await Beyond.delete({ multi: true, where: { $or: [{ item: null }, { warehouse: null }] } }); // of what somebody has deleted
      // The notices first: the list is then at least as new, so a notice of a place that is not on it belongs to one that is over.
      const written = [];
      for (let last = ''; ;) {
        const some = await Beyond.find({ where: { id: { $gt: last } }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 });
        written.push(...some);
        if (some.length < 1000) break;
        last = some[some.length - 1].id;
      }
      // Read anew where a notice is: what the check found usable there is older than what is reserved now.
      for (const notice of written) usableAt.delete(placeOf(notice));
      const untold = new Map((await beyondStock(today, {}, usableAt)).map((place) => [placeOf(place), place]));
      for (const { id, item, warehouse, told, created_at } of written) {
        const remove = (condition) => Beyond.delete({ multi: true, where: { id: { $in: [id] }, ...condition } });
        const place = placeOf({ item, warehouse });
        if (!untold.has(place)) {
          await remove();
          continue;
        }
        const lost = !told && Date.now() - new Date(created_at) > 600_000;
        if (!lost || (await remove({ told: false })) !== 1) untold.delete(place);
      }
      for (const some of inChunks([...untold.values()], 200)) {
        const warehouses = await readBy('id', 'erp_warehouse', some.map((place) => place.warehouse), ['keeper', 'organization_id']);
        const keepers = [...warehouses.values()].map((warehouse) => warehouse.keeper).filter(Boolean);
        const users = await readBy('id', 'sys_user', keepers, ['banned']);
        const members = await ctx.api.object('sys_member').find({ where: { user_id: { $in: keepers } }, fields: ['user_id', 'organization_id'] });
        for (const { item, warehouse } of some) {
          const { keeper, organization_id } = warehouses.get(warehouse) ?? {};
          const isMember = members.some((member) => member.user_id === keeper && member.organization_id === organization_id);
          const canRead = users.has(keeper) && !users.get(keeper).banned && isMember;
          try {
            await Beyond.insert({ item, warehouse, keeper: canRead ? keeper : null });
          } catch (error) {
            if (error.code !== 'DUPLICATE_RECORD') throw error; // another server was first
          }
        }
      }
`;
