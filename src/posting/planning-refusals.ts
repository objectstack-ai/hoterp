import { MORE } from './order-refusals.js';

const NO_MAIN_WAREHOUSE = { message: 'Nothing is planned, because no active main warehouse for planning is chosen. Choose one in HotERP Settings.' };

/**
 * Every refusal of stage 5, part 5A, by rule of docs/stages/05/design.md: the one place where their sentences are written. `refusals.ts` puts them together with the
 * others, and its head says what a body passes. Besides that:
 *
 * - `warehouse`, `other`, `main`: codes of warehouses; `items`: codes of items, separated by commas;
 * - `day`: as YYYY-MM-DD; `document`: the number of what was made or of what is meant.
 *
 * Rules 253 to 261, 265 and 266 decide what happens and refuse nothing. Limits that need nothing but the record are on its fields.
 */
export const PLANNING_REFUSALS = {
  // 251: smallest order and multiples
  PLANNED_QUANTITY_NOT_POSSIBLE: {
    message: 'The smallest order of {{item}} cannot be {{quantity}}, because the item is kept in at most {{decimals}} decimals.',
    status: 400,
    params: ['item', 'quantity', 'decimals'],
    reasons: {
      smallest_whole: { message: 'The smallest order of {{item}} cannot be {{quantity}}, because the item is kept in whole numbers.' },
      multiple: { message: '{{item}} cannot come in multiples of {{quantity}}, because the item is kept in at most {{decimals}} decimals.' },
      multiple_whole: { message: '{{item}} cannot come in multiples of {{quantity}}, because the item is kept in whole numbers.' },
    },
  },
  // *Plan* on the page of an item
  ITEM_PLANNED_BY_LEVEL: {
    message: '{{item}} is planned by its reorder level, so it has no plan by date.',
    status: 409,
    params: ['item'],
    reasons: {
      no_main_warehouse: NO_MAIN_WAREHOUSE,
    },
  },

  // 252: which warehouses are planned together
  WAREHOUSE_NOT_PLANNED_SO: {
    message: '{{warehouse}} is the main warehouse for planning, so it is planned as that and nothing else. Choose another main warehouse in HotERP Settings first.',
    status: 409,
    params: ['warehouse', 'other', 'warehouses'],
    reasons: {
      itself: { message: '{{warehouse}} cannot be planned together with itself. Choose By Itself, or another warehouse.' },
      with_main: { message: '{{other}} is the main warehouse for planning. To plan {{warehouse}} together with it, choose Together with the Main One.' },
      not_by_itself: { message: '{{other}} is not planned by itself, so {{warehouse}} cannot be planned together with it. Change {{other}} first.' },
      others_with_it: { message: '{{warehouses}} is planned together with {{warehouse}}, so {{warehouse}} stays planned by itself. Change that first.' },
    },
  },
  MAIN_WAREHOUSE_NOT_POSSIBLE: {
    message: '{{warehouse}} is not planned together with the main warehouse, so it cannot become the main one. Change that on the warehouse first.',
    status: 409,
    params: ['warehouse', 'warehouses'],
    reasons: {
      others_with_it: { message: '{{warehouses}} is planned together with {{warehouse}}, so {{warehouse}} cannot become the main one. Change that first.' },
    },
  },

  // 262: Calculate
  PLAN_WAITS_ALREADY: { message: 'The plan is waiting to be calculated already. It begins within a minute, or when the one that is being calculated has ended.', status: 409 },

  // 263, 264: Order, Request and Make on suggestions
  PLAN_IS_BEING_WRITTEN: { message: 'The plan is being written just now, so nothing was done. Try again in a minute.', status: 409 },
  TOO_MANY_SUGGESTIONS: { message: '{{ticked}} suggestions are ticked, and at most 500 are possible at once.', status: 400, params: ['ticked'] },
  SUGGESTIONS_NOT_ACCEPTED: {
    message: 'Nothing was made.',
    status: 409,
    params: ['item', 'warehouse', 'day', 'document', 'supplier', 'count', 'ticked'],
    reasons: {
      accepted: { message: '{{item}} for {{day}}: this has been accepted already, see {{document}}.' },
      accepted_deleted: { message: '{{item}} for {{day}}: this has been accepted already, and the draft was deleted since. Press Calculate.' },
      gone: { message: 'Nothing was made, because a newer plan has come: {{count}} of the {{ticked}} suggestions that you ticked are not in it any more. Look at the list again.' },
      to_make: { message: '{{item}} for {{day}} is to be made, not to be ordered.' },
      to_order: { message: '{{item}} for {{day}} is to be ordered, not to be made.' },
      not_by_need: { message: '{{item}} is not planned by need any more.' },
      item_inactive: { message: '{{item}} is inactive.' },
      no_main_warehouse: NO_MAIN_WAREHOUSE,
      not_a_place: { message: '{{warehouse}} is no longer a warehouse that the plan suggests for.' },
      no_supplier: { message: '{{item}} has no active preferred supplier. Choose a supplier, or give the item one.' },
      supplier_inactive: { message: '{{supplier}} is inactive. Choose another supplier.' },
      no_bill: { message: '{{item}} has no active bill of materials.' },
      earlier_first: { message: '{{item}} for {{day}}: an earlier suggestion for {{item}} in {{warehouse}} is still open. Tick that one too.' },
      changed: { message: '{{item}} for {{day}}: since the plan was calculated something was ordered or made, or less is needed. Press Calculate.' },
      too_many_changed: { message: '{{item}} for {{day}}: more than 50 of the items have changed since the plan was calculated. Press Calculate.' },
      more: MORE,
    },
  },
} satisfies Record<string, { message: string; status: number; params?: string[]; reasons?: Record<string, { message: string }> }>;
