import type { Plan, PlanFor, PlanInput } from '../../src/planning/calculate';
import type { Plan as OraclePlan, PlanBooks, PlanRef } from '../oracle/planning';

/** The books of the second calculation (test/oracle/README.md) as a run would read them, and both plans in one form to compare them. */

const whole = (quantity: string | number | undefined) => Math.round(Number(quantity ?? 0) * 1e5);
const lineId = ({ document, line }: PlanRef) => `${document}/${line}`;
/** Its documents have a number to sort by, which ours have in their text. */
const text = (number: number) => String(number).padStart(9, '0');

export function inputOf(books: PlanBooks): PlanInput {
  const needed = books.items.filter(({ planned }) => planned === 'by need');
  const materials = new Set(books.workOrders.flatMap(({ order, materials: list }) => list.map(({ line }) => lineId({ document: order, line }))));
  const madeFor = (one: PlanRef | undefined): PlanFor => {
    const id = one ? lineId(one) : null;
    return id && materials.has(id) ? { for_sales_order_line: null, for_material: id } : { for_sales_order_line: id, for_material: null };
  };
  return {
    today: books.today,
    settings: { main_warehouse: books.main!, too_early_days: books.tooEarly, less_needed_percent: Number(books.lessNeeded) },
    warehouses: books.warehouses.map(({ code, active, planned }) => ({
      id: code,
      active,
      planned: typeof planned === 'object' ? 'with_another' : ({ 'with the main one': 'with_main', 'by itself': 'by_itself', 'not at all': 'not_at_all' } as const)[planned],
      planned_with: typeof planned === 'object' ? planned.with : null,
    })),
    items: needed.map(({ code, active, decimals, by, days, smallest, multiples, together }) => ({
      id: code,
      code,
      active: active !== false,
      base_unit: 'piece',
      decimals,
      get_it_by: by!,
      days_to_get_it: days ?? 0,
      smallest_order: smallest === undefined ? null : whole(smallest),
      in_multiples_of: multiples === undefined ? null : whole(multiples),
      days_together: together ?? 0,
    })),
    bills: books.bills.map(({ item, makes, otherUnit }) => ({ id: `bill of ${item}`, item, base_unit: otherUnit ? 'box' : 'piece', makes: whole(makes) })),
    bill_lines: books.bills.flatMap(({ item: product, lines }) =>
      lines.map(({ item, quantity, waste }, i) => ({ bill: `bill of ${product}`, line_number: i + 1, item, base_quantity: whole(quantity), waste_percent: waste === undefined ? null : Number(waste) })),
    ),
    minimums: books.levels.map(({ item, warehouse, minimum }) => ({ item, warehouse, minimum: whole(minimum) })),
    stock: books.stock.map(({ item, warehouse, quantity }) => ({ item, warehouse, usable: whole(quantity) })),
    sales_order_lines: books.sales.map(({ order, number, line, item, warehouse, quantity, reserved, promised, wanted }) => ({
      id: lineId({ document: order, line }), order_number: text(number), line_number: line, item, warehouse, open: whole(quantity), reserved: whole(reserved), promised_on: promised ?? null, wanted_on: wanted ?? null,
    })),
    purchase_order_lines: books.purchases.map(({ order, number, line, item, warehouse, confirmed, quantity, expected, date, entered, request, for: one }) => ({
      id: lineId({ document: order, line }), order_number: text(number), line_number: line, item, warehouse, confirmed, quantity: whole(quantity), expected_on: expected ?? null, order_date: date, entered_on: entered,
      request_line: request ? lineId(request) : null, ...madeFor(one),
    })),
    purchase_request_lines: books.requests.map(({ request, number, line, item, warehouse, submitted, quantity, neededBy, entered, for: one }) => ({
      id: lineId({ document: request, line }), request_number: text(number), line_number: line, item, warehouse, submitted, quantity: whole(quantity), needed_by: neededBy ?? null, entered_on: entered, ...madeFor(one),
    })),
    work_orders: books.workOrders.map(({ order, number, product, to, quantity, live, start, due, entered, for: one }) => ({
      id: order, order_number: text(number), product, product_days: books.items.find(({ code }) => code === product)?.days ?? 0, product_warehouse: to, released: live, quantity: whole(quantity),
      start_on: start ?? null, due_on: due ?? null, entered_on: entered, ...madeFor(one),
    })),
    work_order_materials: books.workOrders.flatMap(({ order, materials: list }) =>
      list.map(({ line, item, warehouse, quantity, reserved }) => ({ id: lineId({ document: order, line }), work_order: order, line_number: line, item, warehouse, quantity: whole(quantity), reserved: whole(reserved) })),
    ),
  };
}

/** Everything that is reached from these items. */
function reachedFrom(items: string[], below: Map<string, string[]>): Set<string> {
  const reached = new Set(items);
  for (const item of reached) for (const next of below.get(item) ?? []) reached.add(next);
  return reached;
}

/**
 * Whether work orders may need each other in a ring, over the bills of what is suggested for them too. One that takes its own product alone makes none, and nothing is
 * suggested for an item whose bills go in a circle.
 */
export function ordersInARing({ workOrders, bills }: PlanBooks): boolean {
  const ofBills = new Map(bills.map(({ item, lines }) => [item, lines.map((line) => line.item)]));
  const below = new Map([...ofBills].filter(([item, materials]) => !reachedFrom(materials, ofBills).has(item)));
  for (const { product, materials } of workOrders) below.set(product, [...(below.get(product) ?? []), ...materials.map(({ item }) => item)]);
  return workOrders.some(({ product, materials }) => reachedFrom(materials.map(({ item }) => item).filter((item) => item !== product), below).has(product));
}

const sorted = <Row>(rows: Row[]) => rows.map((row) => JSON.stringify(row)).sort();

type Said = Record<'suggestions' | 'messages' | 'late' | 'cover' | 'could_not' | 'stuck' | 'misses', string[]>;
interface Row {
  suggestion: { item: string; place: string; kind: string; quantity: number; needed_on: string; on: string; ready_on: string | null; late_by: number; minimum_only: boolean; opened: boolean; waits_for: string[]; needs: string[]; more: number };
  message: { kind: string; id: string; item: string; place: string; quantity: number; day: string; would: string | number | null; rests_on: (string | null)[] };
  late: { line: string; item: string; quantity: number; day: string; possible_on: string | null; waits_for: string[] };
}

/**
 * Work orders that need each other in a ring leave one thing open. Whether one of them is there for the minimum only depends on which is planned first (README of the
 * second calculation), and with it who is late and what is asked for earlier.
 */
const inRings = {
  suggestion: ({ late_by: _, minimum_only: __, opened: ___, needs, more, ...rest }: Row['suggestion']) => ({ ...rest, needs: needs.length + more }),
  message: ({ kind }: Row['message']) => ['less needed', 'not needed'].includes(kind),
};
/**
 * Open in rule 261: whether a draft work order whose quantity is still 0 gets *still a draft*. It is left out until that is answered
 * (https://github.com/objectstack-ai/hoterp/issues/340#issuecomment-8068806948).
 */
const settled = ({ workOrders }: PlanBooks) => {
  const empty = new Set(workOrders.filter(({ quantity }) => !Number(quantity)).map(({ order }) => order));
  return ({ kind, id }: Row['message']) => kind !== 'still a draft' || !empty.has(id);
};
const inOneForm = (rings: boolean, suggestions: Row['suggestion'][], messages: Row['message'][], late: Row['late'][]) => ({
  suggestions: rings ? sorted(suggestions.map(inRings.suggestion)) : sorted(suggestions),
  messages: sorted(rings ? messages.filter(inRings.message) : messages),
  late: sorted(late),
});

/** What the plan says, each list sorted. */
export function said(plan: Plan, books: PlanBooks): Said {
  const rings = ordersInARing(books);
  const makes = new Map(books.workOrders.map(({ order, product }) => [order, product]));
  const problems = plan.items.flatMap(({ item, problems: list }) => list.map((one) => ({ item, ...one })));
  return {
    ...inOneForm(
      rings,
      plan.suggestions.map((one) => ({
        item: one.item, place: one.place, kind: one.kind, quantity: one.quantity, needed_on: one.needed_on, on: one.start_on, ready_on: one.ready_on, late_by: one.late_by ?? 0,
        minimum_only: one.minimum_only, opened: one.opened_by_minimum, waits_for: one.waits_for, needs: one.needs.map(({ kind, id }) => id ?? kind), more: one.more_needs,
      })),
      plan.messages.map(({ kind, id, item, place, quantity, day, wanted_on, wanted_quantity, rests_on }) => (
        { kind: kind.replaceAll('_', ' '), id, item, place, quantity, day, would: wanted_on ?? wanted_quantity, rests_on: [rests_on.day, rests_on.wanted_on] }
      )).filter(settled(books)),
      plan.lateLines.map(({ sales_order_line, item, quantity, day, possible_on, waits_for }) => ({ line: sales_order_line, item, quantity, day, possible_on, waits_for })),
    ),
    cover: sorted(plan.items.filter(({ cover }) => cover).map(({ item, place, cover }) => ({ item, place, cover }))),
    could_not: sorted([...new Set(problems.flatMap(({ item, reason }) => (reason === 'misses_need_of' || reason === 'waits_for_itself' ? [] : [`${item} ${reason}`])))]),
    stuck: sorted(problems.filter(({ reason }) => reason === 'waits_for_itself').flatMap(({ item, work_orders }) => {
      // Of a ring the other one names the work orders that make its first item, and none when only a suggestion does.
      const first = work_orders.filter((order) => makes.get(order) === item);
      return first.length ? first.map((order) => `${item} ${order}`) : [`${item} null`];
    })),
    misses: sorted([...new Set(problems.filter(({ reason }) => reason === 'misses_need_of').flatMap(({ item, items }) => items.map((of) => `${item} ${of}`)))]),
  };
}

const REASONS = { inactive: 'inactive', 'made from itself': 'made_from_itself', 'no active bill': 'no_active_bill', 'another base unit': 'other_base_unit' };

export function saidByTheOther(plan: OraclePlan, books: PlanBooks): Said {
  const rings = ordersInARing(books);
  return {
    ...inOneForm(
      rings,
      plan.suggestions.map((one) => ({
        item: one.item, place: one.place, kind: one.kind, quantity: whole(one.quantity), needed_on: one.neededOn, on: one.on, ready_on: one.readyOn, late_by: one.lateBy ?? 0,
        minimum_only: one.minimumOnly, opened: one.openedByMinimum, waits_for: one.waitsFor, needs: one.for.slice(0, 5), more: Math.max(0, one.for.length - 5),
      })),
      plan.messages.map(({ kind, document, line, item, place, quantity, day, would, restsOn }) => (
        { kind, id: line === null ? document : lineId({ document, line }), item, place, quantity: whole(quantity), day, would: would === null || would.includes('-') ? would : whole(would), rests_on: [restsOn.day, restsOn.would?.includes('-') ? restsOn.would : null] }
      )).filter(settled(books)),
      plan.late.map(({ order, line, item, quantity, day, possible, waitsFor }) => ({ line: lineId({ document: order, line }), item, quantity: whole(quantity), day, possible_on: possible, waits_for: waitsFor })),
    ),
    cover: sorted(plan.cover.filter(({ cover }) => Number(cover)).map(({ item, place, cover }) => ({ item, place, cover: whole(cover) }))),
    could_not: sorted(plan.couldNot.map(({ item, why }) => `${item} ${REASONS[why]}`)),
    // Without an order: suggestions make it, each with a row. That matters once, and where no work order does.
    stuck: sorted([...new Set(plan.stuck.filter((one) => one.order !== null || !plan.stuck.some(({ item, order }) => item === one.item && order !== null)).map(({ item, order }) => `${item} ${order}`))]),
    misses: sorted(plan.misses.map(({ item, of }) => `${item} ${of}`)),
  };
}
