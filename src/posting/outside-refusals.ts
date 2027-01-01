/**
 * Every refusal of stage 5, part 5B, by rule of docs/stages/05/design.md: the one place where their sentences are written. `refusals.ts` puts them together with those
 * of the stages before, which hold here too: what a report needs (rules 114 to 118), a quantity and a price of an order (26 to 29), a date and missing stock. Its head
 * says what a body passes. Besides that:
 *
 * - `operation`: number and name, as in '20 Coat'; `order`: the work order that it is on; `purchase_orders`: several numbers as one text, ten at most;
 * - `pieces` and the other numbers of pieces are in the product's base unit and as text, in its decimals.
 *
 * Rule 275 refuses nothing. What a receipt refuses as a report does has the sentence of the report.
 */
const MORE = { message: 'And {{count}} more.' };

/** 271: which service an operation may name. Reasons of BILL_NOT_ACTIVATED and of WORK_ORDER_NOT_READY, whose params have `operation`, `service`, `item` and `decimals`. */
export const SERVICE_REASONS = {
  service_is_goods: { message: '{{operation}}: {{service}} is kept in stock, and an operation names a service. Choose a service, or none if the work is done here.' },
  service_inactive: { message: '{{operation}}: {{service}} is inactive. Choose another service.' },
  service_unit: { message: '{{operation}}: {{service}} has another base unit than {{item}}. One of the service is bought for each piece, so both need the same.' },
  service_decimals: { message: '{{operation}}: {{service}} is kept in fewer decimals than {{item}}, which has {{decimals}}. It needs at least as many.' },
};
/** 271: the supplier, on a work order only. */
export const SUPPLIER_REASONS = {
  supplier_missing: { message: '{{operation}} is done outside. Choose its supplier.' },
  supplier_inactive: { message: '{{operation}}: {{supplier}} is inactive. Choose another supplier.' },
};
/** 274: Release of an order that was released before. */
export const SENT_REASONS = {
  more_sent_than_given: { message: '{{operation}}: {{sent}} pieces went to the supplier, and {{before}} before it has passed on {{given}}. Put the operations back as they were and release the order. Change them once the pieces are back.' },
};

export const OUTSIDE_REFUSALS = {
  // 271: while a supplier has the work
  OUTSIDE_WORK_STAYS: {
    message: '{{operation}} of {{document}} keeps its service and its supplier, because these purchase orders are for it: {{purchase_orders}}. Confirm or close them, or delete the drafts, first.',
    status: 409,
    params: ['document', 'operation', 'purchase_orders', 'pieces', 'supplier'],
    reasons: {
      at_supplier: { message: '{{operation}} of {{document}} keeps its service and its supplier, because {{pieces}} pieces are at {{supplier}}. Receive them or bring them back first.' },
    },
  },

  // 272: the line of a purchase order
  LINE_NOT_FOR_OPERATION: {
    message: 'Line {{line}}: {{operation}} of {{order}} needs {{other_item}}, and the line orders {{item}}. Set the quantity to what has been received, or delete the line, and add a line for the operation.',
    status: 409,
    params: ['line', 'item', 'other_item', 'operation', 'order', 'supplier', 'document', 'product', 'quantity', 'decimals'],
    reasons: {
      // The first when somebody chooses it on a line, the second at Confirm: a line that was confirmed keeps its operation.
      in_the_house: { message: 'Line {{line}}: {{operation}} of {{order}} names no service, so it is done in the house. Delete the line, or choose another operation.' },
      in_the_house_by_now: { message: 'Line {{line}}: {{operation}} of {{order}} names no service any more, so it is done in the house. Set the quantity to what has been received, or delete the line.' },
      other_supplier: {
        message:
          'Line {{line}}: {{operation}} of {{order}} is done by {{supplier}}, and {{document}} goes to somebody else. Delete the line, or set it to what was received. Or change the supplier on the work order.',
      },
      no_supplier: { message: 'Line {{line}}: {{operation}} of {{order}} has no supplier. Enter who does it on the work order, or set the quantity to what has been received.' },
      other_unit: { message: 'Line {{line}}: {{item}} for {{operation}} of {{order}} is ordered in its base unit, one for each piece.' },
      whole: { message: 'Line {{line}}: {{quantity}} for {{operation}} of {{order}} is not possible, because {{product}} is counted in whole numbers. Correct the quantity, or set it to what has been received.' },
      decimals: { message: 'Line {{line}}: {{quantity}} for {{operation}} of {{order}} has too many decimals, because {{product}} has {{decimals}} at most. Correct the quantity, or set it to what has been received.' },
      finished: { message: 'Line {{line}}: {{order}} is finished. Set the quantity to what has been received, or reopen the work order.' },
      cancelled: { message: 'Line {{line}}: {{order}} is cancelled. Set the quantity to what has been received, or delete the line.' },
      gone: { message: 'Line {{line}}: the operation it was for has been deleted. Delete the line.' },
    },
  },
  LINE_KEEPS_OPERATION: {
    message: 'Line {{line}} of {{document}} has been confirmed, so it stays for the same operation. Lower its quantity instead, and add a line for the other one.',
    status: 409,
    params: ['document', 'line', 'receipts'],
    reasons: {
      scrap: { message: 'Line {{line}} of {{document}}: whether scrapped pieces are paid stays as it is, because {{receipts}} was counted by it. Reverse the receipt first.' },
    },
  },

  // 272: Copy of a purchase order that has nothing else
  ONLY_OUTSIDE_WORK: {
    message: '{{document}} orders outside work only, and that is not copied. Use Order Outside Work on the work orders.',
    status: 409,
    params: ['document'],
  },

  // 273: Order Outside Work when no draft comes out. One line for each reason. operations: 'WO-000012 · 20 Coat, WO-000013 · 20 Coat'
  NO_OUTSIDE_WORK_TO_ORDER: {
    message: 'Nothing was ordered.',
    status: 409,
    params: ['operations', 'purchase_orders', 'count'],
    reasons: {
      in_the_house: { message: 'These operations name no service, so they are done in the house: {{operations}}.' },
      not_released: { message: 'The work order is not released: {{operations}}.' },
      nothing_left: { message: 'Nothing is left to do: {{operations}}.' },
      ordered: { message: 'These purchase orders already have all of {{operations}}: {{purchase_orders}}.' },
      more: MORE,
    },
  },

  // 274: Send when no draft comes out
  NOTHING_TO_SEND: {
    message: 'Nothing can be sent for {{operation}} of {{document}}.',
    status: 409,
    params: ['document', 'operation', 'before', 'drafts', 'items', 'inspections', 'holds', 'batches', 'count'],
    reasons: {
      in_the_house: { message: '{{operation}} of {{document}} names no service, so it is done in the house.' },
      nothing_ready: { message: 'No pieces are ready for {{operation}}: {{before}} has passed on none that are not sent yet.' },
      nothing_needed: { message: '{{operation}} needs no more materials.' },
      // items: 'HANGER 5 (MAIN), GLUE 2 (MAIN)'
      missing: { message: 'These materials are not in the stock, or are reserved: {{items}}.' },
      drafts: { message: 'These drafts already hold what can go: {{drafts}}.' },
      // Rule 218 of docs/stages/06-quality/design.md, as in NOTHING_TO_ISSUE
      waiting: { message: 'These materials wait for inspection: {{items}} ({{inspections}}).' },
      held: { message: 'These materials are held: {{items}} ({{holds}}).' },
      blocked: { message: 'These materials are of a blocked batch: {{items}} ({{batches}}).' },
      more: MORE,
    },
  },
  // 274: an issue or a return with pieces
  PIECES_NOT_POSSIBLE: {
    message: 'Pieces go with an issue only for an operation that a supplier does. Choose the operation, or leave the pieces empty.',
    status: 400,
    params: ['document', 'operation', 'order', 'other_order', 'item', 'quantity', 'decimals'],
    reasons: {
      // The reversal of a return: its pieces go out again
      return: { message: '{{document}} cannot be reversed: its pieces would be sent again, and {{operation}} of {{order}} names no service any more. Reopen {{order}} and name the service again first.' },
      in_the_house: { message: '{{operation}} of {{order}} names no service, so nothing is sent for it. Choose another operation, or none.' },
      other_order: { message: '{{operation}} belongs to {{other_order}}, and this document is for {{order}}. Choose the operation again.' },
      first: { message: '{{operation}} is the first operation of {{order}} that is reported, so there are no pieces to send yet. Leave the pieces empty.' },
      whole: { message: '{{item}} is kept in whole numbers, so {{quantity}} pieces are not possible.' },
      decimals: { message: '{{quantity}} pieces of {{item}} have more decimals than the {{decimals}} this item is kept in.' },
    },
  },
  MORE_SENT_THAN_GIVEN: {
    message: '{{pieces}} pieces are too many for {{operation}}. {{before}} has passed on {{given}}, and {{sent}} of them have been sent already.',
    status: 409,
    params: ['document', 'operation', 'before', 'pieces', 'given', 'sent'],
    reasons: {
      // The reversal of a return, and that of a report of the operation before
      return: { message: '{{document}} cannot be reversed: {{sent}} pieces would have been sent for {{operation}}, and {{before}} has passed on {{given}}. Report {{before}} first, or reverse the issue that took them along again.' },
      report: { message: '{{document}} cannot be reversed: {{before}} would have passed on {{given}} pieces, and {{sent}} have been sent for {{operation}}. Bring them back first.' },
    },
  },
  MORE_THAN_AT_SUPPLIER: {
    message: '{{pieces}} pieces cannot come back, because {{there}} are at {{supplier_name}} for {{operation}}.',
    status: 409,
    params: ['document', 'operation', 'supplier_name', 'pieces', 'there'],
    reasons: {
      reversing: { message: '{{document}} cannot be reversed: it took {{pieces}} pieces along, and only {{there}} are still at {{supplier_name}} for {{operation}}. Reverse first what brought them back.' },
      // The operation has no service any more
      in_house: { message: '{{document}} cannot be reversed: it took {{pieces}} pieces along for {{operation}}, which is done in the house now, and they are back. Reverse first what brought them back; to reverse a return, name the service of the operation again before.' },
    },
  },

  // 276: the line of a receipt
  OUTSIDE_LINE_EMPTY: { message: 'Line {{line}}: enter good or scrapped pieces of {{item}}.', status: 400, params: ['line', 'item'] },
  OUTSIDE_LINE_SCRAP_REASON: { message: 'Line {{line}}: choose the reason for the scrap.', status: 400, params: ['line'] },
  ONLY_FOR_OUTSIDE_WORK: {
    message: 'Line {{line}}: {{item}} is not outside work for a work order, so nothing of it is scrapped or reported. Empty those fields, and receive what has come.',
    status: 400,
    params: ['line', 'item'],
  },
  OUTSIDE_LINE_WORK_ORDER: {
    message: 'Line {{line}}: {{order}} is being changed. {{document}} can be posted once the work order is released again.',
    status: 409,
    params: ['line', 'order', 'document'],
    reasons: {
      never: { message: 'Line {{line}}: {{order}} has not been released yet. Release it, then post {{document}}.' },
      finished: { message: 'Line {{line}}: {{order}} is finished. Reopen it and release it, then post {{document}}.' },
      cancelled: { message: 'Line {{line}}: {{order}} is cancelled. Delete the line.' },
      reversing: { message: 'Line {{line}}: {{order}} is not released. {{document}} can be reversed once it is.' },
    },
  },

  // 277: only through a receipt
  REPORTED_BY_RECEIPT: {
    message: '{{operation}} of {{order}} is done by {{supplier_name}}, so it is reported when their work is received. Receive the purchase order instead.',
    status: 409,
    params: ['operation', 'order', 'supplier_name', 'document', 'receipt'],
    reasons: { reversing: { message: '{{document}} was made by {{receipt}}. Reverse that receipt instead.' } },
  },
  OUTSIDE_WORK_NOT_RETURNED: {
    message:
      'Line {{line}}: {{item}} is outside work, and that is not sent back. If pieces have to be done again, make a work order for them. If they should not have been received, reverse the receipt.',
    status: 409,
    params: ['line', 'item'],
  },

  // 278: cancelling
  OUTSIDE_WORK_RECEIVED: {
    message: '{{document}} is not cancelled, because {{receipts}} has brought outside work for it. Close it instead, or reverse the receipt first.',
    status: 409,
    params: ['document', 'receipts'],
  },

  // 279: what outside work names stays
  OUTSIDE_WORK_IS_NAMED: {
    message: '{{operation}} of {{document}} is not deleted, because these purchase orders name it: {{purchase_orders}}. Delete the line there, or cancel the order, first.',
    status: 409,
    params: ['document', 'operation', 'purchase_orders', 'issues'],
    reasons: {
      issues: { message: '{{operation}} of {{document}} is not deleted, because these issues or returns name it: {{issues}}.' },
      order: { message: 'The operations of {{document}} stay, because these purchase orders name them: {{purchase_orders}}. Delete the lines there, or cancel the orders, first.' },
    },
  },
  USED_BY_OUTSIDE_WORK: {
    message: '{{name}} cannot be made inactive, because outside operations of {{orders}} name it.',
    status: 409,
    params: ['name', 'orders'],
  },
} satisfies Record<string, { message: string; status: number; params?: string[]; reasons?: Record<string, { message: string }> }>;
