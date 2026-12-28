import { MORE } from './order-refusals.js';

/**
 * Every refusal of blanket orders, by rule of docs/stages/07/design.md, part 7B: the one place where their sentences are written. `refusals.ts` puts them together with the others, and its head says what
 * a body passes. Quantities are in the item's base unit and as text. ⛔ No sentence names a price: whoever posts goods may be told one of these.
 */
export const BLANKET_REFUSALS = {
  // The states of a blanket order
  BLANKET_JUST_CHANGED: {
    message: '{{document}} has just been confirmed, closed or cancelled, so your change was not saved. To change it, reopen it first.',
    status: 409,
    params: ['document'],
  },
  BLANKET_ALREADY_CONFIRMED: { message: '{{document}} is already confirmed.', status: 409, params: ['document'] },
  BLANKET_IS_DRAFT: {
    message: '{{document}} is a draft. Confirm it first.',
    status: 409,
    params: ['document'],
    reasons: {
      reopen: { message: '{{document}} is a draft already. Change it, then confirm it.' },
      close: { message: '{{document}} has never been confirmed, so no order is taken from it. Cancel it, or delete it.' },
    },
  },
  BLANKET_IS_CLOSED: { message: '{{document}} is closed. Reopen it first.', status: 409, params: ['document'] },
  BLANKET_IS_CANCELLED: { message: '{{document}} is cancelled, and that is for good. Enter a new blanket order.', status: 409, params: ['document'] },
  BLANKET_WAS_CONFIRMED: {
    message: '{{document}} has been confirmed before, so it is not deleted. Cancel it, or close it if orders have been taken from it.',
    status: 409,
    params: ['document'],
  },

  // 321: what it needs to be confirmed. A line follows rules 1, 2 and 26, which have refusals of their own.
  BLANKET_WITHOUT_LINES: {
    message: '{{document}} has no lines yet. Add at least one, then confirm it.',
    status: 400,
    params: ['document'],
    reasons: { zero: { message: 'Every line of {{document}} is zero. Enter a quantity on at least one, or cancel it.' } },
  },
  BLANKET_TOO_LONG: {
    message: '{{document}} has {{lines}} lines, and a blanket order has at most 500. Put the rest on another one.',
    status: 400,
    params: ['document', 'lines'],
  },
  BLANKET_ITEM_TWICE: {
    message: 'Lines {{line}} and {{other_line}} of {{document}} are both for {{item}}. Put the whole quantity on one of them.',
    status: 409,
    params: ['document', 'line', 'other_line', 'item'],
  },

  // 322: what stays once it was confirmed
  BLANKET_KEEPS_PARTY: {
    message: '{{document}} has been confirmed before, so its customer and its currency stay. Enter another blanket order for another customer.',
    status: 409,
    params: ['document'],
    reasons: { supplier: { message: '{{document}} has been confirmed before, so its supplier and its currency stay. Enter another blanket order for another supplier.' } },
  },
  BLANKET_LINE_KEEPS_ITEM: {
    message: 'Line {{line}} of {{document}} has been confirmed, so its item and its unit stay. Add a line for the other one.',
    status: 409,
    params: ['document', 'line'],
  },
  BLANKET_LINE_IS_NAMED: {
    message: 'Line {{line}} of {{document}} is not deleted, because {{other}} names it. When nothing is taken of it, set its quantity to zero.',
    status: 409,
    params: ['document', 'line', 'other'],
  },
  LESS_THAN_TAKEN: {
    message: 'Line {{line}}: {{quantity}} {{item}} is less than the {{taken}} that orders have taken already.',
    status: 409,
    params: ['line', 'item', 'quantity', 'taken'],
  },
  BLANKET_HAS_TAKEN: {
    message: '{{document}} is not cancelled, because orders have taken {{taken}} {{item}} of line {{line}}. Close it instead.',
    status: 409,
    params: ['document', 'line', 'item', 'taken'],
  },

  // 324: which one an order line may name, at the save
  NOT_FROM_THIS_BLANKET: {
    message: 'Line {{line}} cannot be taken from {{blanket}}.',
    status: 409,
    params: ['line', 'blanket', 'item', 'other_item'],
    reasons: {
      never_confirmed: { message: 'Line {{line}} cannot be taken from {{blanket}}, which has never been confirmed.' },
      customer: { message: 'Line {{line}} cannot be taken from {{blanket}}, which is for another customer.' },
      supplier: { message: 'Line {{line}} cannot be taken from {{blanket}}, which is with another supplier.' },
      currency: { message: 'Line {{line}} cannot be taken from {{blanket}}, which is in another currency.' },
      item: { message: 'Line {{line}} orders {{item}}, and the line of {{blanket}} is for {{other_item}}.' },
    },
  },
  KEEPS_BLANKET_LINE: {
    message: 'Line {{line}} of {{document}} has been confirmed, so it goes on being taken from {{blanket}}. Lower its quantity instead, and add a line for the rest.',
    status: 409,
    params: ['document', 'line', 'blanket'],
  },
  LINE_TAKES: {
    message: 'Line {{line}} of {{document}} takes {{takes}} {{item}} of {{blanket}}, so it is not deleted yet. Set its quantity to zero and confirm the order. Then it can be deleted.',
    status: 409,
    params: ['document', 'line', 'item', 'takes', 'blanket'],
  },

  // 326: Confirm of an order that takes more than before
  BLANKET_NOT_ENOUGH: {
    message: '{{document}} is not confirmed.',
    status: 409,
    params: ['document', 'line', 'blanket', 'item', 'agreed', 'left', 'more', 'date', 'from', 'through', 'other_item', 'count'],
    reasons: {
      // line: '2', or '1, 2' when both are taken from one line
      left: {
        message:
          'Line {{line}}: {{blanket}} has {{left}} {{item}} left of the {{agreed}} agreed, and the order would take {{more}} more. Lower the quantity, put the rest on a line of its own that is taken from no blanket order, or raise the quantity on {{blanket}}.',
      },
      changed: { message: 'Line {{line}}: {{blanket}} is being changed. The order can be confirmed once that is confirmed again.' },
      closed: { message: 'Line {{line}}: {{blanket}} is closed, so no more is taken from it.' },
      cancelled: { message: 'Line {{line}}: {{blanket}} is cancelled, so nothing is taken from it.' },
      period: { message: 'Line {{line}}: {{blanket}} holds for orders dated {{from}} to {{through}}, and this one is dated {{date}}.' },
      customer: { message: 'Line {{line}}: {{blanket}} is for another customer.' },
      supplier: { message: 'Line {{line}}: {{blanket}} is with another supplier.' },
      currency: { message: 'Line {{line}}: {{blanket}} is in another currency.' },
      item: { message: 'Line {{line}} orders {{item}}, and the line of {{blanket}} is for {{other_item}}.' },
      gone: { message: 'Line {{line}}: the blanket order line it was taken from has been deleted. Choose another one, or leave it empty.' },
      more: MORE,
    },
  },

  // 328: Call Off. items: 'BS-000012 · 1 DESK', or the numbers of blanket orders
  NOTHING_TO_CALL_OFF: {
    message: 'No order was made.',
    status: 409,
    params: ['items', 'drafts'],
    reasons: {
      not_confirmed: { message: 'Not confirmed, so nothing is called off from it: {{items}}.' },
      not_running: { message: 'Today is outside the period of {{items}}.' },
      customer: { message: 'The customer of {{items}} is inactive.' },
      supplier: { message: 'The supplier of {{items}} is inactive.' },
      warehouse_inactive: { message: 'The warehouse of {{items}} is inactive. Reopen it and choose another one.' },
      nothing_left: { message: 'Nothing is left to call off of {{items}}.' },
      item_inactive: { message: 'The item is inactive: {{items}}.' },
      drafts: { message: 'These drafts already ask for {{items}}: {{drafts}}.' },
      // Says it all.
      several: { message: 'A quantity is for one line. Tick only that line, or leave the quantity empty.' },
    },
  },
  MORE_THAN_LEFT: {
    message: 'Line {{line}}: {{left}} {{item}} are left of {{blanket}}, which is less than {{quantity}}. No order was made.',
    status: 409,
    params: ['line', 'blanket', 'item', 'quantity', 'left', 'drafts'],
    reasons: {
      drafts: { message: 'Line {{line}}: {{left}} {{item}} are left of {{blanket}} beside what {{drafts}} asks for, which is less than {{quantity}}. No order was made.' },
    },
  },
} satisfies Record<string, { message: string; status: number; params?: string[]; reasons?: Record<string, { message: string }> }>;
