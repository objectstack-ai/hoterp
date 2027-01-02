import { MORE } from './order-refusals.js';

/**
 * Every refusal of stage 2, part 2B, by rule of docs/stages/02/design.md: the one place where their sentences are written. `refusals.ts` puts them
 * together with those of stage 1 and part 2A, which hold here too: units and decimals, inactive items and warehouses, services. Its head says what a body
 * passes. Besides that `request` is the number of the request behind a line, where `document` is the purchase order itself.
 */
export const REQUEST_REFUSALS = {
  // The states of a request: who comes too late, and what goes with which state
  REQUEST_JUST_CHANGED: {
    message: '{{document}} has just been submitted, so your change was not saved. To change it, withdraw it first.',
    status: 409,
    params: ['document'],
  },
  REQUEST_IS_DRAFT: { message: '{{document}} is still a draft. Whoever wrote it submits it first.', status: 409, params: ['document'] },
  REQUEST_IS_SUBMITTED: {
    message: '{{document}} is submitted already.',
    status: 409,
    params: ['document'],
    reasons: {
      change: { message: '{{document}} is submitted. Withdraw it first, then change or delete it.' },
    },
  },
  REQUEST_IS_REJECTED: { message: '{{document}} was rejected, and that is for good. Write a new request.', status: 409, params: ['document'] },
  REQUEST_IS_CLOSED: { message: '{{document}} is closed, and that is for good. Write a new request.', status: 409, params: ['document'] },
  NOT_YOUR_REQUEST: {
    message: '{{document}} is the request of somebody else. Only they submit, withdraw, change or delete it.',
    status: 403,
    params: ['document'],
  },

  // Rule 46: Submit, Withdraw, Reject and Set Item
  REQUEST_WITHOUT_LINES: { message: '{{document}} has no lines yet. Add what you need, then submit it.', status: 400, params: ['document'] },
  REQUEST_TOO_LONG: {
    message: '{{document}} has {{lines}} lines, and a request has at most 500. Put the rest on another request.',
    status: 400,
    params: ['document', 'lines'],
  },
  REQUESTED_NOTHING: { message: 'Line {{line}} asks for nothing. Enter a quantity above zero, or delete the line.', status: 400, params: ['line'] },
  REQUESTED_WAREHOUSE_INACTIVE: { message: 'Line {{line}}: {{warehouse}} is inactive. Choose another warehouse.', status: 409, params: ['line', 'warehouse'] },
  REQUESTED_FOR_ANOTHER_ITEM: {
    message: 'Line {{line}} asks for {{item}}, but line {{order_line}} of {{order}}, which it is for, is for {{other_item}}.',
    status: 409,
    params: ['line', 'item', 'order', 'order_line', 'other_item'],
  },
  REQUEST_IS_ORDERED: {
    message: '{{order}} already orders from {{document}}, so it cannot be withdrawn. Ask Purchasing to cancel that order first.',
    status: 409,
    params: ['document', 'order', 'line'],
    reasons: {
      reject: { message: '{{order}} already orders from {{document}}, so it cannot be rejected. Close it: what is still open is then not ordered any more.' },
      item: { message: '{{order}} already orders line {{line}} of {{document}}, so its item and warehouse stay.' },
    },
  },
  REJECTED_WITHOUT_REASON: { message: 'Say why {{document}} is rejected. Whoever wrote it reads that.', status: 400, params: ['document'] },
  UNIT_NOT_OF_REQUESTED: {
    // units: ['H87', 'XBX']
    message:
      'Line {{line}} asks for a quantity in {{unit | unit}}, and {{item}} has only these units: {{units | unit}}. Set another item, or reject or close {{document}} and ask for a new request with the right unit.',
    status: 409,
    params: ['document', 'line', 'item', 'unit', 'units'],
  },

  // What a purchase order asks of the request line that its line names
  REQUEST_NOT_OPEN: {
    message: 'Line {{line}}: nothing can be ordered from {{request}}. Take the request off the line.',
    status: 409,
    params: ['line', 'request'],
    reasons: {
      draft: { message: 'Line {{line}}: {{request}} is a draft, and nobody has submitted it yet. Take the request off the line, or wait until it is submitted.' },
      rejected: { message: 'Line {{line}}: {{request}} was rejected. Take the request off the line, or ask for a new one.' },
      closed: { message: 'Line {{line}}: {{request}} is closed, so nothing is ordered for it any more. Take the request off the line, or ask for a new one.' },
    },
  },
  ANOTHER_ITEM_REQUESTED: {
    message: 'Line {{line}} orders {{item}}, but line {{request_line}} of {{request}}, which it is for, asks for {{other_item}}.',
    status: 409,
    params: ['line', 'item', 'request', 'request_line', 'other_item'],
  },

  ORDERED_TWICE: {
    // The same request line on two orders. orders: 'PO-000001: 10, PO-000004: 3', drafts: 'PO-000003: 4', all in the item's base unit
    message: 'Nothing was confirmed. Lower the quantity or take the request off the line. If all of it is wanted all the same, tick Confirm Anyway.',
    status: 409,
    params: ['request', 'request_line', 'item', 'unit', 'requested', 'quantity', 'lines', 'orders', 'drafts', 'count'],
    reasons: {
      ordered: { message: 'Line {{request_line}} of {{request}} asks for {{requested}} {{item}} ({{unit | unit}}). Ordered already: {{orders}}. This order asks for {{quantity}} (its lines: {{lines}}).' },
      with_drafts: {
        message: 'Line {{request_line}} of {{request}} asks for {{requested}} {{item}} ({{unit | unit}}). Ordered already: {{orders}}. This order asks for {{quantity}} (its lines: {{lines}}). These drafts ask for it too: {{drafts}}.',
      },
      more: MORE,
    },
  },

  // Rule 49
  NOTHING_TO_REQUEST: {
    message: 'Nothing was requested.',
    status: 409,
    params: ['items', 'drafts', 'document'],
    reasons: {
      // items: 'DESK @ MAIN, OIL @ SHOP'
      planned: { message: 'Planned by need, so the plan says what to order: {{items}}. See Suggestions, view To Order.' },
      not_low: { message: 'Not low, so there is nothing to request: {{items}}.' },
      drafts: { message: 'These drafts already ask for {{items}}: {{drafts}}.' },
      // On a sales order. Each says it all. items: 'DESK, LAMP'
      missing_planned: { message: 'Nothing was requested for {{document}}. The plan says what to order of {{items}}, because they are planned by need. See Suggestions, view To Order.' },
      covered: { message: 'These drafts already cover what is missing for {{document}}: {{drafts}}. Release, submit or confirm them.' },
      put_right: { message: 'Put the quantity right first, because it cannot be released, submitted or confirmed as it is: {{drafts}}.' },
      nothing_missing: { message: 'Nothing is missing for {{document}}: stock and what is on its way cover it.' },
    },
  },
} satisfies Record<string, { message: string; status: number; params?: string[]; reasons?: Record<string, { message: string }> }>;
