import { QUANTITIES } from '../posting/quantities.js';
import { ORDER_NUMBERS } from '../production/order-numbers.js';
import { calculation } from '../logic/planning/calculation.js';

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
  /** The active bills of these items, one at most for each, with all their lines. */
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
   * Rule 264, for planning items once more, each of them alone: suggestions are worked out for these items, and nothing is passed down from them. `standing` says which suggestions to make are
   * still open and so still need material, also those of items that are planned here. The other items, their bills and lines are given all the same as far as days through all levels reach down.
   * A work order for another item is not looked at then, so `minimum_only` can differ from the whole plan where one is there for a minimum.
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
  /** False for a line of an order that was never confirmed. */
  confirmed: boolean;
  /** What is open, or the base quantity on an order that was never confirmed. */
  quantity: number;
  /** What a draft asks for beyond that, below the smallest quantity: in hundred-thousandths of it, 0 to 99,999. */
  below?: number;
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
  /** What a draft asks for beyond that, below the smallest quantity: in hundred-thousandths of it, 0 to 99,999. */
  below?: number;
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
  /** By item code and place, then in the order in which rule 257 takes what they are about. */
  messages: PlanMessage[];
  /** By number of the order and line. */
  lateLines: PlanLateLine[];
  /** Every item and place with a need, a supply or stock, and what could not be planned; by item code and place. */
  items: PlanItemResult[];
}

export interface PlanRefused {
  refused: ['too_many_suggestions', { most: string }];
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
  /** How much of it the suggestion covers, rounded as rule 255 says. */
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
  /** Its quantity as the plan shows it (rule 255), and its own day, also when that has passed. */
  quantity: number;
  day: Day;
  /** The day that would do, also when it has passed; for *still a draft* the day by which it should have been ordered or started. */
  wanted_on: Day | null;
  /** The quantity that would do. */
  wanted_quantity: number | null;
  /**
   * What *seen* holds on to beside the kind and the quantities (rule 261): the two days, but null for one that is only counted from
   * today, because it moves on every night.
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
  /** *Words used here*: with the suggestions of this plan. Rounded as rule 255 says. */
  cover: number;
  /**
   * The same cut off after five decimals, for rule 264. What is missing is raised to the next such step, so the cover that is cut off changes whenever a suggestion can, and the rounded one does not:
   * 2.999995 and 3 are shown alike. ⛔ Never compare `cover`.
   */
  cover_counted: number;
  /** `cover_counted` before anything new is suggested: what rule 264 begins with, once the open suggestions of the item are added. */
  cover_without_suggestions: number;
  problems: PlanProblem[];
  /** For items planned alone (`only`): the stock and everything that the cover adds up, by day; on one day what comes before what is needed, each in the order of rule 257. */
  rows?: PlanRow[];
}

/** *Plan* on the page of an item. */
export interface PlanRow {
  kind: 'stock' | PlanMessage['about'] | PlanNeed['kind'];
  /** As in `PlanNeed` and `PlanMessage`; null for the stock. */
  id: string | null;
  /** Below zero for what is needed. */
  quantity: number;
  /** Only of a draft that asks for more, as `below` of its line. Not rounded, so that whoever shows a balance adds up all of it. */
  below?: number;
  /** One that has passed counts as today. */
  day: Day;
}

export interface PlanProblem {
  /**
   * The first four are why the item could not be planned (rule 260), and it has only one of them. `misses_need_of` names the items made from it that could not be planned.
   * `waits_for_itself` is about work orders that need their own product, one by itself or several in a ring (rule 260): it stands at the first item of the ring by code.
   */
  reason: 'inactive' | 'made_from_itself' | 'no_active_bill' | 'other_base_unit' | 'misses_need_of' | 'waits_for_itself';
  /** The items of `misses_need_of`, by code. */
  items: string[];
  /** The ids of the work orders of `waits_for_itself`, all of the ring, in the order of their numbers. */
  work_orders: string[];
}

/**
 * `calculate(input, pause)`. After every slice of its work it waits for `pause`, if there is one, so that the caller can show a sign of life or let others
 * have their turn. A slice is some hundredths of a second; for ten thousand items the longest take a fifth of one.
 *
 * With more than 50,000 suggestions (rule 262) it stops at once and answers why, as the reading of the run does. The same input has the same answer again.
 */
export type Calculate = (input: PlanInput, pause?: () => Promise<unknown>) => Promise<Plan | PlanRefused>;

/**
 * The text that defines `calculate`, a `Calculate`, and no other name, so that it goes in front of any body. The run and every action that plans use it.
 * ⛔ Never copy it by hand.
 */
export const CALCULATE = `
const calculate = (() => {
${QUANTITIES}${ORDER_NUMBERS}
return (${calculation})({ whole, fromWhole, rounded, plannedOf });
})();
`;
