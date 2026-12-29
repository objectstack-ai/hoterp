import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { refusals } from '../posting/refusals.js';

/**
 * Two people change what is planned with what at once: each takes the one row of the plan first, by a write that changes nothing, so the second waits and then sees
 * what the first has saved. A run holds that row for an instant only, before it writes and at its end.
 */
const ONE_AT_A_TIME = `
  await ctx.api.object('erp_plan').update({ key: 'plan' }, { multi: true, where: { key: 'plan' } });
  const Warehouse = ctx.api.object('erp_warehouse');
  /** Those that are planned together with this one by name. */
  const plannedWith = async (id) =>
    (await Warehouse.find({ where: { planned: 'with_another', planned_with: id }, fields: ['id', 'code'], orderBy: [{ field: 'code', order: 'asc' }], limit: 100 })).map(({ code }) => code).join(', ');
`;

/** Rule 252 of docs/stages/05/design.md: what may be chosen on a warehouse. One that is not planned together with another names none. */
export const KeepPlanningPlace = defineHook({
  name: 'erp_planning_place',
  label: 'A warehouse is planned with one that is planned by itself, and the main one as the main one',
  object: 'erp_warehouse',
  events: ['beforeInsert', 'beforeUpdate', 'beforeRestore'], // it writes nothing on a warehouse that comes back (rule 25a of stage 1): that has been through it before
  condition: P`(previous == null && has(record.planned) && record.planned != 'with_main') || (previous != null && (record.planned != previous.planned || record.planned_with != previous.planned_with))`,
  runAs: 'system',
  refusals: refusals('WAREHOUSE_NOT_PLANNED_SO'),
  body: {
    language: 'js',
    source: `${ONE_AT_A_TIME}
      const { id, code: warehouse, planned, planned_with } = { ...ctx.previous, ...ctx.input };
      const refuse = (reason, params) => { throw { code: 'WAREHOUSE_NOT_PLANNED_SO', reason, params: { warehouse, ...params } }; };
      const main = (await ctx.api.object('erp_settings').findOne({ where: { key: 'settings' } }))?.main_warehouse ?? null;
      if (id && id === main && planned && planned !== 'with_main') refuse();
      if (planned !== 'with_another') ctx.input.planned_with = null;
      else if (planned_with) { // the platform asks for one
        if (planned_with === id) refuse('itself');
        const other = await Warehouse.findOne({ where: { id: planned_with }, fields: ['id', 'code', 'planned'] });
        if (planned_with === main) refuse('with_main', { other: other.code });
        if (other && other.planned !== 'by_itself') refuse('not_by_itself', { other: other.code });
      }
      if (id && planned !== 'by_itself') {
        const warehouses = await plannedWith(id);
        if (warehouses) refuse('others_with_it', { warehouses });
      }
    `,
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 10_000,
  },
});

/** Rule 252: which warehouse can be the main one. The first time it is the only active one, if there is just one. */
export const KeepMainWarehouse = defineHook({
  name: 'erp_main_warehouse',
  label: 'The main warehouse for planning is planned as the main one',
  object: 'erp_settings',
  events: ['beforeInsert', 'beforeUpdate'],
  condition: P`previous == null || record.main_warehouse != previous.main_warehouse`,
  runAs: 'system',
  refusals: refusals('MAIN_WAREHOUSE_NOT_POSSIBLE'),
  body: {
    language: 'js',
    source: `${ONE_AT_A_TIME}
      if (!ctx.previous && !ctx.input.main_warehouse) {
        const active = await Warehouse.find({ where: { active: true }, fields: ['id', 'planned'], limit: 2 });
        if (active.length === 1 && (active[0].planned ?? 'with_main') === 'with_main') ctx.input.main_warehouse = active[0].id;
        return;
      }
      if (!ctx.input.main_warehouse) return;
      const chosen = await Warehouse.findOne({ where: { id: ctx.input.main_warehouse }, fields: ['id', 'code', 'planned'] });
      if (!chosen) return; // the platform refuses it
      const warehouses = await plannedWith(chosen.id);
      const refuse = (reason) => { throw { code: 'MAIN_WAREHOUSE_NOT_POSSIBLE', reason, params: { warehouse: chosen.code, warehouses } }; };
      if (warehouses) refuse('others_with_it');
      if ((chosen.planned ?? 'with_main') !== 'with_main') refuse();
    `,
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 10_000,
  },
});
