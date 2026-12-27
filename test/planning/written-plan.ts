import { expect } from 'vitest';
import type { Plan } from '../../src/planning/calculate';
import { workOut, type PlanBooks } from '../oracle/planning';
import { said, saidByTheOther } from './second-calculation';

type Row = Record<string, any>;
interface Room {
  rows(object: string): Promise<Row[]>;
  codeOf(id: unknown): string | null;
}
/** What the second calculation calls the records of the app: a line 'S1/1' by its id, and an order by its id or its number. Without them both have the same names. */
export interface Names {
  line(id: string): string;
  order(idOrNumber: string): string;
}
const REASONS: [RegExp, Plan['items'][number]['problems'][number]['reason']][] = [
  [/^It is inactive\.$/, 'inactive'], [/^It is made from itself/, 'made_from_itself'], [/^We make it, and it has no active bill/, 'no_active_bill'], [/^Its base unit has changed/, 'other_base_unit'],
  [/^Its plan misses .*: (.*)\.$/, 'misses_need_of'], [/^These work orders wait for their own product: (.*)\.$/, 'waits_for_itself'],
];
const count = (value: unknown) => Math.round(Number(value ?? 0) * 1e5);
const dayOf = (value: unknown) => (value == null ? null : String(value instanceof Date ? value.toISOString() : value).slice(0, 10));

/** The rows of the lists of the plan as the calculation gave them, except that a need is known by what the text says of it: for a material, the work order. */
const written = async ({ rows, codeOf }: Room, names: Names): Promise<Plan> => {
  const codes = (text: string | null) => (text ? text.split(', ') : []);
  const about = (row: Row) => ({ item: codeOf(row.item)!, place: codeOf(row.warehouse)! });
  const needOf = (line: string) => {
    const said = line.slice(0, line.lastIndexOf(': '));
    if (said === 'Minimum') return { kind: 'minimum' as const, id: null };
    if (said.startsWith('Suggested ')) return { kind: 'suggestion' as const, id: said.slice(10) };
    const [number, at] = said.split(' · ');
    return at ? { kind: 'sales_order_line' as const, id: `${names.order(number)}/${at}` } : { kind: 'work_order_material' as const, id: names.order(number) };
  };
  return {
    suggestions: (await rows('erp_suggestion')).map((row) => {
      const lines: string[] = row.what_for.split('\n');
      const more = /^And (\d+) more$/.exec(lines.at(-1)!);
      return {
        ...about(row), kind: row.kind, quantity: count(row.quantity), needed_on: dayOf(row.needed_on)!, start_on: dayOf(row.start_on)!, ready_on: dayOf(row.ready_on), late_by: row.late_by == null ? null : Number(row.late_by),
        minimum_only: Boolean(row.minimum_only), opened_by_minimum: Boolean(row.opened_by_minimum), waits_for: codes(row.waits_for),
        needs: (more ? lines.slice(0, -1) : lines).map((line) => ({ ...needOf(line), quantity: 0, day: '' })), more_needs: more ? Number(more[1]) : 0,
      };
    }),
    messages: (await rows('erp_plan_message')).map((row) => ({
      ...about(row), kind: row.kind, about: row.work_order ? 'work_order' as const : row.purchase_order_line ? 'purchase_order_line' as const : 'purchase_request_line' as const,
      id: row.work_order ? names.order(row.work_order) : names.line(row.purchase_order_line ?? row.purchase_request_line), quantity: count(row.quantity), day: dayOf(row.day)!, wanted_on: dayOf(row.wanted_on),
      wanted_quantity: row.wanted_quantity == null ? null : count(row.wanted_quantity), rests_on: { day: dayOf(row.rests_on_day), wanted_on: dayOf(row.rests_on_wanted) },
    })),
    lateLines: (await rows('erp_plan_late_line')).map((row) => (
      { ...about(row), sales_order_line: names.line(row.sales_order_line), quantity: count(row.quantity), day: dayOf(row.day)!, possible_on: dayOf(row.possible_on), waits_for: codes(row.waits_for) }
    )),
    items: (await rows('erp_plan_item')).map((row) => ({
      ...about(row), cover: count(row.cover), cover_counted: count(row.cover_counted), cover_without_suggestions: 0,
      problems: (row.problem ? row.problem.split('\n') : []).map((sentence: string) => {
        const [pattern, reason] = REASONS.find(([one]) => one.test(sentence))!;
        const named = codes(pattern.exec(sentence)![1] ?? null);
        return { reason, items: reason === 'misses_need_of' ? named : [], work_orders: reason === 'waits_for_itself' ? named.map(names.order) : [] };
      }),
    })),
  };
};

/**
 * The lists of the plan in the app are what the second calculation works out for these books (test/oracle/README.md).
 *
 * Not compared: the quantity and the day of each need in *What It Is For*, which installed-examples.test.ts holds to numbers worked out by hand; the supplier of a suggestion; items whose cover is 0;
 * and where work orders need each other in a ring, who is late, what is for the minimum only and which messages are about days (`inRings` in second-calculation.ts).
 */
export const expectSamePlan = async (room: Room, books: PlanBooks, names: Names = { line: (id) => id, order: (id) => id }) => {
  const materials = new Map(books.workOrders.flatMap(({ order, materials: list }) => list.map(({ line }) => [`"${order}/${line}"`, `"${order}"`])));
  /** The app names the work order of a material, and the second calculation the material. */
  const byOrder = (all: ReturnType<typeof said>) => ({ ...all, suggestions: all.suggestions.map((one) => one.replace(/"[^"]*"/g, (text) => materials.get(text) ?? text)).sort() });
  expect(byOrder(said(await written(room, names), books))).toEqual(byOrder(saidByTheOther(workOut(books), books)));
};
