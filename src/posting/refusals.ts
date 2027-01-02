import { APPROVAL_REFUSALS } from './approval-refusals.js';
import { BLANKET_REFUSALS } from './blanket-refusals.js';
import { CHECK_REFUSALS } from './check-refusals.js';
import { COST_REFUSALS } from './cost-refusals.js';
import { EXPORT_REFUSALS } from './export-refusals.js';
import { MAINTENANCE_REFUSALS } from './maintenance-refusals.js';
import { MAKING_REFUSALS } from './making-refusals.js';
import { MONEY_REFUSALS } from './money-refusals.js';
import { MORE, ORDER_REFUSALS } from './order-refusals.js';
import { OUTSIDE_REFUSALS } from './outside-refusals.js';
import { PLANNING_REFUSALS } from './planning-refusals.js';
import { QUALITY_REFUSALS } from './quality-refusals.js';
import { REQUEST_REFUSALS } from './request-refusals.js';
import { WORKSHOP_REFUSALS } from './workshop-refusals.js';

/**
 * Every refusal of stage 1, by rule of docs/stages/01/design.md: the one place where their sentences are written. Those of stage 2
 * are in `order-refusals.ts` and `request-refusals.ts`, those of stage 3 in `money-refusals.ts` and `cost-refusals.ts`, those of stage 4 in `making-refusals.ts`, those of planning in
 * `planning-refusals.ts`, those of outside work in `outside-refusals.ts`, those of equipment and its maintenance in `maintenance-refusals.ts`, and those of inspections and held goods in
 * `quality-refusals.ts`, with what pieces at an operation add in `workshop-refusals.ts`. Those of stage 7 are in `blanket-refusals.ts` for blanket orders, in `approval-refusals.ts` for approvals and in `check-refusals.ts` for the check.
 * A body throws `{ code, params }`, and the platform answers with the sentence; `refusals(…)` puts the ones a body can throw
 * on its action, hook or job.
 *
 * Rules 3, 5, 20, 21 (a line that was not counted) and 25 decide what happens and refuse nothing themselves. A target below the minimum
 * is a `validation` of its object instead, because it needs nothing but the record.
 *
 * What a body passes:
 * - `item`, `warehouse`, `batch`, `document`: what a person reads (item code, warehouse code, batch number, document number), never an id;
 * - `line`: the line's number; quantities and dates: as text, already in the item's decimals or as YYYY-MM-DD;
 * - `customer_name`, `supplier_name` on a button of an object with a field `customer` or `supplier` that some may not read: PLATFORM-GAP objectstack-ai/objectstack#47063;
 * - `items`: several codes as one text, separated by commas, a batch in brackets behind its item: 'DESK, GLUE (L1)'. Every one that is
 *   wrong, not the first;
 * - `unit`, `named_unit`: the unit's code, and `units` a list of them. The sentence writes `{{unit | unit}}`, and the platform puts the name in the reader's language: 'piece, box'.
 *
 * ⛔ Code never joins words, and passes no label: neither can be translated. Where more than a name is to be said of each of several things, each
 * is a reason with a sentence of its own, and `refuseAll` throws them.
 */
const REFUSALS = {
  // What an action checks for itself (Who may do what)
  DOCUMENT_NOT_FOUND: { message: 'This document no longer exists, or you may not see it.', status: 404 },
  NOT_ALLOWED: { message: 'You may not do this. Ask an administrator for the permission.', status: 403 },
  REASON_NOT_ALLOWED: {
    message: 'Only a stock manager posts a movement with the reason Opening Stock, Found, Scrap or Other.',
    status: 403,
    reasons: {
      reversing: { message: 'Only a stock manager reverses a movement with the reason Opening Stock, Found, Scrap or Other.' },
    },
  },
  // Two people change a draft at once, one the type and one the reason or the warehouse
  REASON_NOT_OF_TYPE: { message: 'The reason of {{document}} does not fit its type. Choose another one, then post it.', status: 409, params: ['document'] },
  NOTE_MISSING: {
    message: 'The reason of {{document}} is Other, so it needs a note that says what happened. Write one, then post it.',
    status: 400,
    params: ['document'],
  },
  WAREHOUSE_MISSING: {
    message: '{{document}} has no warehouse. Choose one, then post it.',
    status: 409,
    params: ['document'],
    reasons: { filling: { message: '{{document}} has no warehouse. Choose one, then fill in the batches.' } },
  },

  // 1, 2: quantities and units
  QUANTITY_NOT_ABOVE_ZERO: {
    message: 'Line {{line}}: the quantity of {{item}} must be above zero.',
    status: 400,
    params: ['line', 'item'],
  },
  // Rule 408 of docs/stages/07/design.md, on a draft that *Correct* made
  UNIT_HOLDS_OTHERWISE: {
    message: 'Line {{line}}: when the first document was posted, the unit of {{item}} held {{held}} base units, and now it holds {{holds}}. Check the quantity and save the line again.',
    status: 409,
    params: ['line', 'item', 'held', 'holds'],
  },
  UNIT_NOT_OF_ITEM: {
    message: 'Line {{line}}: {{item}} is not handled in this unit. Use its base unit, or add the unit to the item.',
    status: 400,
    params: ['line', 'item', 'unit', 'units', 'codes'],
    reasons: {
      // units: ['H87', 'XBX']
      entered: {
        message:
          'Line {{line}}: {{unit | unit}} is not a unit of {{item}}. Under Unit, choose one of these: {{units | unit}}. If the unit is missing, ask whoever keeps the items to add it.',
      },
      // Somebody who writes through the API sent a word such as "box", which is no code. It is shown as it was sent. codes: 'H87, XBX', in the order of units
      no_code: {
        message: 'Line {{line}}: {{unit}} is not the code of a unit. The units of {{item}} are {{units | unit}}. Send one of their codes: {{codes}}.',
      },
      // The same on a request line that says in words what is needed
      no_item: { message: 'Line {{line}}: {{unit}} is not the code of a unit. Leave Unit empty, and say in the description how much you need.' },
      // entered and no_code on a price or a supplier item, which has no lines
      price_no_code: { message: '{{unit}} is not the code of a unit. The units of {{item}} are {{units | unit}}. Send one of their codes: {{codes}}.' },
      price: {
        message:
          '{{unit | unit}} is not a unit of {{item}}. Under Unit, choose one of these: {{units | unit}}. If the unit is missing, ask whoever keeps the items to add it.',
      },
    },
  },
  TOO_MANY_DECIMALS: {
    message: 'Line {{line}}: {{quantity}} of {{item}} has more decimals than the {{decimals}} this item is kept in.',
    status: 400,
    params: ['line', 'item', 'quantity', 'decimals'],
    reasons: {
      whole: { message: 'Line {{line}}: {{item}} is kept in whole numbers, so {{quantity}} is not possible.' },
    },
  },
  NOT_WHOLE: {
    message:
      'Line {{line}}: {{quantity}} times {{base_units_per_unit}} is {{product}}, and {{item}} is kept in whole numbers. Change the quantity or the unit.',
    status: 400,
    params: ['line', 'item', 'quantity', 'base_units_per_unit', 'product'],
  },
  ROUNDS_TO_ZERO: {
    message: 'Line {{line}}: {{quantity}} times {{base_units_per_unit}} is less than the smallest quantity {{item}} is kept in.',
    status: 400,
    params: ['line', 'item', 'quantity', 'base_units_per_unit'],
  },

  // A line has a number once it is on a document. In an import it is on none when nobody matched the columns of the file.
  LINE_WITHOUT_DOCUMENT: {
    message:
      'This line has no movement. If you import a file, its column Movement is empty in this row, or the columns were not matched: assign them before you start the import.',
    status: 400,
    reasons: {
      deleted: { message: 'Its document has just been deleted, so the line does not come back. Restore the document first, and then the line.' },
      count: {
        message:
          'This line has no count. If you import a file, its column Count is empty in this row, or the columns were not matched: assign them before you start the import.',
      },
      order: {
        message:
          'This line has no order. If you import a file, its column Order is empty in this row, or the columns were not matched: assign them before you start the import.',
      },
      receipt: {
        message:
          'This line has no receipt. If you import a file, its column Receipt is empty in this row, or the columns were not matched: assign them before you start the import.',
      },
      delivery: {
        message:
          'This line has no delivery. If you import a file, its column Delivery is empty in this row, or the columns were not matched: assign them before you start the import.',
      },
      request: {
        message:
          'This line has no request. If you import a file, its column Request is empty in this row, or the columns were not matched: assign them before you start the import.',
      },
      bill: {
        message:
          'This line has no bill of materials. If you import a file, its column Bill of Materials is empty in this row, or the columns were not matched: assign them before you start the import.',
      },
      work_order: {
        message:
          'This line has no work order. If you import a file, its column Work Order is empty in this row, or the columns were not matched: assign them before you start the import.',
      },
      issue: {
        message:
          'This line has no issue or return. If you import a file, its column Issue or Return is empty in this row, or the columns were not matched: assign them before you start the import.',
      },
      sales_bill: {
        message:
          'This line has no bill. If you import a file, its column Bill is empty in this row, or the columns were not matched: assign them before you start the import.',
      },
      payment: {
        message:
          'This line has no payment. If you import a file, its column Payment is empty in this row, or the columns were not matched: assign them before you start the import.',
      },
      cost_entry: {
        message:
          'This line has no cost entry. If you import a file, its column Cost Entry is empty in this row, or the columns were not matched: assign them before you start the import.',
      },
      blanket_order: {
        message:
          'This line has no blanket order. If you import a file, its column Blanket Order is empty in this row, or the columns were not matched: assign them before you start the import.',
      },
    },
  },
  ITEM_MISSING: {
    message: 'Line {{line}}: choose an item, or scan its barcode.',
    status: 400,
    params: ['line'],
    // Of a line that comes back from the recycle bin
    reasons: { deleted: { message: 'The item on line {{line}} has been deleted, so nothing comes back. Restore the item first.' } },
  },
  UNIT_IS_BASE_UNIT: {
    message: 'This is already the base unit of {{item}}. Add only the other units it is handled in.',
    status: 400,
    params: ['item'],
  },
  COST_NOT_ON_RECEIPT: {
    message: 'Line {{line}}: a unit cost is entered on receipts only. Remove it.',
    status: 400,
    params: ['line'],
  },

  // 4: what an item that has moved keeps
  ITEM_HAS_MOVED: {
    message: '{{item}} has already moved in stock, so its base unit, its decimals and whether it is kept in batches cannot change any more.',
    status: 409,
    params: ['item'],
  },
  ITEM_CODE_ON_TOO_MANY_ROWS: {
    message: 'The code of {{item}} cannot change, because its stock, reorder levels, prices, supplier items and bills of materials together are more than 1,000 rows, and each holds the code.',
    status: 409,
    params: ['item'],
  },
  BASE_UNIT_IS_OTHER_UNIT: {
    message: '{{item}} already has this as one of its other units. Delete it there first, or choose another base unit.',
    status: 409,
    params: ['item'],
  },

  // 6, 7: never negative, lines of one item, warehouse and batch taken together
  NOT_ENOUGH_STOCK: {
    message: 'Nothing was posted.',
    status: 409,
    params: ['item', 'warehouse', 'asked', 'on_hand', 'batch', 'count', 'waiting', 'held', 'inspections', 'holds', 'ask', 'shelves', 'loose'],
    reasons: {
      item: { message: 'Not enough {{item}} in {{warehouse}}: {{asked}} asked, {{on_hand}} on hand.' },
      batch: { message: 'Not enough {{item}} of batch {{batch}} in {{warehouse}}: {{asked}} asked, {{on_hand}} on hand.' },
      // Rule 383 of docs/stages/07/design.md. The warehouse of a shelf is named with it, as in MAIN A1. shelves: 'A1 (8), B1 (3)', what is usable on each; loose: what is usable and not on a shelf
      not_on_a_shelf: { message: 'Not enough {{item}} that is not on a shelf in {{warehouse}}: {{asked}} asked, {{on_hand}} on hand.' },
      not_on_a_shelf_batch: { message: 'Not enough {{item}} of batch {{batch}} that is not on a shelf in {{warehouse}}: {{asked}} asked, {{on_hand}} on hand.' },
      elsewhere: { message: '{{item}} is on {{shelves}}.' },
      loose: { message: '{{item}} that is not on a shelf: {{loose}}.' },
      elsewhere_and_loose: { message: '{{item}} is on {{shelves}}, and not on a shelf: {{loose}}.' },
      // Rule 204. on_hand: with what waits and what is held; ask: names of people
      waiting: { message: 'Not enough {{item}} in {{warehouse}}: {{asked}} asked, {{on_hand}} on hand, and {{waiting}} of them wait for inspection ({{inspections}}, ask {{ask}}).' },
      waiting_batch: {
        message: 'Not enough {{item}} of batch {{batch}} in {{warehouse}}: {{asked}} asked, {{on_hand}} on hand, and {{waiting}} of them wait for inspection ({{inspections}}, ask {{ask}}).',
      },
      held: { message: 'Not enough {{item}} in {{warehouse}}: {{asked}} asked, {{on_hand}} on hand, and {{held}} of them are held ({{holds}}, ask {{ask}}).' },
      held_batch: { message: 'Not enough {{item}} of batch {{batch}} in {{warehouse}}: {{asked}} asked, {{on_hand}} on hand, and {{held}} of them are held ({{holds}}, ask {{ask}}).' },
      waiting_and_held: {
        message: 'Not enough {{item}} in {{warehouse}}: {{asked}} asked, {{on_hand}} on hand. {{waiting}} of them wait for inspection ({{inspections}}) and {{held}} are held ({{holds}}). Ask {{ask}}.',
      },
      waiting_and_held_batch: {
        message:
          'Not enough {{item}} of batch {{batch}} in {{warehouse}}: {{asked}} asked, {{on_hand}} on hand. {{waiting}} of them wait for inspection ({{inspections}}) and {{held}} are held ({{holds}}). Ask {{ask}}.',
      },
      // Rule 408 of docs/stages/07/design.md: Correct says it after the others
      correcting: { message: 'These goods are gone already, so the document stays as it is. Enter the difference as a receipt or an issue of its own.' },
      more: MORE,
    },
  },

  // 8: posted once, reversed once
  ALREADY_POSTED: { message: '{{document}} is already posted.', status: 409, params: ['document'] },
  ALREADY_REVERSED: { message: '{{document}} has already been reversed.', status: 409, params: ['document'] },
  JUST_POSTED: {
    message: '{{document}} has just been posted, so your change was not saved.',
    status: 409,
    params: ['document'],
  },
  STOCK_BUSY: {
    message: 'Many people are moving {{item}} in {{warehouse}} right now, so nothing was posted. Try again.',
    status: 409,
    params: ['item', 'warehouse'],
  },

  DOCUMENT_BUSY: {
    message: 'Many people are changing {{document}} right now, so your change was not saved. Try again.',
    status: 409,
    params: ['document'],
  },
  ITEM_CHANGED: {
    message: 'The base unit, the decimals or the batch setting of {{item}} was changed at this moment, so nothing was posted. Try again.',
    status: 409,
    params: ['item'],
  },

  // 9: transfers
  SAME_WAREHOUSE: {
    message: 'A transfer needs two different warehouses. Both are {{warehouse}}.',
    status: 400,
    params: ['warehouse', 'line'],
    reasons: { shelf: { message: 'A transfer within {{warehouse}} goes from one shelf to another. On line {{line}} both are the same.' } },
  },

  // 10: 1 to 500 lines
  NO_LINES: { message: '{{document}} has no lines yet. Add at least one, then post it.', status: 400, params: ['document'] },
  TOO_MANY_LINES: {
    message: '{{document}} has {{lines}} lines, and at most 500 are posted at once. Split it into several documents.',
    status: 400,
    params: ['document', 'lines'],
    reasons: {
      filled: {
        message: 'With its batches filled in {{document}} would have {{lines}} lines, and at most 500 are posted at once. Split it into several documents first.',
      },
      filled_shelves: {
        message: 'With batches and shelves filled in {{document}} would have {{lines}} lines, and at most 500 are posted at once. Split it into several documents first.',
      },
    },
  },

  // 11: inactive items and warehouses
  ITEM_INACTIVE: {
    message: 'Line {{line}}: {{item}} is inactive and cannot be received.',
    status: 409,
    params: ['line', 'item'],
  },
  WAREHOUSE_INACTIVE: {
    message: '{{warehouse}} is inactive. Choose another warehouse.',
    status: 409,
    params: ['warehouse'],
    reasons: {
      reversing: { message: '{{warehouse}} is inactive. Make it active again, then reverse the movement.' },
    },
  },
  WAREHOUSE_HOLDS_STOCK: {
    message: '{{warehouse}} still holds stock, so it cannot be made inactive. {{item}}: {{on_hand}} on hand.',
    status: 409,
    params: ['warehouse', 'item', 'on_hand'],
  },

  // 12: not in the future
  DATE_IN_FUTURE: {
    message: 'The date {{date}} is later than today, {{today}}.',
    status: 400,
    params: ['date', 'today'],
    reasons: {
      counted_at: { message: 'Counted At is later than now.' },
    },
  },

  // 13: closed periods
  PERIOD_CLOSED: {
    message: 'Stock is closed through {{closed_through}}, so nothing dated {{date}} is posted. Use a later date, or ask a stock manager to reopen the period.',
    status: 409,
    params: ['date', 'closed_through', 'items'],
    reasons: {
      // Nobody chooses the date of a count line: it is the day of the counting.
      count: {
        message:
          'Stock is closed through {{closed_through}}, and these lines were counted by then and have a difference: {{items}}. Count them again, or ask a stock manager to reopen the period.',
      },
    },
  },

  // 14: enough stock on every day since
  NOT_ENOUGH_STOCK_THEN: {
    message: 'Nothing was posted.',
    status: 409,
    params: ['item', 'warehouse', 'date', 'ending', 'batch', 'count'],
    reasons: {
      item: { message: 'Not enough {{item}} in {{warehouse}} on {{date}}: that day would end with {{ending}}.' },
      batch: { message: 'Not enough {{item}} of batch {{batch}} in {{warehouse}} on {{date}}: that day would end with {{ending}}.' },
      // Rule 408 of docs/stages/07/design.md: Correct says it after the others
      correcting: { message: 'These goods are gone already, so the document stays as it is. Enter the difference as a receipt or an issue of its own.' },
      more: MORE,
    },
  },

  // 15: a batch and its item
  ITEM_HAS_BATCHES: {
    message: '{{item}} has batches, so it stays kept in batches. Delete its batches first.',
    status: 409,
    params: ['item'],
  },
  ITEM_WITHOUT_BATCHES: {
    message: '{{item}} is not kept in batches, so it cannot have a batch. Leave the batch out, or correct the item.',
    status: 400,
    params: ['item'],
  },

  // 15, 16: batches on a line
  BATCH_MISSING: {
    message: 'Line {{line}}: {{item}} is kept in batches. Choose the batch.',
    status: 400,
    params: ['line', 'item'],
  },
  BATCH_NOT_USED: {
    message: 'Line {{line}}: {{item}} is not kept in batches. Remove the batch.',
    status: 400,
    params: ['line', 'item'],
  },
  BATCH_OF_ANOTHER_ITEM: {
    message: 'Line {{line}}: batch {{batch}} does not belong to {{item}}.',
    status: 400,
    params: ['line', 'item', 'batch'],
  },
  BATCH_EXPIRED: {
    message:
      'Line {{line}}: batch {{batch}} of {{item}} expired on {{expires_on}}. After that day it can only be scrapped or returned to the supplier.',
    status: 409,
    params: ['line', 'item', 'batch', 'expires_on'],
  },
  BATCH_EXPIRED_SINCE: {
    message:
      'Line {{line}}: batch {{batch}} of {{item}} expired on {{expires_on}}. Only a stock manager still posts an issue of it that is dated back.',
    status: 403,
    params: ['line', 'item', 'batch', 'expires_on'],
  },

  // 17: Fill in batches
  NOTHING_TO_FILL: {
    message: 'Batches are filled in on a draft issue or transfer only.',
    status: 409,
    reasons: {
      returned: { message: 'What comes back has the batch it left with. Batches are filled in on a delivery only.' },
      received: { message: 'A receipt puts goods on a shelf. Shelves are filled in on a return to a supplier only.' },
    },
  },

  // 18: reversing
  NOT_POSTED: { message: '{{document}} is still a draft. Change or delete it instead.', status: 409, params: ['document'] },
  IS_A_REVERSAL: {
    message: '{{document}} reverses another movement and cannot be reversed itself. Enter the movement again.',
    status: 409,
    params: ['document'],
    reasons: {
      goods: { message: '{{document}} reverses another document and cannot be reversed itself. Receive or deliver the goods again.' },
      money: { message: '{{document}} reverses another document and cannot be reversed itself. Enter the bill or the payment again.' },
      cost_entry: { message: '{{document}} reverses another document and cannot be reversed itself. Make a new cost entry.' },
    },
  },
  // Rule 408 of docs/stages/07/design.md
  NOT_CORRECTED: {
    message: '{{document}} is not corrected.',
    status: 409,
    params: ['document', 'line', 'hold', 'orders', 'bills', 'goods', 'day'],
    reasons: {
      held: { message: 'Line {{line}} of {{document}} carries out a decision on {{hold}}. Reverse {{document}}, and decide again on the hold.' },
      // orders: 'SO-000012, SO-000013'
      order_closed: { message: 'These orders are closed: {{orders}}. Reopen and confirm them, then correct {{document}}.' },
      // goods: codes of items
      left_since: {
        message:
          '{{goods}} came with {{document}} on {{day}}, when nothing else of it was there, and some has left since. That day is closed, so {{document}} is not corrected: what left would lose its cost. If the cost is wrong, correct the price on the order and confirm it again; where there is no order or no price, ask for a cost entry of the kind Set Cost, or wait for the bill of the supplier. If the quantity is wrong, enter the difference as a receipt or an issue of its own.',
      },
      // bills: numbers of suppliers' bills and of what was settled outside
      billed: { message: 'Goods of {{document}} are billed on {{bills}}. Reverse that first, correct {{document}}, and then enter the bill again for the new movement.' },
    },
  },
  REVERSED_TOO_EARLY: {
    message: '{{document}} is dated {{document_date}}. Its reversal cannot be dated earlier.',
    status: 400,
    params: ['document', 'document_date', 'first_date'],
    reasons: {
      return: { message: 'A return of {{document}} was reversed on {{first_date}}. {{document}} cannot be reversed as of an earlier day.' },
      // 211: pieces of a report that came into stock after their inspection
      pieces: { message: 'Pieces of {{document}} came into stock on {{document_date}}. Its reversal cannot be dated earlier.' },
    },
  },

  // 19: Load stock
  NOTHING_TO_LOAD: {
    message: 'Everything on hand in {{warehouse}} is already on a draft count.',
    status: 409,
    params: ['warehouse'],
    reasons: {
      nothing_on_hand: { message: 'Nothing is on hand in {{warehouse}}, or nothing of this item group.' },
    },
  },
  COUNT_IS_FULL: {
    message: '{{document}} already has 500 lines. Load the rest into another count.',
    status: 409,
    params: ['document'],
  },

  ITEM_ALREADY_COUNTED: {
    message: '{{item}} is already on line {{line}} of this count. Enter the quantity there.',
    status: 409,
    params: ['item', 'line', 'batch'],
    reasons: {
      batch: { message: 'Batch {{batch}} of {{item}} is already on line {{line}} of this count. Enter the quantity there.' },
    },
  },

  // 21 to 23: posting a count
  LINE_STAYS: {
    message: 'A line does not move to another count. Delete it here and add it there.',
    status: 409,
    reasons: {
      order: { message: 'A line does not move to another order. Delete it here and add it there.' },
      receipt: { message: 'A line does not move to another receipt. Delete it here and add it there.' },
      delivery: { message: 'A line does not move to another delivery. Delete it here and add it there.' },
      request: { message: 'A line does not move to another request. Delete it here and add it there.' },
      bill: { message: 'This does not move to another bill of materials. Delete it here and add it there.' },
      work_order: { message: 'This does not move to another work order. Delete it here and add it there.' },
      issue: { message: 'A line does not move to another issue or return. Delete it here and add it there.' },
      sales_bill: { message: 'A line does not move to another bill. Delete it here and add it there.' },
      payment: { message: 'A line does not move to another payment. Delete it here and add it there.' },
      cost_entry: { message: 'A line does not move to another cost entry. Delete it here and add it there.' },
      blanket_order: { message: 'A line does not move to another blanket order. Delete it here and add it there.' },
      job: { message: 'A line does not move to another job. Delete it here and add it there.' },
      plan: { message: 'A line does not move to another plan. Delete it here and add it there.' },
      inspection: { message: 'A check stays on the inspection it was made for.' },
    },
  },
  WAREHOUSE_STAYS: {
    message: '{{document}} has counted quantities, so its warehouse stays. Start a new count for the other warehouse.',
    status: 409,
    params: ['document'],
    reasons: { shelf: { message: '{{document}} has counted quantities, so its shelf stays. Start a new count for the other shelf.' } },
  },
  COUNTED_ELSEWHERE: {
    message: 'Line {{line}} was counted in {{counted_in}}, and {{document}} is for {{warehouse}} by now. The line comes back only when {{document}} is for {{counted_in}} again.',
    status: 409,
    params: ['document', 'line', 'warehouse', 'counted_in'],
    reasons: {
      deleted: { message: 'The warehouse in which line {{line}} of {{document}} was counted has been deleted, so the line does not come back. Count it again.' },
      unknown: { message: 'Nothing says in which warehouse line {{line}} of {{document}} was counted, so it does not come back. Count it again.' },
    },
  },
  NOTHING_COUNTED: { message: 'Nothing has been counted on {{document}} yet.', status: 400, params: ['document'] },
  COUNT_AGAIN: {
    message: 'Count these again in {{warehouse}}.',
    status: 409,
    params: ['warehouse', 'items', 'item', 'date', 'count'],
    reasons: {
      since: { message: 'Count again in {{warehouse}}, because its stock was counted or corrected, or a late movement was entered, since: {{items}}.' },
      negative: {
        message: 'Count again in {{warehouse}}, because more is missing than is still on hand: {{items}}.',
      },
      // One line, and one of several. item: 'GLUE (L1)'
      negative_then: {
        message: 'Count again in {{warehouse}}, because more is missing than there was at the end of a past day: {{item}} on {{date}}.',
      },
      then: { message: '{{item}}: more is missing than there was at the end of {{date}}.' },
      more: MORE,
    },
  },

  // A barcode has one answer, across items and their other units
  BARCODE_UNKNOWN: { message: 'Line {{line}}: no item or unit has the barcode {{barcode}}.', status: 400, params: ['line', 'barcode'] },
  // unit, named_unit: codes such as XBX, not names
  BARCODE_CONTRADICTS: {
    message:
      'Line {{line}}: {{barcode}} is {{item}} in {{unit | unit}}, but the line says {{named_item}} in {{named_unit | unit}}. Enter the item and the unit, or only the barcode.',
    status: 400,
    params: ['line', 'barcode', 'item', 'unit', 'named_item', 'named_unit'],
    reasons: {
      // The item is the barcode's, and the line has its base unit, which nobody may have typed.
      base_unit: {
        message:
          'Line {{line}}: {{barcode}} is {{item}} in {{unit | unit}}, but the line says {{named_item}} in {{named_unit | unit}}. Choosing an item fills in its base unit. If {{unit | unit}} is right, enter it under Unit, or scan on a new line without choosing the item.',
      },
      item: { message: 'Line {{line}}: {{barcode}} is {{item}}, but the line says {{named_item}}. Enter the item, or only the barcode.' },
      unit: {
        message: 'Line {{line}}: {{barcode}} is {{item}} in {{unit | unit}}, but the line says {{named_unit | unit}}. Enter the item and the unit, or only the barcode.',
      },
    },
  },
  BARCODE_TAKEN: { message: 'The barcode {{barcode}} already belongs to {{item}}.', status: 409, params: ['barcode', 'item'] },

  // The tree of item groups
  GROUP_INSIDE_ITSELF: {
    message: '{{group}} cannot belong to itself.',
    status: 409,
    params: ['group', 'parent'],
    reasons: {
      through: { message: '{{group}} cannot belong to {{parent}}, because {{parent}} already belongs to {{group}}, directly or through other groups.' },
    },
  },
  // Shelves in a warehouse: rules 381, 383, 388 and 389 of docs/stages/07/design.md
  SHELF_NOT_POSSIBLE: {
    message: 'The shelf {{shelf}} cannot be used here.',
    status: 409,
    params: ['shelf', 'other', 'item', 'on_hand'],
    reasons: {
      gone: { message: 'This shelf has just been deleted. Choose another one.' },
      elsewhere: { message: 'The shelf {{shelf}} is in another warehouse.' },
      not_lowest: { message: 'Other shelves stand in {{shelf}}. Goods lie on one of those.' },
      inactive: { message: 'The shelf {{shelf}} is inactive, so nothing is put on it.' },
      same: { message: 'The goods are there already. Choose another shelf.' },
      pieces: { message: 'These pieces stand at an operation and are on no shelf yet.' },
      // The shelf itself, as it is saved
      space: { message: 'The code {{shelf}} has a space in it. Write it without, as in A-01.' },
      warehouse_stays: { message: '{{shelf}} stays in its warehouse. Enter a new shelf in the other one.' },
      used: { message: 'Goods have been on {{shelf}}, so no other shelf stands in it. Enter the new shelves beside it.' },
      inside_itself: { message: '{{shelf}} cannot stand in itself, nor in a shelf that stands in it.' },
      inactive_above: { message: '{{shelf}} cannot be active, because {{other}}, in which it stands, is inactive.' },
      has_active: { message: '{{shelf}} cannot be made inactive, because {{other}} stands in it and is active.' },
      holds_stock: { message: '{{shelf}} still holds stock, so it cannot be made inactive. {{item}}: {{on_hand}} on hand.' },
      deep: { message: '{{shelf}} would be more than five levels deep. Shelves stand in each other up to five levels.' },
      too_many: { message: 'More than 1,000 shelves stand in {{shelf}}, so they cannot be changed at once.' },
      was_used: { message: 'Goods have been on {{shelf}}, so it is not deleted. Make it inactive instead.' },
      has_shelves: { message: 'Other shelves stand in {{shelf}}. Delete those first.' },
    },
  },
  SHELF_ON_LINE: {
    message: 'Line {{line}}: the shelf {{shelf}} cannot be used here.',
    status: 409,
    params: ['line', 'shelf', 'other'],
    reasons: {
      gone: { message: 'Line {{line}}: this shelf has just been deleted. Choose another one.' },
      elsewhere: { message: 'Line {{line}}: the shelf {{shelf}} is not in the warehouse of this document.' },
      not_lowest: { message: 'Line {{line}}: other shelves stand in {{shelf}}. Name one of those.' },
      inactive: { message: 'Line {{line}}: the shelf {{shelf}} is inactive, so nothing is put on it.' },
      hold: { message: 'Line {{line}} takes goods from a hold, and the hold says on which shelf they are. Leave the shelf empty.' },
      no_goods: { message: 'Line {{line}} is a service or outside work, so it names no shelf. Leave the shelf empty.' },
      no_transfer: { message: 'Line {{line}}: only a transfer has a shelf that goods are moved to. Name the shelf in the field Shelf.' },
      not_counted: { message: 'Line {{line}}: {{shelf}} is not in {{other}}, which this count is for.' },
      which_counted: { message: 'Line {{line}}: say on which shelf in {{other}} it was counted. This count is for {{other}} only.' },
      counted: { message: 'Line {{line}} is counted, so it stays on its shelf. Delete it, or add another line for the other shelf.' },
    },
  },
  GOODS_WERE_MOVED: {
    message: 'Move them back first, then reverse.',
    status: 409,
    params: ['document', 'shelf', 'was', 'count'],
    reasons: {
      moved: { message: 'The goods of {{document}} were moved from {{was}} to {{shelf}}.' },
      put_on: { message: 'The goods of {{document}} were put on {{shelf}}, and had come without a shelf.' },
      taken_off: { message: 'The goods of {{document}} were taken off {{was}}.' },
      more: MORE,
    },
  },
  WAREHOUSE_CODE_ON_SHELVES: { message: '{{warehouse}} has more than 1,000 shelves, so its code stays.', status: 409, params: ['warehouse'] },
  NOTHING_TO_PUT_AWAY: { message: 'Nothing of the ticked rows can be put away: they are on a shelf already, or all of it waits for inspection or is held.', status: 409 },
  ...ORDER_REFUSALS,
  ...REQUEST_REFUSALS,
  ...MONEY_REFUSALS,
  ...COST_REFUSALS,
  ...CHECK_REFUSALS,
  ...EXPORT_REFUSALS,
  ...MAKING_REFUSALS,
  ...MAINTENANCE_REFUSALS,
  ...OUTSIDE_REFUSALS,
  ...PLANNING_REFUSALS,
  ...QUALITY_REFUSALS,
  ...WORKSHOP_REFUSALS,
  ...APPROVAL_REFUSALS,
  ...BLANKET_REFUSALS,
} satisfies Record<string, { message: string; status: number; params?: string[]; reasons?: Record<string, { message: string }> }>;

export type RefusalCode = keyof typeof REFUSALS;

/** The refusals a body can throw, as its action, hook or job declares them. */
export const refusals = <C extends RefusalCode>(...codes: C[]) =>
  Object.fromEntries(codes.map((code) => [code, REFUSALS[code]])) as { [K in C]: (typeof REFUSALS)[K] };

