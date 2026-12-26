import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { PLACES } from '../planning/places.js';
import { QUANTITIES } from '../posting/quantities.js';
import { refusals } from '../posting/refusals.js';

/** Rule 251 of docs/stages/05/design.md: smallest order and multiples have no more decimals than the item, also when those change. */
export const KeepPlannedQuantities = defineHook({
  name: 'erp_planned_quantities',
  label: 'Smallest order and multiples of an item have no more decimals than the item',
  object: 'erp_item',
  events: ['beforeInsert', 'beforeUpdate'],
  condition: P`((has(record.smallest_order) && record.smallest_order != null) || (has(record.in_multiples_of) && record.in_multiples_of != null)) && (previous == null || record.decimals != previous.decimals || record.smallest_order != previous.smallest_order || record.in_multiples_of != previous.in_multiples_of)`,
  refusals: refusals('PLANNED_QUANTITY_NOT_POSSIBLE'),
  body: {
    language: 'js',
    source: `${QUANTITIES}
      const { code, decimals, smallest_order, in_multiples_of } = { ...ctx.previous, ...ctx.input };
      for (const [quantity, whole_reason, reason] of [[smallest_order, 'smallest_whole'], [in_multiples_of, 'multiple_whole', 'multiple']]) {
        if (quantity === null || quantity === undefined || Number.isNaN(Number(quantity))) continue; // the platform refuses what is no number
        // A sixth decimal is rounded away by whole(), so the number itself is looked at.
        if (Number(Number(quantity).toFixed(Number(decimals))) === Number(quantity)) continue;
        throw { code: 'PLANNED_QUANTITY_NOT_POSSIBLE', reason: Number(decimals) === 0 ? whole_reason : reason, params: { item: code, quantity: String(quantity), decimals: String(decimals) } };
      }
    `,
    timeoutMs: 5_000,
  },
});

/**
 * Rule 252: whoever sets the first item to *by need* is told which warehouses are planned together and which are left out, because one for returned or damaged goods
 * has to be marked, or its stock counts.
 */
export const TellPlannedPlaces = defineHook({
  name: 'erp_first_planned_item',
  label: 'The first item planned by need names the warehouses that are planned',
  object: 'erp_item',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 300, // after everything that can refuse
  condition: P`has(record.planned_by) && record.planned_by == 'need' && (previous == null || previous.planned_by != 'need')`,
  runAs: 'system',
  texts: {
    places: { message: 'Planned together, and all their stock counts: {{places}}.', params: ['places'] },
    places_and_left_out: { message: 'Planned together, and all their stock counts: {{places}}. Left out: {{left_out}}.', params: ['places', 'left_out'] },
    no_main: { message: 'Nothing is planned yet: choose the main warehouse for planning in HotERP Settings.' },
  },
  body: {
    language: 'js',
    source: `${PLACES}
      if (await ctx.api.object('erp_item').findOne({ where: { planned_by: 'need' }, fields: ['id'] })) return;
      const settings = await ctx.api.object('erp_settings').findOne({ where: { key: 'settings' } });
      const warehouses = await ctx.api.object('erp_warehouse').find({ where: { active: true }, fields: ['id', 'code', 'active', 'planned', 'planned_with'], limit: 1000 });
      const { places, leftOut } = placesIn(warehouses, settings?.main_warehouse ?? null);
      if (!places.length) return ctx.notice(await ctx.text('no_main'));
      const listed = places.map((place) => named(place.warehouses)).join('; ');
      ctx.notice(leftOut.length ? await ctx.text('places_and_left_out', { places: listed, left_out: named(leftOut) }) : await ctx.text('places', { places: listed }));
    `,
    capabilities: ['api.read'],
    timeoutMs: 5_000,
  },
});
