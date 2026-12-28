import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import type { PlanSuggestion } from '../../planning/calculate.js';
import type { Ctx } from '../context.js';
import { dayOf, dayText, later } from '../days.js';
import { chosenSupplier, draftOrders, isActive, overOf, type LineToOrder } from '../orders/draft-orders.js';
import { mayPressOn, tickedOf, type Ticked } from '../pressed.js';
import { activeBills, makeWorkOrders } from '../production/orders-to-make.js';
import { fromWhole, whole } from '../quantities.js';
import { allOf, byId, compare, inChunks } from '../records.js';
import { refuseAll, type Finding } from '../refusals.js';
import { makeRequests } from '../requests/requests.js';
import { listed } from '../stock/low-levels.js';
import { lookAgain } from './look-again.js';
import { takePlan, thePlan } from './plan-row.js';

/**
 * *Order*, *Request* and *Make* on ticked suggestions: rules 263 to 265 of docs/stages/05/design.md.
 *
 * The plan is taken first (src/logic/planning/plan-row.ts). So whoever accepts something at the same moment waits until this one has ended, no run writes meanwhile, and one that is reading reads
 * again. Then what can be left alone without looking at the stock is, and what remains is looked at again as things are now.
 */
type Row = AppRecord<'erp_suggestion'>;
interface Suggestion {
  row: Row;
  item: AppRecord<'erp_item'>;
  place: AppRecord<'erp_warehouse'>;
  /** Its own days, or today when they have passed (rules 263 and 264). */
  needed_on: string;
  start_on: string;
}
/** What was made of it, as fields of the suggestion. */
type Made = Pick<Row, 'purchase_order'> | Pick<Row, 'purchase_request'> | Pick<Row, 'work_order'>;

const MOST_TICKED = 500;
/** How long a press may take before the platform stops it, in milliseconds: the `timeoutMs` of the three actions, and the most that it allows. */
export const LONGEST_PRESS = 30_000;
/** What so many suggestions may still need once the plan is taken. *Make* is the slowest: 2.5 s for 100 and 9.8 s for 500 in docs/stages/05/trials.md. */
const timeFor = (ticked: number) => 2_000 + 20 * ticked;
/** Rule 264: "At most 50 items are planned again in one press". */
const MOST_AGAIN = 50;

/** Whether what comes out now is what the suggestion says. */
const isSame = ({ row, needed_on }: Suggestion, now: PlanSuggestion) =>
  whole(row.quantity) === now.quantity && (needed_on === now.needed_on || Boolean(row.opened_by_minimum && now.opened_by_minimum));

/**
 * Rule 264, for the ticked suggestions of one item and place, and what comes out for it now, both by day: "A ticked suggestion is accepted if one with the same quantity and the same *needed on*
 * comes out that answers for no other ticked one, and if every earlier one that comes out answers for a ticked one too."
 *
 * So each that comes out, one after the other, gets a ticked one, until there is none for the next. One that has another already lets go of it when that one can have another: what the
 * minimum has opened may answer for several.
 */
export const answered = (ticked: Suggestion[], now: PlanSuggestion[]): Set<Suggestion> => {
  const has = new Map<Suggestion, PlanSuggestion>();
  const find = (one: PlanSuggestion, asked: Set<Suggestion>): boolean =>
    ticked.some((suggestion) => {
      if (asked.has(suggestion) || !isSame(suggestion, one)) return false;
      asked.add(suggestion);
      const other = has.get(suggestion);
      if (other && !find(other, asked)) return false;
      has.set(suggestion, one);
      return true;
    });
  for (const one of now) if (!find(one, new Set())) break;
  return new Set(has.keys());
};

/** What was left alone, and why: a reason of SUGGESTIONS_NOT_ACCEPTED. */
class LeftAlone {
  readonly found: Finding[] = [];
  private readonly names = new Map<string, string[]>();
  add(reason: string, name: string, params: Record<string, string> = {}) {
    this.found.push({ reason, params });
    this.names.set(reason, [...(this.names.get(reason) ?? []), name]);
  }
  /** For the answer of the button: the names by reason. A part that is not in the answer is not shown. */
  byReason() {
    return Object.fromEntries([...this.names].map(([reason, names]) => [reason, listed([...new Set(names)])]));
  }
}

const accept = async <Result>(
  ctx: ActionContext<'erp_suggestion', unknown>, input: Ticked, capability: string, kind: 'order' | 'make',
  /** What only this button asks of a suggestion: a reason to leave it alone, with its params. */
  ready: (suggestions: Suggestion[]) => Promise<(suggestion: Suggestion) => Finding | undefined>,
  /** Makes the drafts and answers what was made of each suggestion, and what the button tells. */
  make: (accepted: Suggestion[]) => Promise<{ of: Map<Suggestion, Made>; made: Result; more?: object }>,
) => {
  const ticked = [...new Set(tickedOf(input, ctx))].sort();
  mayPressOn(ctx, ticked, capability);
  if (ticked.length > MOST_TICKED) throw { code: 'TOO_MANY_SUGGESTIONS', params: { ticked: String(ticked.length) } };
  const today = dayOf(ctx, new Date());
  const began = Date.now();
  await thePlan(ctx);
  return ctx.api.transaction(async () => {
    await takePlan(ctx);
    // Others may have come first, one after the other. Whoever has too little time left then is told to try again, before the platform stops them half way with an error of its own.
    if (Date.now() - began + timeFor(ticked.length) > LONGEST_PRESS) throw { code: 'PLAN_IS_BEING_WRITTEN' };
    const left = new LeftAlone();
    const rows = [...(await byId(ctx, 'erp_suggestion', ticked)).values()];
    // Rule 263: when one is not there any more, nothing is accepted. One that was gone before the button was pressed does not come here: the platform refuses the whole press then, and says how
    // many are gone. This is for a run that took it away while this waited for the plan.
    if (rows.length < ticked.length) throw { code: 'SUGGESTIONS_NOT_ACCEPTED', reason: 'gone', params: { count: String(ticked.length - rows.length), ticked: String(ticked.length) } };
    const items = await byId(ctx, 'erp_item', rows.map((row) => row.item));
    const warehouses = await byId(ctx, 'erp_warehouse', rows.map((row) => row.warehouse));
    const upToToday = (day: unknown) => (dayText(day) < today ? today : dayText(day));
    const suggestions = rows
      .map((row): Suggestion => ({ row, item: items.get(row.item!)!, place: warehouses.get(row.warehouse!)!, needed_on: upToToday(row.needed_on), start_on: upToToday(row.start_on) }))
      .sort((a, b) => compare(a.item.code!, b.item.code!) || compare(a.place.code!, b.place.code!) || compare(dayText(a.row.needed_on), dayText(b.row.needed_on)) || compare(a.row.id, b.row.id));
    const leave = (suggestion: Suggestion, reason: string, params: Record<string, string> = {}) => {
      const about = { item: suggestion.item.code!, warehouse: suggestion.place.code!, day: dayText(suggestion.row.needed_on) };
      left.add(reason, `${about.item} ${about.day}`, { ...about, ...params });
    };
    /** Those that `why` finds nothing against. */
    const without = (some: Suggestion[], why: (suggestion: Suggestion) => Finding | undefined) =>
      some.filter((suggestion) => {
        const found = why(suggestion);
        if (found) leave(suggestion, found.reason, found.params);
        return !found;
      });

    // Rule 263: what is left alone and named.
    const documents = await documentsOf(ctx, rows);
    const main = (await ctx.api.object('erp_settings').findOne({ where: { key: 'settings' } }))?.main_warehouse;
    // Rule 252: without an active one nothing is planned, for no warehouse.
    const nothingIsPlanned = () => refuseAll('SUGGESTIONS_NOT_ACCEPTED', [{ reason: 'no_main_warehouse', params: {} }]);
    if (!main || warehouses.get(main)?.active === false) nothingIsPlanned();
    const buttonMinds = await ready(suggestions);
    let open = without(suggestions, (suggestion) => {
      const { row, item, place } = suggestion;
      if (row.status !== 'open') {
        const document = documents.get(row.id);
        return document ? { reason: 'accepted', params: { document } } : { reason: 'accepted_deleted' };
      }
      if (row.kind !== kind) return { reason: row.kind === 'make' ? 'to_make' : 'to_order' };
      if (item.planned_by !== 'need') return { reason: 'not_by_need' };
      if (item.active === false) return { reason: 'item_inactive' };
      if (place.active === false || (place.id !== main && place.planned !== 'by_itself')) return { reason: 'not_a_place' };
      return buttonMinds(suggestion);
    });

    // "One that is not the earliest open one of its item and place, unless the earlier ones are ticked with it."
    const inPlace = ({ item, warehouse }: Pick<Row, 'item' | 'warehouse'>) => `${item}|${warehouse}`;
    const allOpen = new Map<string, Row[]>();
    const ids = [...new Set(open.map(({ item }) => item.id))];
    for (const some of inChunks(ids, 100))
      for (const row of await allOf(ctx, 'erp_suggestion', { item: { $in: some }, status: 'open' }, ['item', 'warehouse', 'quantity', 'needed_on'])) allOpen.set(inPlace(row), [...(allOpen.get(inPlace(row)) ?? []), row]);
    const isTicked = new Set(ticked);
    open = without(open, ({ row }) => (allOpen.get(inPlace(row))!.some(({ id, needed_on }) => !isTicked.has(id) && dayText(needed_on) < dayText(row.needed_on)) ? { reason: 'earlier_first' } : undefined));

    // Rule 264: "the cover of its item is worked out as it is now, the suggestion included. If that is not above what the run left, it is accepted. If it is above, the item is planned once more."
    const again = open.length ? await lookAgain(ctx, [...new Set(open.map(({ item }) => item.id))], today) : undefined;
    if (open.length && !again) nothingIsPlanned();
    if (again) {
      const left_by_run = new Map<string, number>();
      for (const some of inChunks(ids, 100))
        for (const row of await allOf(ctx, 'erp_plan_item', { item: { $in: some } }, ['item', 'warehouse', 'cover', 'cover_counted']))
          left_by_run.set(inPlace(row), whole(row.cover_counted ?? row.cover)); // a plan of before 0.3.0 has only the cover, which was cut off then
      const cover = new Map(again.plan.items.map(({ item, place, cover_without_suggestions }) => [inPlace({ item, warehouse: place }), cover_without_suggestions]));
      const isAbove = ({ row }: Suggestion) => {
        const key = inPlace(row);
        const now = (cover.get(key) ?? 0) + allOpen.get(key)!.reduce((sum, { quantity }) => sum + whole(quantity), 0);
        return !left_by_run.has(key) || now > left_by_run.get(key)!;
      };
      const above = open.filter(isAbove);
      const planned = new Set([...new Set(above.map(({ item }) => item.id))].slice(0, MOST_AGAIN)); // they stand by code
      const groups = new Map<string, Suggestion[]>();
      for (const suggestion of above) groups.set(inPlace(suggestion.row), [...(groups.get(inPlace(suggestion.row)) ?? []), suggestion]);
      const same = new Set([...groups].flatMap(([key, some]) => [...answered(some, again.plan.suggestions.filter(({ item, place }) => inPlace({ item, warehouse: place }) === key))]));
      const isOver = new Set(above);
      open = without(open, (suggestion) => {
        if (!isOver.has(suggestion)) return undefined;
        if (!planned.has(suggestion.item.id)) return { reason: 'too_many_changed' };
        return same.has(suggestion) ? undefined : { reason: 'changed' };
      });
    }
    if (!open.length) refuseAll('SUGGESTIONS_NOT_ACCEPTED', left.found);

    const { of, made, more } = await make(open);
    const Suggestions = ctx.api.object('erp_suggestion');
    const together = new Map<string, { values: Made; ids: string[] }>();
    for (const [{ row }, values] of of) {
      const key = JSON.stringify(values);
      if (!together.has(key)) together.set(key, { values, ids: [] });
      together.get(key)!.ids.push(row.id);
    }
    // "A suggestion is accepted once." Nobody else can have taken one, because everybody takes the plan first: if one is not open here, nothing at all is made.
    for (const { values, ids } of together.values()) {
      const taken = await Suggestions.update({ status: 'accepted', ...values }, { multi: true, where: { id: { $in: ids }, status: 'open' } });
      if (taken !== ids.length) throw { code: 'PLAN_IS_BEING_WRITTEN' };
    }
    return { made, ...more, ...left.byReason() };
  }, { require: true });
};

/** The number of what was made of each of these suggestions that is accepted already. A document that was deleted since has none. */
const documentsOf = async (ctx: Ctx, rows: Row[]) => {
  const orders = await byId(ctx, 'erp_purchase_order', rows.map((row) => row.purchase_order), ['order_number']);
  const requests = await byId(ctx, 'erp_purchase_request', rows.map((row) => row.purchase_request), ['request_number']);
  const workOrders = await byId(ctx, 'erp_work_order', rows.map((row) => row.work_order), ['order_number']);
  return new Map(rows.map((row) => [
    row.id, orders.get(row.purchase_order!)?.order_number ?? requests.get(row.purchase_request!)?.request_number ?? workOrders.get(row.work_order!)?.order_number,
  ]));
};
/** "*Expected on* = *order on* + days to get it", and *due on* the same. */
const thereOn = ({ start_on, item }: Suggestion) => later(start_on, Number(item.days_to_get_it ?? 0));

interface Chosen extends Ticked {
  supplier?: string | null;
}
/** "*Order* makes draft purchase orders from ticked suggestions to order, one for each supplier and planning place: the chosen supplier, or else each item's preferred one." */
export const orderSuggestions = async (input: Chosen, ctx: ActionContext<'erp_suggestion', unknown>) => {
  let suppliers = new Map<string, AppRecord<'erp_supplier'>>();
  const supplierOf = ({ item }: Suggestion) => input.supplier || item.preferred_supplier || '';
  return accept(ctx, input, 'erp_keep_purchase_orders', 'order', async (suggestions) => {
    const chosen = input.supplier && suggestions.length ? await chosenSupplier(ctx, input.supplier, suggestions[0].row.organization_id, 'SUGGESTIONS_NOT_ACCEPTED') : null;
    suppliers = chosen ? new Map([[chosen.id, chosen]]) : await byId(ctx, 'erp_supplier', suggestions.map(supplierOf));
    return (suggestion) => (isActive(suppliers.get(supplierOf(suggestion))) ? undefined : { reason: 'no_supplier' });
  }, async (accepted) => {
    const groups = new Map<string, Suggestion[]>();
    for (const suggestion of accepted) {
      const key = `${supplierOf(suggestion)}|${suggestion.place.id}`;
      groups.set(key, [...(groups.get(key) ?? []), suggestion]);
    }
    const nameOf = ([one]: Suggestion[]) => suppliers.get(supplierOf(one))!.code!;
    const of = new Map<Suggestion, Made>();
    const made: { order: string; supplier: string; warehouse: string; lines: string }[] = [];
    const overs: Parameters<typeof overOf>[0] = [];
    for (const some of [...groups.values()].sort((a, b) => compare(nameOf(a), nameOf(b)) || compare(a[0].place.code!, b[0].place.code!))) {
      const lines = some.map((suggestion): LineToOrder => ({
        item: suggestion.item.id, warehouse: suggestion.place.id, quantity: Number(suggestion.row.quantity), unit: suggestion.item.base_unit!, base_unit: suggestion.item.base_unit!, base_units_per_unit: 1,
        expected_on: thereOn(suggestion),
      }));
      const [{ id, over, ...order }] = await draftOrders(ctx, new Map([[supplierOf(some[0]), lines]]), suppliers, { by_the_box: true }); // one, because at most 500 are ticked
      overs.push({ over });
      made.push({ ...order, warehouse: some[0].place.code! });
      for (const suggestion of some) of.set(suggestion, { purchase_order: id });
    }
    return { of, made, more: { over_blanket: overOf(overs) } };
  });
};

/** "*Request* makes one draft request in base units with *needed by* in place of *expected on*." */
export const requestSuggestions = async (input: Ticked, ctx: ActionContext<'erp_suggestion', unknown>) =>
  accept(ctx, input, 'erp_work_with_plan', 'order', async () => () => undefined, async (accepted) => {
    const [{ id, request, lines }] = await makeRequests(ctx, accepted.map((suggestion) => ({
      item: suggestion.item.id, warehouse: suggestion.place.id, quantity: Number(suggestion.row.quantity), unit: suggestion.item.base_unit, base_unit: suggestion.item.base_unit, needed_by: thereOn(suggestion),
    })));
    return { of: new Map(accepted.map((suggestion) => [suggestion, { purchase_request: id }])), made: [{ request, lines }] };
  });

/**
 * "*Make* makes one draft work order for each ticked suggestion to make, from the bill that is active then, with the place's warehouse for materials and product, its *start on*, and *due on* =
 * *start on* + days to get it."
 */
export const makeSuggestions = async (input: Ticked, ctx: ActionContext<'erp_suggestion', unknown>) => {
  let bills: Awaited<ReturnType<typeof activeBills>> = new Map();
  return accept(ctx, input, 'erp_keep_work_orders', 'make', async (suggestions) => {
    bills = await activeBills(ctx, suggestions.map(({ item }) => item.id));
    return ({ item }) => (bills.has(item.id) ? undefined : { reason: 'no_bill' });
  }, async (accepted) => {
    const orders = await makeWorkOrders(ctx, accepted.map((suggestion) => ({
      item: suggestion.item, warehouse: suggestion.place.id, quantity: whole(suggestion.row.quantity), more: { start_on: suggestion.start_on, due_on: thereOn(suggestion) },
    })), bills);
    return {
      of: new Map(accepted.map((suggestion, i) => [suggestion, { work_order: orders[i].id }])),
      made: orders.map(({ order, item, quantity }, i) => ({ order, item, quantity: fromWhole(whole(quantity)), start_on: accepted[i].start_on })),
    };
  });
};
