/**
 * Part 5A of docs/stages/05/design.md: what goes into the calculation of a plan and what comes out of it. It is rules 252 and 254 to 261 without the database,
 * without a clock and without words. The run reads the rows and writes the answer (rule 262), and an action that accepts a suggestion plans its item once more with
 * the same text (rule 264).
 *
 * - **Quantities** are whole hundred-thousandths of the item's base unit, as `whole()` of src/posting/quantities.ts gives them, in and out.
 * - **Days** are `YYYY-MM-DD`, and null where the record has none.
 * - **Ids** are only compared. Codes and numbers are there because rule 257 sorts by them.
 * - Rows are given as the records have them. That a day has passed, what a draft adds to its request and what covers whom first is worked out here.
 * - The lists of the answer stand in an order that depends on nothing but the input, whatever order its rows had.
 */
export interface PlanInput {
  /** The day on which the run started, where the company is. */
  today: Day;
  settings: {
    main_warehouse: string;
    /** *Tell me when something comes more than n days too early*: null for never. */
    too_early_days: number | null;
    /** *Tell me when less is needed by more than n percent*. */
    less_needed_percent: number;
  };
  /** All of them, those that are not planned too: a warehouse that is not here is taken for one that is not planned. */
  warehouses: PlanWarehouse[];
  /** Every item that is planned by need, the inactive ones too. Rows about any other item are passed over. */
  items: PlanItem[];
  /** The active bills of these items, with all their lines. */
  bills: PlanBill[];
  bill_lines: PlanBillLine[];
  /** The reorder levels of these items. */
  minimums: { item: string; warehouse: string; minimum: number }[];
  /** What is on hand and can be used (rule 24). Several rows for one item and warehouse are added up. */
  stock: { item: string; warehouse: string; usable: number }[];
  sales_order_lines: PlanSalesOrderLine[];
  purchase_order_lines: PlanPurchaseOrderLine[];
  purchase_request_lines: PlanRequestLine[];
  /** Those with a product that is planned by need, and those with a material that is. */
  work_orders: PlanWorkOrder[];
  /** The materials of these work orders that are planned by need. */
  work_order_materials: PlanMaterial[];
  /**
   * Rule 264, for planning items once more: suggestions are worked out for these items alone, and `standing` says which suggestions to make of others are still open and
   * so still need material. The other items, their bills and lines are given all the same as far as days through all levels reach down.
   */
  only?: string[];
  standing?: { item: string; place: string; quantity: number; start_on: Day; minimum_only: boolean }[];
}

export type Day = string;

export interface PlanWarehouse {
  id: string;
  active: boolean;
  /** Rule 252: together with the main one, by itself, together with the one in `planned_with`, or not at all. */
  planned: 'with_main' | 'by_itself' | 'with_another' | 'not_at_all';
  planned_with: string | null;
}

export interface PlanItem {
  id: string;
  code: string;
  active: boolean;
  base_unit: string;
  decimals: number;
  get_it_by: 'buying' | 'making';
  days_to_get_it: number;
  smallest_order: number | null;
  in_multiples_of: number | null;
  /** *Needs of n days together*. */
  days_together: number;
}

export interface PlanBill {
  id: string;
  item: string;
  base_unit: string;
  makes: number;
}

export interface PlanBillLine {
  bill: string;
  line_number: number;
  item: string;
  base_quantity: number;
  /** As the field has it: 5 for 5 %. */
  waste_percent: number | null;
}

/** A line of a live sales order with something open. */
export interface PlanSalesOrderLine {
  id: string;
  order_number: string;
  line_number: number;
  item: string;
  warehouse: string | null;
  open: number;
  reserved: number;
  promised_on: Day | null;
  wanted_on: Day | null;
}

/** What a supply was bought or made for (rule 256): at most one of the two. */
export interface PlanFor {
  for_sales_order_line: string | null;
  for_material: string | null;
}

export interface PlanPurchaseOrderLine extends PlanFor {
  id: string;
  order_number: string;
  line_number: number;
  item: string;
  warehouse: string | null;
  /** False for a line that was never confirmed, on a reopened order too. */
  confirmed: boolean;
  /** What is open, or the base quantity of a line that was never confirmed. */
  quantity: number;
  expected_on: Day | null;
  order_date: Day;
  /** The day it was entered, where the company is. */
  entered_on: Day;
  request_line: string | null;
}

export interface PlanRequestLine extends PlanFor {
  id: string;
  request_number: string;
  line_number: number;
  item: string;
  warehouse: string | null;
  /** False for a draft. */
  submitted: boolean;
  /** What is open, or the base quantity on a draft. */
  quantity: number;
  needed_by: Day | null;
  entered_on: Day;
}

export interface PlanWorkOrder extends PlanFor {
  id: string;
  order_number: string;
  product: string;
  /** *Days to get it* of the product, which may be planned by level. */
  product_days: number;
  product_warehouse: string | null;
  /** False for one that was never released. */
  released: boolean;
  /** What is open, or the quantity of one that was never released. */
  quantity: number;
  start_on: Day | null;
  due_on: Day | null;
  entered_on: Day;
}

export interface PlanMaterial {
  id: string;
  work_order: string;
  line_number: number;
  item: string;
  /** Null counts as where the product goes. */
  warehouse: string | null;
  /** What is still needed, or what is planned for an order that was never released. */
  quantity: number;
  reserved: number;
}

export interface Plan {
  /** By item code, place and *needed on*. */
  suggestions: PlanSuggestion[];
  /** By item code, place, what it is about, number and kind. */
  messages: PlanMessage[];
  /** By number of the order and line. */
  lateLines: PlanLateLine[];
  /** Every item and place with a need, a supply or stock, and what could not be planned; by item code and place. */
  items: PlanItemResult[];
}

export interface PlanSuggestion {
  item: string;
  place: string;
  kind: 'order' | 'make';
  quantity: number;
  needed_on: Day;
  /** *Order on* or *start on*. */
  start_on: Day;
  /** Null for one that waits. */
  ready_on: Day | null;
  /** Days, and null when it is not late, waits, or is for the minimum only. */
  late_by: number | null;
  minimum_only: boolean;
  opened_by_minimum: boolean;
  /** The items it cannot get, at most five, by code. */
  waits_for: string[];
  /** What it is for: the first five, in the order of rule 257, and how many there are beside them. */
  needs: PlanNeed[];
  more_needs: number;
}

export interface PlanNeed {
  kind: 'sales_order_line' | 'work_order_material' | 'suggestion' | 'minimum';
  /** Of the line or material, of the item that a suggestion makes, and null for the minimum. */
  id: string | null;
  /** How much of it the suggestion covers. */
  quantity: number;
  day: Day;
}

export interface PlanMessage {
  kind: 'needed_earlier' | 'too_early' | 'less_needed' | 'not_needed' | 'still_a_draft';
  about: 'purchase_order_line' | 'purchase_request_line' | 'work_order';
  /** Of that line or work order. */
  id: string;
  item: string;
  place: string;
  /** Its quantity and its day as the plan counts them (rule 255). */
  quantity: number;
  day: Day;
  /** The day that would do; for *still a draft* the day by which it should have been ordered or started. */
  wanted_on: Day | null;
  /** The quantity that would do. */
  wanted_quantity: number | null;
  /**
   * What *seen* holds on to beside the kind and the quantities (rule 261): both days as the documents have them. A day that has passed stays the day it was, and one
   * that is only counted from today is null, because it moves on every night.
   */
  rests_on: { day: Day | null; wanted_on: Day | null };
}

export interface PlanLateLine {
  sales_order_line: string;
  item: string;
  place: string;
  quantity: number;
  /** Its own day, also when it has passed; today without one. */
  day: Day;
  /** Null for one that waits. */
  possible_on: Day | null;
  waits_for: string[];
}

export interface PlanItemResult {
  item: string;
  place: string;
  /** *Words used here*: with the suggestions of this plan. */
  cover: number;
  /** The same before anything new is suggested: what rule 264 begins with, once the open suggestions of the item are added. */
  cover_without_suggestions: number;
  problems: PlanProblem[];
}

export interface PlanProblem {
  /**
   * The first four are why the item could not be planned (rule 260), and it has only one of them. `misses_need_of` names the items made from it that could not be planned.
   * `waits_for_itself` is about work orders that take their own product as a material (rule 259).
   */
  reason: 'inactive' | 'made_from_itself' | 'no_active_bill' | 'other_base_unit' | 'misses_need_of' | 'waits_for_itself';
  /** The items of `misses_need_of`, by code. */
  items: string[];
  /** The work orders of `waits_for_itself`, by number. */
  work_orders: string[];
}

/**
 * `calculate(input, pause)`. After every slice of its work it waits for `pause`, if there is one, so that the caller can show a sign of life or let others
 * have their turn. A slice is some hundredths of a second.
 */
export type Calculate = (input: PlanInput, pause?: () => Promise<unknown>) => Promise<Plan>;

/**
 * ⛔ A stand-in until the calculation of card 2 (#285) replaces this file: it plans nothing, and answers one piece of each planned item to order or to make for the
 * main warehouse. It holds the shape, so that the run around it can be built and tried.
 */
export const CALCULATE = `
const calculate = async ({ today, settings, items }, pause) => {
  const inOrder = [...items].sort((one, other) => (one.code < other.code ? -1 : 1));
  await pause?.();
  const place = settings.main_warehouse;
  return {
    suggestions: inOrder.filter(({ active }) => active).map((item) => ({
      item: item.id, place, kind: item.get_it_by === 'making' ? 'make' : 'order', quantity: 100000, needed_on: today, start_on: today, ready_on: today, late_by: null,
      minimum_only: true, opened_by_minimum: true, waits_for: [], needs: [{ kind: 'minimum', id: null, quantity: 100000, day: today }], more_needs: 0,
    })),
    messages: [],
    lateLines: [],
    items: inOrder.map((item) => ({
      item: item.id, place, cover: 0, cover_without_suggestions: 0, problems: item.active ? [] : [{ reason: 'inactive', items: [], work_orders: [] }],
    })),
  };
};
`;
