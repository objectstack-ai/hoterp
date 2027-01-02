/** The last line where more was found than is listed, for every code that `refuseAll` throws (refusals.ts). */
export const MORE = { message: 'And {{count}} more.' };

/**
 * Every refusal of stage 2, part 2A, by rule of docs/stages/02/design.md: the one place where their sentences are written.
 * `refusals.ts` puts them together with those of stage 1, which hold here too: units and decimals (rule 26), dates and closed periods
 * (rules 29 and 33), missing stock and batches (rule 33). Its head says what a body passes. Besides that:
 *
 * - `order`: the number of the order behind a line, where `document` is the receipt or delivery itself;
 * - `orders`, `drafts`, `holders`: several document numbers as one text, separated by commas;
 * - quantities are in the item's base unit and as text, in the item's decimals.
 *
 * Rules 41, 43 to 45 and 48 decide what happens and refuse nothing, or say in the answer of the action what came of it.
 */
export const ORDER_REFUSALS = {
  // ⛔ Goes when the last card of stages 2A and 6E-1 has landed.
  NOT_BUILT_YET: { message: 'This is not built yet.', status: 409 },

  // The states of an order: who comes too late, and what goes with which state
  ORDER_JUST_CHANGED: {
    message: '{{document}} has just been confirmed, closed or cancelled, so your change was not saved. To change it, reopen it first.',
    status: 409,
    params: ['document'],
  },
  ORDER_ALREADY_CONFIRMED: { message: '{{document}} is already confirmed.', status: 409, params: ['document'] },
  ORDER_IS_DRAFT: {
    message: '{{document}} is a draft. Confirm it first.',
    status: 409,
    params: ['document'],
    reasons: {
      reopen: { message: '{{document}} is a draft already. Change it, then confirm it.' },
      dates: { message: '{{document}} is a draft. Change the dates on its lines, then confirm it.' },
      close: { message: '{{document}} has never been confirmed, so nothing on it is open. Cancel it, or delete it.' },
    },
  },
  ORDER_IS_CLOSED: { message: '{{document}} is closed. Reopen it first.', status: 409, params: ['document'] },
  ORDER_IS_CANCELLED: {
    message: '{{document}} is cancelled, and that is for good. Copy it to order the same again.',
    status: 409,
    params: ['document'],
  },
  ORDER_WAS_CONFIRMED: {
    message: '{{document}} has been confirmed before, so it is not deleted. Cancel it, or close it if something has already moved.',
    status: 409,
    params: ['document'],
  },

  // What an order takes from its customer or supplier
  CURRENCY_MISSING: {
    message: 'Enter a currency. {{party}} has none, and no default currency is set for the company.',
    status: 400,
    params: ['party'],
  },
  ADDRESS_OF_ANOTHER: {
    message: '{{address}} is not an address of {{customer}}. Choose one of theirs under Deliver To, or leave it empty.',
    status: 400,
    params: ['address', 'customer'],
  },

  // 26: what a line asks for
  ZERO_ON_NEW_LINE: {
    message: 'Line {{line}}: the quantity of {{item}} is zero. Enter one, or delete the line. Only a line that was confirmed before may be zero.',
    status: 400,
    params: ['line', 'item'],
  },

  // 28: prices. That a price is for a unit the item has is UNIT_NOT_OF_ITEM, like the unit of a line. Their decimals and limits are on the fields (rule 27), and the platform says what is wrong with them.
  PRICE_MISSING: {
    message: '{{document}} is not confirmed. Enter a price on each line. Zero is a price too.',
    status: 409,
    params: ['document', 'line', 'item', 'count'],
    reasons: {
      // One line, and one of several: refuseAll('PRICE_MISSING', found, { document }, 'only')
      only: { message: '{{document}} is not confirmed, because line {{line}}, {{item}}, has no price. Enter one. Zero is a price too.' },
      line: { message: 'Line {{line}}: {{item}} has no price.' },
      more: MORE,
    },
  },

  // 29: what an order needs to be confirmed
  ORDER_WITHOUT_LINES: {
    message: '{{document}} has no lines yet. Add at least one, then confirm it.',
    status: 400,
    params: ['document'],
    reasons: {
      zero: { message: 'Every line of {{document}} is zero. Enter a quantity on at least one, or cancel the order.' },
    },
  },
  ORDER_TOO_LONG: {
    message: '{{document}} has {{lines}} lines, and an order has at most 500. Put the rest on another order.',
    status: 400,
    params: ['document', 'lines'],
  },
  PARTY_INACTIVE: {
    message: '{{party}} is inactive, so {{document}} cannot be confirmed.',
    status: 409,
    params: ['party', 'document'],
  },
  ORDERED_ITEM_INACTIVE: {
    message: 'Line {{line}}: {{item}} is inactive and cannot be ordered.',
    status: 409,
    params: ['line', 'item'],
  },
  LINE_WAREHOUSE_INACTIVE: {
    message: 'Line {{line}}: {{warehouse}} is inactive. Choose another warehouse for {{item}}.',
    status: 409,
    params: ['line', 'item', 'warehouse'],
  },
  LINE_WAREHOUSE_MISSING: {
    message: 'Line {{line}}: choose the warehouse for {{item}}.',
    status: 400,
    params: ['line', 'item'],
  },
  SERVICE_HAS_WAREHOUSE: {
    message: 'Line {{line}}: {{item}} is a service and has no warehouse. Remove it from the line.',
    status: 400,
    params: ['line', 'item'],
  },
  FOR_ANOTHER_ITEM: {
    message: 'Line {{line}} orders {{item}}, but line {{order_line}} of {{order}}, which it is for, asks for {{other_item}}.',
    status: 409,
    params: ['line', 'item', 'order', 'order_line', 'other_item'],
  },
  BEFORE_ORDER_DATE: {
    message: 'Line {{line}}: {{item}} cannot be expected on {{date}}, because the order is dated {{order_date}}.',
    status: 400,
    params: ['line', 'item', 'date', 'order_date'],
    reasons: {
      wanted: { message: 'Line {{line}}: {{item}} cannot be wanted on {{date}}, because the order is dated {{order_date}}.' },
      promised: { message: 'Line {{line}}: {{item}} cannot be promised on {{date}}, because the order is dated {{order_date}}.' },
    },
  },

  // 31: what stays on an order that was confirmed before
  LINE_KEEPS_ITEM: {
    message:
      'Line {{line}} of {{document}} has been confirmed, so its item and its warehouse stay. Lower its quantity instead, and add a line for the other one.',
    status: 409,
    params: ['document', 'line'],
  },
  ORDER_KEEPS_PARTY: {
    message: '{{document}} has been confirmed before, so its customer and its currency stay. Copy it for another customer.',
    status: 409,
    params: ['document'],
    reasons: {
      supplier: { message: '{{document}} has been confirmed before, so its supplier and its currency stay. Copy it for another supplier.' },
    },
  },
  LINE_IS_NAMED: {
    message: 'Line {{line}} of {{document}} is not deleted, because {{other}} names it. Set its quantity to what has been delivered, or to zero.',
    status: 409,
    params: ['document', 'line', 'other'],
    reasons: {
      received: { message: 'Line {{line}} of {{document}} is not deleted, because {{other}} names it. Set its quantity to what has been received, or to zero.' },
    },
  },
  LESS_THAN_DELIVERED: {
    message: 'Line {{line}}: {{quantity}} {{item}} is less than the {{delivered}} that have already been delivered.',
    status: 409,
    params: ['line', 'item', 'quantity', 'delivered', 'billed'],
    reasons: {
      received: { message: 'Line {{line}}: {{quantity}} {{item}} is less than the {{delivered}} that have already been received.' },
      billed: { message: 'Line {{line}}: {{quantity}} {{item}} is less than the {{billed}} that are billed.' },
    },
  },

  // 32: cancelling
  ORDER_HAS_MOVED: {
    message: '{{document}} is not cancelled, because {{delivered}} {{item}} of line {{line}} have been delivered. Close it instead.',
    status: 409,
    params: ['document', 'line', 'item', 'delivered', 'billed'],
    reasons: {
      received: { message: '{{document}} is not cancelled, because {{delivered}} {{item}} of line {{line}} have been received. Close it instead.' },
      billed: { message: '{{document}} is not cancelled, because {{billed}} {{item}} of line {{line}} are billed. Reverse or credit the bill first.' },
    },
  },

  // 34: whose order, which item, in which state
  ORDER_LINE_MISSING: { message: 'Line {{line}}: choose the order line, or scan a barcode.', status: 400, params: ['line'] },
  // A line can name an order line that was deleted while the line was saved (src/posting/drafts.ts). Post says so, and Confirm of a purchase order.
  ORDER_LINE_GONE: {
    message: 'Line {{line}}: the order line it was for has been deleted. Choose another one, or delete this line.',
    status: 409,
    params: ['line'],
    reasons: {
      link: { message: 'Line {{line}}: the sales order line or the material it was for has been deleted. Choose another one, or leave it empty.' },
    },
  },
  BARCODE_NOT_ORDERED: {
    message: 'Line {{line}}: {{party}} has nothing open with the barcode {{barcode}}.',
    status: 409,
    params: ['line', 'party', 'barcode'],
  },
  BARCODE_OF_ANOTHER_ITEM: {
    message: 'Line {{line}}: {{barcode}} is {{item}}, but this line is for {{named_item}}. Enter the barcode on a new line, without an order line.',
    status: 409,
    params: ['line', 'barcode', 'item', 'named_item'],
  },
  // unit, named_unit: codes such as XBX, not names. Choosing an order line fills in its unit, so nobody may have typed it.
  BARCODE_OF_ANOTHER_UNIT: {
    message: 'Line {{line}}: {{barcode}} is {{item}} in {{unit | unit}}, but the line says {{named_unit | unit}}. Enter {{unit | unit}} under Unit, or only the barcode.',
    status: 409,
    params: ['line', 'barcode', 'item', 'unit', 'named_unit'],
  },
  ORDER_OF_ANOTHER_PARTY: {
    message: 'Line {{line}}: {{order}} is an order of {{other_party}}, and {{document}} is for {{party}}.',
    status: 409,
    params: ['line', 'order', 'document', 'party', 'other_party'],
  },
  NOT_THE_ORDERED_ITEM: {
    message: 'Line {{line}}: {{order}} asks for {{other_item}} there and not for {{item}}. Choose the order line again.',
    status: 409,
    params: ['line', 'order', 'item', 'other_item'],
  },
  ORDER_NOT_READY: {
    message: 'Line {{line}}: {{order}} is being changed. {{document}} can be posted once the order is confirmed again.',
    status: 409,
    params: ['line', 'order', 'document'],
    reasons: {
      never: { message: 'Line {{line}}: {{order}} has not been confirmed yet. Confirm it, then post {{document}}.' },
      closed: { message: 'Line {{line}}: {{order}} is closed. Reopen and confirm it, then post {{document}}.' },
      cancelled: { message: 'Line {{line}}: {{order}} is cancelled. Delete the line.' },
      reversing: { message: 'Line {{line}}: {{order}} is being changed. {{document}} can be reversed once the order is confirmed again.' },
      // Scrap and Take Back of pieces that a supplier has worked on: rule 213
      pieces: { message: 'The pieces were received for {{order}}, which is being changed. Confirm or close it first.' },
    },
  },

  // 35: not more than ordered
  MORE_THAN_ORDERED: {
    message: 'Nothing was posted.',
    status: 409,
    params: ['line', 'item', 'order', 'quantity', 'ordered', 'delivered', 'rest', 'count'],
    reasons: {
      // line: '2', or '1, 2' when both are for one order line
      delivered: {
        message:
          'Line {{line}}: {{quantity}} {{item}} are too many for {{order}}. {{ordered}} are ordered, {{delivered}} have been delivered, and at most {{rest}} more can be. Lower the quantity, or ask Sales to change the order.',
      },
      received: {
        message:
          'Line {{line}}: {{quantity}} {{item}} are too many for {{order}}. {{ordered}} are ordered, {{delivered}} have been received, and at most {{rest}} more can be. Receive the others as a stock movement, or ask Purchasing to change the order.',
      },
      // A return is reversed: its replacement has moved, or the order asks for less since. Here `delivered` is what the order had without the return, and
      // `rest` the most it may have.
      replaced: {
        message:
          'Line {{line}}: without this return {{order}} would have {{delivered}} {{item}}, and it may have at most {{rest}}. Reverse the document that brought the replacement first. If there is none, the order asks for less now and has to be changed.',
      },
      // Take Back of pieces that a supplier has worked on (rule 213), with `delivered` as it would be then.
      taken_back: {
        message: 'With these pieces {{order}} would have {{delivered}} {{item}} received, and it may have at most {{rest}}. Ask Purchasing to change the order.',
      },
      more: MORE,
    },
  },

  // 36: Deliver and Receive when no draft comes out
  // `nothing_open` and `not_on_hand` each say it all. The others are lines above the message: src/posting/proposing.ts
  NOTHING_TO_DELIVER: {
    message: 'Nothing on {{orders}} can be delivered now.',
    status: 409,
    params: ['orders', 'drafts', 'quantity', 'item', 'warehouse', 'holders', 'goods', 'count', 'inspections', 'holds', 'batches'],
    reasons: {
      nothing_open: { message: 'Nothing on {{orders}} is open.' },
      not_on_hand: { message: 'Nothing on {{orders}} can be delivered now: what is open is not on hand.' },
      not_confirmed: { message: 'Not confirmed: {{orders}}.' },
      // Where the goods are: `drafts` once, `reserved` for each item and warehouse.
      drafts: { message: 'Already on these drafts: {{drafts}}.' },
      reserved: { message: '{{quantity}} {{item}} in {{warehouse}} is reserved for {{holders}}.' },
      // goods: 'DESK @ MAIN, OIL @ SHOP'
      missing: { message: 'Not on hand: {{goods}}.' },
      // Rule 218 of docs/stages/06-quality/design.md
      waiting: { message: '{{quantity}} {{item}} in {{warehouse}} wait for inspection: {{inspections}}.' },
      held: { message: '{{quantity}} {{item}} in {{warehouse}} are held: {{holds}}.' },
      blocked: { message: '{{quantity}} {{item}} in {{warehouse}} are of blocked batches: {{batches}}.' },
      // What had the goods gave them back before it could be named.
      changed: { message: 'The stock has just changed. Press again.' },
      with_goods: { message: 'The services on {{orders}} go with its goods, and those are still open.' },
      more: MORE,
    },
  },
  NOTHING_TO_RECEIVE: {
    message: 'Nothing on {{orders}} can be received now.',
    status: 409,
    params: ['orders', 'drafts', 'count'],
    reasons: {
      nothing_open: { message: 'Nothing on {{orders}} is open.' },
      not_confirmed: { message: 'Not confirmed: {{orders}}.' },
      drafts: { message: 'Already on these drafts: {{drafts}}.' },
      with_goods: { message: 'The services on {{orders}} come with its goods, and those are still open.' },
      more: MORE,
    },
  },

  // 38, 39: returns
  NOTHING_TO_RETURN: {
    message: 'Everything on {{document}} has been returned already.',
    status: 409,
    params: ['document', 'inspections', 'holds', 'ask'],
    reasons: {
      // Rule 213 of docs/stages/06-quality/design.md
      waiting: { message: 'All that is left of {{document}} waits for inspection ({{inspections}}, ask {{ask}}). What is good can go back after it, and what is not OK from its hold.' },
      held: { message: 'All that is left of {{document}} is held ({{holds}}, ask {{ask}}). It goes back with Return to Supplier on the hold.' },
      waiting_and_held: { message: 'All that is left of {{document}} waits for inspection ({{inspections}}) or is held ({{holds}}). Ask {{ask}}. What is not OK goes back with Return to Supplier on its hold.' },
      services: { message: '{{document}} has only services, and those are not returned.' },
      not_posted: { message: 'Only a posted receipt or delivery is returned. {{document}} is not one.' },
    },
  },
  RETURN_NAMES_NO_LINE: {
    message: 'Line {{line}}: a return only has lines of the document it returns. Delete the line, or make the return again with Return.',
    status: 409,
    params: ['line', 'original'],
    reasons: {
      // Rule 214 of docs/stages/06-quality/design.md: the draft that Return to Supplier made
      held: { message: 'Line {{line}}: a return only has lines of the document it returns. Delete the line. What else goes back of {{original}} needs a return of its own: press Return on {{original}}.' },
      item: { message: 'Line {{line}}: the item and the batch of a return line are those of the line it returns. Make the return again with Return.' },
    },
  },
  MORE_THAN_MOVED: {
    message: 'Line {{line}}: {{quantity}} {{item}} are too many. {{original}} moved {{moved}}, and {{returned}} of them have been returned already.',
    status: 409,
    params: ['line', 'item', 'quantity', 'original', 'moved', 'returned', 'date'],
    reasons: {
      then: { message: 'Line {{line}}: on {{date}}, more {{item}} would have been returned than {{original}} had moved. Use a later date.' },
    },
  },
  RETURNED_TOO_EARLY: {
    message: '{{original}} is dated {{original_date}}. Its return cannot be dated earlier.',
    status: 400,
    params: ['original', 'original_date'],
  },
  SERVICE_NOT_RETURNED: {
    message: 'Line {{line}}: {{item}} is a service, and services are not returned.',
    status: 400,
    params: ['line', 'item'],
  },
  NO_REPLACEMENT: {
    message: 'Line {{line}}: {{order}} is closed, so nothing is sent for it any more. Reopen and confirm it, or return {{item}} without a replacement.',
    status: 409,
    params: ['line', 'item', 'order'],
  },

  // Who may do what: Sales posts a delivery of services only
  GOODS_ON_DELIVERY: {
    message: 'Line {{line}}: {{item}} leaves the warehouse, so a stock clerk or a stock manager posts {{document}}.',
    status: 403,
    params: ['document', 'line', 'item'],
    reasons: {
      returned: { message: 'Line {{line}}: {{item}} comes back to the warehouse, so a stock clerk or a stock manager posts {{document}}.' },
    },
  },

  // 40: reversing
  HAS_RETURN: {
    message: '{{document}} cannot be reversed, because goods of it were returned with {{returns}}. Reverse the return first.',
    status: 409,
    params: ['document', 'returns'],
  },

  // 42: reserved stock is not for others
  RESERVED_FOR_OTHERS: {
    message: 'Nothing was posted.',
    status: 409,
    params: ['item', 'warehouse', 'asked', 'usable', 'reserved', 'orders', 'count'],
    reasons: {
      item: { message: '{{asked}} {{item}} cannot leave {{warehouse}}: {{usable}} can be used there, and {{reserved}} are reserved for {{orders}}.' },
      more: MORE,
    },
  },

  // 47: Order
  // One line for each reason, as `reasons`. items: 'DESK @ MAIN, OIL @ SHOP'
  NOTHING_TO_ORDER: {
    message: 'Nothing was ordered.',
    status: 409,
    params: ['items', 'drafts', 'supplier', 'warehouse', 'people'],
    reasons: {
      // All that was found, each once: refuseAll('NOTHING_TO_ORDER', found, {}, null). items: 'DESK @ MAIN, OIL @ SHOP'
      planned: { message: 'Planned by need, so the plan says what to order: {{items}}. See Suggestions, view To Order.' },
      not_low: { message: 'Not low, so there is nothing to order: {{items}}.' },
      drafts: { message: 'These drafts already ask for {{items}}: {{drafts}}.' },
      // On lines of requests. items: 'RQ-000012 · 1 DESK, RQ-000012 · 3'
      not_open: { message: 'Nothing is open any more: {{items}}.' },
      // An approval that the company has built itself: rule 351 of docs/stages/07/design.md
      waits: { message: 'The requests of these lines wait for an approval that your company has set up: {{items}}. Asked: {{people}}.' },
      no_item: { message: 'These lines have no item yet: {{items}}. Press Set Item on each of them.' },
      item_inactive: { message: 'The items of these lines are inactive, so an order for them could not be confirmed: {{items}}. Press Set Item to choose another one if no order names the line yet. Or make the item active again, or close the request.' },
      no_warehouse: { message: 'These lines have no warehouse yet: {{items}}. Choose one when you press Order, or press Set Item on each of them.' },
      named: { message: 'These lines have no warehouse, and an order names them already, so they get none: {{items}}. Order the rest by hand, with the line under For Request Line.' },
      no_supplier: { message: 'No active supplier is preferred for {{items}}. Choose one on the item, or name a supplier when you press Order.' },
      // Of what was left alone for one of the other reasons
      part_on_drafts: { message: 'These drafts already ask for a part of {{items}}: {{drafts}}.' },
      // Each says it all.
      supplier_inactive: { message: 'Nothing was ordered, because {{supplier}} is inactive. Choose another supplier.' },
      warehouse_inactive: { message: 'Nothing was ordered, because {{warehouse}} is inactive. Choose another warehouse.' },
    },
  },

  // 50: services, and what an item that is on an order keeps
  KIND_STAYS: {
    message: '{{item}} is on an order or a purchase request, or has moved in stock, so it cannot change between stock and service any more.',
    status: 409,
    params: ['item'],
    reasons: {
      levels: { message: '{{item}} has reorder levels, so it stays a stock item. Delete them first.' },
    },
  },
  ITEM_IS_ORDERED: {
    message: '{{item}} is on an order or a purchase request, so its base unit and its decimals cannot change any more.',
    status: 409,
    params: ['item'],
  },
  SERVICE_NOT_IN_STOCK: {
    message: '{{item}} is a service, and a service is never in stock.',
    status: 400,
    params: ['item', 'line'],
    reasons: {
      line: { message: 'Line {{line}}: {{item}} is a service, and a service is never in stock.' },
      batches: { message: '{{item}} is a service, so it is not kept in batches.' },
    },
  },
  BASE_UNIT_CHANGED: {
    message: 'Line {{line}}: the base unit of {{item}} has changed since the line was saved. Delete the line and enter it again.',
    status: 409,
    params: ['line', 'item'],
  },
  // What changes in rule 11 of stage 1
  WAREHOUSE_HAS_ORDERS: {
    message: '{{warehouse}} cannot be made inactive, because something is still open for it on {{orders}}.',
    status: 409,
    params: ['warehouse', 'orders'],
  },
} satisfies Record<string, { message: string; status: number; params?: string[]; reasons?: Record<string, { message: string }> }>;
