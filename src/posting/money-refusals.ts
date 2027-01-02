import { BEFORE_CLOSING } from './check-refusals.js';
/**
 * Every refusal of stage 3, parts 3A and 3B, and of closing accounts, by rule of docs/stages/03/design.md: the one place where their sentences are written. `refusals.ts` puts them
 * together with those of the stages before, which hold here too: how often something is posted and reversed, 1 to 500 lines, nothing dated later than today. Its head says what a
 * body passes. Besides that:
 *
 * - `document`: the number of the bill or payment that somebody works on; `bill`, `order`, `movement`, `item`: the number of one that stands behind it;
 * - amounts are text, in the decimals of their currency, and the currency is said only where there are two;
 * - quantities are in the item's base unit and as text, in the item's decimals.
 *
 * Several findings are thrown together with `refuseAll`. Rules 61, 63, 67, 68 and 70 decide what happens and refuse nothing.
 */
const MORE = { message: 'And {{count}} more.' };

export const MONEY_REFUSALS = {
  // Who may do what: what is for the accounts manager only
  MONEY_FOR_MANAGER: {
    message: 'Only the accounts manager posts an opening item, or what was settled outside.',
    status: 403,
    reasons: {
      writing_off: { message: 'Only the accounts manager writes off with the reason Small Difference or Will Not Be Paid.' },
      undoing: { message: 'Only the accounts manager undoes a write-off with the reason Small Difference or Will Not Be Paid.' },
      writing_off_payment: { message: 'Only the accounts manager writes off money that was paid out, because the company has large payments approved. Otherwise money that went out twice would show nowhere as owed.' },
      undoing_payment: { message: 'Only the accounts manager undoes the match of money that was paid out, because the company has large payments approved. Otherwise the same bill could be paid again.' },
    },
  },
  // Several people work on what one customer or supplier owes
  MONEY_BUSY: {
    message: 'Many people are working on {{document}} right now, so nothing was posted. Try again.',
    status: 409,
    params: ['document'],
  },
  // 51, 69: Bill, when no draft comes out. Each is a line above the message; `documents` and `drafts` are numbers
  NOTHING_TO_BILL: {
    message: 'Nothing was billed.',
    status: 409,
    params: ['documents', 'drafts', 'count'],
    reasons: {
      nothing_open: { message: 'Nothing on {{documents}} is to bill.' },
      drafts: { message: 'Already on these drafts: {{drafts}}.' },
      not_confirmed: { message: 'Neither confirmed nor closed: {{documents}}.' },
      before_tax: { message: 'Confirmed before orders had tax: {{documents}}. Reopen and confirm them once, then press Bill again.' },
      no_party: { message: 'These name no customer or supplier, so they count as paid: {{documents}}.' },
      not_traded: { message: 'Not a posted sale or purchase: {{documents}}.' },
      more: MORE,
    },
  },
  // 58, 72: Credit, the same
  NOTHING_TO_CREDIT: {
    message: 'Nothing was credited.',
    status: 409,
    params: ['documents', 'drafts', 'count'],
    reasons: {
      nothing_open: { message: 'Nothing on {{documents}} is to credit.' },
      no_bill: { message: 'Only a bill is credited, and {{documents}} is none.' },
      nothing_back: { message: 'Nothing that {{documents}} billed has come back or is left to credit. To give back money for a price, choose Price Only.' },
      nothing_missing: { message: 'Everything that {{documents}} billed is here, is still to come, or is credited. For a price that was too high, or goods that a stock movement sent back, choose Price Only.' },
      drafts: { message: 'Already on these drafts: {{drafts}}.' },
      not_confirmed: { message: 'Neither confirmed nor closed: {{documents}}.' },
      more: MORE,
    },
  },
  // 51 to 60, 69 and 72: what a bill or a credit needs to be posted. Several are lines above the message. `goods` is an item code, `bill` a number, `other_party` a name
  BILL_NOT_POSTED: {
    message: '{{document}} was not posted.',
    status: 409,
    params: ['document', 'line', 'goods', 'order', 'movement', 'party', 'other_party', 'currency', 'other_currency', 'quantity', 'delivered', 'billed', 'date', 'total', 'bill', 'bill_line', 'entries', 'bill_date', 'amount', 'left', 'rest', 'number', 'other', 'on_paper', 'held', 'holds', 'unit', 'count'],
    reasons: {
      names_nothing: { message: 'Line {{line}}: choose a category, or bill goods with Bill on the order.' },
      names_two: { message: 'Line {{line}}: it names goods and a category. Remove the category.' },
      of_a_credit: { message: 'Line {{line}}: it was entered for a credit. Delete the line.' },
      price_missing: { message: 'Line {{line}}: enter a price. Zero is a price too.' },
      category_inactive: { message: 'Line {{line}}: the category is inactive. Choose another one.' },
      other_party: { message: 'Line {{line}}: {{order}} is an order of {{other_party}}, and {{document}} is for {{party}}.' },
      other_movement: { message: 'Line {{line}}: {{movement}} is of {{other_party}}, and {{document}} is for {{party}}.' },
      other_currency: { message: 'Line {{line}}: {{order}} is in {{other_currency}}, and {{document}} is in {{currency}}.' },
      order_reopened: { message: 'Line {{line}}: {{order}} is being changed. Confirm it first.' },
      order_draft: { message: 'Line {{line}}: {{order}} has not been confirmed yet. Confirm it first.' },
      order_cancelled: { message: 'Line {{line}}: {{order}} is cancelled. Delete the line.' },
      before_tax: { message: 'Line {{line}}: {{order}} was confirmed before orders had tax. Reopen and confirm it once.' },
      not_traded: { message: 'Line {{line}}: {{movement}} is not a posted sale or purchase. Delete the line.' },
      goods_gone: { message: 'Line {{line}}: the goods it was for have been deleted. Delete the line.' },
      not_delivered: { message: 'Line {{line}}: {{quantity}} {{goods}} are too many. {{delivered}} have been delivered, and {{billed}} of them are billed already.' },
      not_delivered_then: { message: 'Line {{line}}: on {{date}}, more {{goods}} would be billed than had been delivered. Use a later bill date.' },
      order_changed: { message: 'Line {{line}}: the price, the discount or the tax rate of {{goods}} has changed on {{order}}. Delete the line, then press Bill on the order again.' },
      other_unit: { message: 'Line {{line}}: the unit of {{goods}} holds {{held}} on this line and {{holds}} on {{order}}. Delete the line and enter it again.' },
      unit_changed: { message: 'Line {{line}}: the unit of {{goods}} held {{held}} when the line was saved and holds {{holds}} now. Enter the quantity again and save the line.' },
      unit_gone: { message: 'Line {{line}}: {{unit | unit}} is no longer a unit of {{goods}}. Choose another unit, check the quantity and save the line.' },
      total_below_zero: { message: 'The total is {{total}}, and that of a bill or a credit is never below zero.' },
      line_is_nothing: { message: 'Line {{line}}: it comes to nothing. Enter an amount, or delete the line.' },
      credited_below_zero: { message: 'Line {{line}}: {{amount}} is below zero. Enter what the supplier gives back without a minus sign.' },
      credits_no_line: { message: 'Line {{line}}: a credit gives back goods only by the line of the bill that has them. Delete the line, then press Credit on that bill.' },
      credit_too_early: { message: 'Line {{line}}: {{bill}} is dated {{bill_date}}. Its credit cannot be dated earlier.' },
      bill_not_in_force: { message: 'Line {{line}}: {{bill}} is not posted, or has been reversed. Delete the line.' },
      bill_of_another: { message: 'Line {{line}}: {{bill}} is a bill for {{other_party}}, and {{document}} is for {{party}}.' },
      credit_amount: { message: 'Line {{line}}: {{amount}} is too much. {{left}} is left of line {{bill_line}} of {{bill}}.' },
      credit_quantity: { message: 'Line {{line}}: {{quantity}} {{goods}} are too many. {{left}} are still billed on line {{bill_line}} of {{bill}}.' },
      credit_then: { message: 'Line {{line}}: on {{date}}, more would be credited than line {{bill_line}} of {{bill}} had left. Use a later bill date.' },
      cost_entry: { message: 'Line {{line}}: {{entries}} adds line {{bill_line}} of {{bill}} to what goods cost. Reverse that first.' },
      cost_entry_then: { message: 'Line {{line}}: {{entries}}, which added line {{bill_line}} of {{bill}} to what goods cost, was reversed on {{date}}. Use that day or a later one.' },
      not_to_credit: { message: 'Line {{line}}: {{quantity}} {{goods}} are too many. At most {{rest}} can be credited: the others are with the customer, or will be replaced.' },
      still_here: { message: 'Line {{line}}: {{quantity}} {{goods}} are too many. At most {{rest}} can be credited: the others were received. Send them back with Return first.' },
      bought_and_here: {
        message: 'Line {{line}}: {{quantity}} {{goods}} are too many. At most {{rest}} can be credited: the others came without an order and are here. Send them back with a stock movement, then credit them with Price Only and tick For Goods Sent Back.',
      },
      not_back_then: { message: 'Line {{line}}: on {{date}}, fewer {{goods}} would be billed than had been delivered. Use the day they came back, or a later one.' },
      price_only: { message: 'Line {{line}}: {{goods}} is credited with Price Only, because it is a service or was sold without an order.' },
      received: { message: 'Line {{line}}: {{quantity}} {{goods}} are too many. At most {{rest}} are billed and not here.' },
      opening_amount: { message: 'Enter the opening amount. It cannot be zero.' },
      opening_lines: { message: 'An opening item has no lines. Delete them.' },
      settled_goods: { message: 'Line {{line}}: only goods are settled outside. Delete the line.' },
      settled_note: { message: 'Write in the note where this was billed, or why it is given away.' },
      reference_missing: { message: 'Enter the number that it had before as the reference. For one sum of all that was owed, a word such as BALANCE.' },
      number_missing: { message: "Enter the number that stands on the supplier's paper." },
      number_taken: { message: '{{party}} already has {{number}}, on {{other}}.' },
      number_alike: { message: '{{party}} already has {{number}} of {{date}}, {{total}} {{currency}}, on {{other}}. Only spaces, hyphens or other signs differ. If this is the same paper, delete the draft. If not, tick Another Paper and post it.' },
      paper_missing: { message: 'Enter the total that stands on the paper.' },
      paper_differs: { message: 'The total on the paper is {{on_paper}}, and here it is {{total}}.' },
      more: MORE,
    },
  },
  // 71: Accept Difference. What differs stands above the message, also when it is one thing: refuseAll(…, null)
  DIFFERENCE_NOT_ACCEPTED: {
    message: '{{document}} was not posted. Purchasing or the accounts manager can press Accept Difference on it.',
    status: 409,
    params: ['document', 'line', 'goods', 'quantity', 'rest', 'price', 'order_price', 'amount', 'expected', 'count'],
    reasons: {
      more_than_comes: { message: 'Line {{line}}: {{quantity}} {{goods}} would be billed, and at most {{rest}} are here or still to come.' },
      higher_price: { message: 'Line {{line}}: {{price}} for {{goods}} is more than the {{order_price}} it was ordered at.' },
      higher_price_unseen: { message: 'Line {{line}}: {{price}} for {{goods}} is more than it was ordered at.' },
      no_price: { message: 'Line {{line}}: {{goods}} has no price to compare with: none was confirmed on its order, or it came without an order and has neither a cost in the currency of this bill nor a price from this supplier.' },
      amount_typed: { message: 'Line {{line}}: the amount {{amount}} is too far from {{expected}}, which quantity and price come to.' },
      tax_typed: { message: 'The tax {{amount}} is too far from {{expected}}, which the lines come to.' },
      more: MORE,
    },
  },
  // 71: pressed when there is nothing to accept
  NO_DIFFERENCE: {
    message: 'There is no difference on {{document}} to accept. It can be posted.',
    status: 409,
    params: ['document'],
  },
  // 54: the due date
  DUE_BEFORE_BILL: {
    message: 'The due date {{due_date}} is before the bill date {{bill_date}}.',
    status: 400,
    params: ['due_date', 'bill_date'],
  },
  NO_DUE_DATE: {
    message: '{{document}} has no due date. Only a bill has one, and an opening item that the other side owes.',
    status: 409,
    params: ['document'],
  },
  // 55, 85: a bill is not saved without a rate, and a body converts nothing without one
  EXCHANGE_RATE_MISSING: {
    message: 'There is no exchange rate for {{currency}} on {{date}}. Ask the accounts manager to enter one.',
    status: 409,
    params: ['currency', 'date'],
  },
  // 84: a statement
  PERIOD_BACKWARDS: { message: 'The period begins on {{from}} and ends on {{to}}. Enter a first day that is not after the last.', status: 400, params: ['from', 'to'] },
  STATEMENT_TOO_LONG: { message: 'More than {{lines}} documents are on it. Choose a shorter period.', status: 409, params: ['lines'] },
  // 93: while none is chosen, no bill and no payment is saved
  COMPANY_CURRENCY_MISSING: {
    message: 'The currency of your company is not chosen yet. An administrator chooses it in Setup, under Company Settings › Language & Region. It cannot be changed afterwards.',
    status: 409,
    params: [],
  },
  // 60: rows of an import of opening documents
  OPENING_DATE_MISSING: {
    message: 'The row has no bill date. Enter the day you start with HotERP.',
    status: 400,
    params: [],
  },
  NOT_THE_OPENING_BILL: {
    message: 'The row was matched with {{document}}, which is not an opening bill of the same customer or supplier with the number {{number}}. Import the file without matching fields of your own.',
    status: 409,
    params: ['document', 'number'],
  },
  OPENING_NUMBER_ON_DRAFT: {
    message: '{{party}} has {{number}} on a draft that is not an opening bill. Delete that draft, or leave out the row.',
    status: 409,
    params: ['party', 'number'],
  },
  // 94: another currency on a bill that has lines, or had
  CURRENCY_STAYS: {
    message: 'This bill has lines in {{currency}}, so its currency stays. Make a new bill for another currency.',
    status: 400,
    params: ['currency'],
  },
  // 60: an amount that somebody enters. A currency such as JPY has no decimals
  AMOUNT_DECIMALS: {
    message: '{{amount}} has more than the {{decimals}} decimals of {{currency}}.',
    status: 400,
    params: ['amount', 'currency', 'decimals'],
    reasons: { none: { message: '{{amount}} has decimals, and {{currency}} has none.' } },
  },
  // 59: reversing a bill or a credit
  BILL_NOT_REVERSED: {
    message: '{{document}} was not reversed.',
    status: 409,
    params: ['document', 'credits', 'date', 'line', 'goods', 'bill', 'bill_line', 'bills', 'order', 'entries', 'currency', 'rate', 'count'],
    reasons: {
      has_credit: { message: '{{credits}} credits {{document}}. Reverse that first.' },
      too_early: { message: 'A credit of {{document}} was reversed on {{date}}. The bill cannot be reversed as of an earlier day.' },
      cost_entry: { message: 'Line {{line}}: {{entries}} adds line {{bill_line}} of {{bill}} to what goods cost. Reverse that first.' },
      cost_entry_then: { message: 'Line {{line}}: {{entries}}, which added line {{bill_line}} of {{bill}} to what goods cost, was reversed on {{date}}. Use that day or a later one.' },
      billed_again: { message: 'Line {{line}}: {{goods}} has been billed again since, with {{bills}}. Reverse that first.' },
      billed_then: { message: 'Line {{line}}: on {{date}}, more {{goods}} would be billed than had been delivered. Use a later date.' },
      order_reopened: { message: 'Line {{line}}: {{order}} is being changed. Confirm it first.' },
      order_cancelled: { message: 'Line {{line}}: {{order}} is cancelled, so nothing on it is reversed.' },
      more: MORE,
    },
  },
  // 40 of stage 2, and stock movements without an order: goods that are on a bill are not reversed before it is
  GOODS_ARE_BILLED: {
    message: '{{document}} was not reversed.',
    status: 409,
    params: ['document', 'line', 'goods', 'date', 'bills', 'count'],
    reasons: {
      billed: { message: 'Line {{line}}: {{goods}} is billed with {{bills}}. Reverse that first.' },
      billed_then: { message: 'Line {{line}}: on {{date}}, more {{goods}} would be billed than had been delivered. Use a later date.' },
      more: MORE,
    },
  },
  // 62 to 64: what a payment needs to be posted. `item` is the number of the document that is open
  PAYMENT_NOT_POSTED: {
    message: '{{document}} was not posted.',
    status: 409,
    params: ['document', 'line', 'item', 'order', 'party', 'other_party', 'currency', 'other_currency', 'amount', 'open', 'written_off', 'used', 'paying', 'lines', 'count'],
    reasons: {
      amount: { message: 'The amount must be above zero.' },
      account_amount: { message: 'Enter the amount in {{currency}}, as the bank shows it.' },
      names_nothing: { message: 'Line {{line}}: choose what is paid: an open item or an order.' },
      names_two: { message: 'Line {{line}}: it names an open item and an order. Remove one of them.' },
      item_twice: { message: 'Line {{line}}: {{item}} is on another line already.' },
      order_twice: { message: 'Line {{line}}: {{order}} is on another line already.' },
      other_party: { message: 'Line {{line}}: {{item}} is of {{other_party}}, and {{document}} is for {{party}}.' },
      other_currency: { message: 'Line {{line}}: {{item}} is in {{other_currency}}, and {{document}} is in {{currency}}.' },
      order_state: { message: 'Line {{line}}: {{order}} has not been confirmed, or is cancelled, so no money is taken for it.' },
      order_paid_back: { message: 'Line {{line}}: {{order}}: money is paid in advance for an order, not given back for one. Choose the deposit instead.' },
      line_amount: { message: 'Line {{line}}: the amount must be above zero.' },
      more_than_open: { message: 'Line {{line}}: {{amount}} is more than the {{open}} that is open on {{item}}.' },
      with_written_off: { message: 'Line {{line}}: {{amount}} and {{written_off}} written off are more than the {{open}} that is open on {{item}}.' },
      written_off_order: { message: 'Line {{line}}: nothing can be written off on {{order}}, because it is not a bill.' },
      why: { message: 'Line {{line}}: say why {{written_off}} is written off.' },
      reversed: { message: 'Line {{line}}: {{item}} has been reversed, or reverses another document. Delete the line.' },
      used_too_much: { message: 'The credits and earlier payments on it come to {{used}}, and what they pay to only {{paying}}. Lower them.' },
      lines_too_much: { message: 'The lines come to {{lines}}, and the payment to only {{amount}}. Lower them, or correct the amount.' },
      more: MORE,
    },
  },
  // Pay, when no draft comes out. Each is a line above the message; `documents` and `drafts` are numbers
  NO_PAYMENT_MADE: {
    message: 'No payment was made.',
    status: 409,
    params: ['documents', 'drafts', 'supplier', 'why', 'count'],
    reasons: {
      on_hold: { message: 'Payments to {{supplier}} are on hold: “{{why}}”. A payment that is entered by hand waits for the accounts manager.' },
      nothing_open: { message: 'Nothing is open any more on {{documents}}.' },
      drafts: { message: 'Already on these drafts: {{drafts}}.' },
      covered: { message: '{{documents}} come to nothing to pay. Press Match to set the credits off against the bills.' },
      more: MORE,
    },
  },
  // Propose, when nothing comes out
  NOTHING_TO_PAY: {
    message: 'Nothing of {{party}} is open in {{currency}}.',
    status: 409,
    params: ['party', 'currency', 'documents', 'drafts', 'count'],
    reasons: {
      nothing_open: { message: 'Nothing is to pay on {{documents}}.' },
      drafts: { message: 'Already on these drafts: {{drafts}}.' },
      more: MORE,
    },
  },
  // 65: Match
  NOT_MATCHED: {
    message: 'Nothing was matched.',
    status: 409,
    params: ['item', 'count'],
    reasons: {
      two_parties: { message: 'Tick what is open for one customer or one supplier only.' },
      two_currencies: { message: 'Tick what is open in one currency only.' },
      one_side: { message: 'There is nothing to set against each other. Tick bills, and the payments or credits that settle them.' },
      nothing_open: { message: 'Nothing is open on {{item}} any more.' },
      reversed: { message: '{{item}} has been reversed, or reverses another document, so it is matched with nothing else.' },
      more: MORE,
    },
  },
  // 64: Write Off
  NOT_WRITTEN_OFF: {
    message: 'Nothing was written off.',
    status: 409,
    params: ['item', 'count', 'amount', 'open'],
    reasons: {
      nothing_open: { message: 'Nothing is open on {{item}} any more.' },
      reversed: { message: '{{item}} has been reversed, or reverses another document, so nothing of it is written off.' },
      one_amount: { message: 'Several are ticked, so leave the amount empty: all that is open on each is written off. For a part, tick one.' },
      amount: { message: 'The amount must be above zero.' },
      more_than_open: { message: '{{amount}} is more than the {{open}} open on {{item}}.' },
      more: MORE,
    },
  },
  // 66: Undo
  NOT_UNDONE: {
    message: 'This entry is neither a match nor a write-off, so there is nothing to undo. Reverse {{document}} instead.',
    status: 409,
    params: ['document'],
    reasons: {
      already: { message: 'This has been undone already.' },
      is_undo: { message: 'This entry undoes another one. Match or write off again instead.' },
      reversal: { message: '{{document}} and its reversal stay matched.' },
    },
  },
  // 66: Undo of several that are ticked. A match goes by its number, which names both documents. What is wrong stands above the message, also when it is one thing: refuseAll(…, null)
  NONE_UNDONE: {
    message: 'So none of the ticked ones was undone.',
    status: 409,
    params: ['entry', 'document', 'count'],
    reasons: {
      posted: { message: '{{entry}} is neither a match nor a write-off, so there is nothing to undo.' },
      already: { message: '{{entry}} has been undone already.' },
      is_undo: { message: '{{entry}}: this entry undoes another one.' },
      reversal: { message: '{{entry}}: {{document}} and its reversal stay matched.' },
      undoing: { message: '{{entry}}: only the accounts manager undoes a write-off with the reason Small Difference or Will Not Be Paid.' },
      undoing_payment: { message: '{{entry}}: only the accounts manager undoes the match of money that was paid out, because the company has large payments approved.' },
      more: MORE,
    },
  },
  // 52, 85: what an old tax rate keeps
  TAX_RATE_IN_USE: {
    message: '{{tax_rate}} is on a posted bill or a confirmed order, so its percentage and Counts as Cost cannot change any more. Make a new tax rate.',
    status: 409,
    params: ['tax_rate'],
  },
  // 53: a rate that is made inactive. The three are numbers
  TAX_RATE_NAMED: {
    message: '{{tax_rate}} stays active while master data names it, inactive records included. Customers with it: {{customers}}. Suppliers: {{suppliers}}. Items: {{items}}. Give them another tax rate first.',
    status: 409,
    params: ['tax_rate', 'customers', 'suppliers', 'items'],
  },
  // 53: a customer, a supplier, an item or the line of an order that is to have it
  TAX_RATE_INACTIVE: {
    message: '{{tax_rate}} is inactive. Choose another tax rate.',
    status: 409,
    params: ['tax_rate'],
  },
  // 57, 58: a line of a bill, of an opening document or of what was settled outside, as it is saved. On Post it is `of_a_credit`
  ONLY_ON_A_CREDIT: {
    message: 'Credited Line and Price Only are for the lines of a credit. Leave both empty here.',
    status: 409,
  },
  // 57, 69: the amount that is typed on a line of a supplier's credit. On Post it is `credited_below_zero`
  CREDITED_BELOW_ZERO: {
    message: 'Line {{line}}: {{amount}} is below zero. Enter what the supplier gives back without a minus sign.',
    status: 400,
    params: ['line', 'amount'],
  },
  // 31, 53: the tax rate of an order line that is billed, also in part
  LINE_KEEPS_TAX_RATE: {
    message: 'Line {{line}} of {{document}} is on a posted bill, so its tax rate stays. Credit the bill first.',
    status: 409,
    params: ['document', 'line', 'tax_rate'],
    reasons: {
      confirm: { message: '{{document}} was not confirmed. Line {{line}} is on a posted bill with the tax rate {{tax_rate}}: choose that rate again, or credit the bill first.' },
      confirm_without: { message: '{{document}} was not confirmed. Line {{line}} is on a posted bill without a tax rate: empty the tax rate, or credit the bill first.' },
    },
  },
  // 95: what waits for the accounts manager. What is wrong stands above the message, also when it is one thing: refuseAll(…, null)
  APPROVAL_NEEDED: {
    message: '{{document}} was not posted. The accounts manager can press Approve on it.',
    status: 409,
    params: ['document', 'line', 'order', 'amount', 'limit', 'left', 'left_over', 'above', 'approved', 'currency', 'date', 'supplier', 'why', 'count'],
    reasons: {
      on_hold: { message: 'Payments to {{supplier}} are on hold: “{{why}}”. The accounts manager takes the hold off, or approves this payment.' },
      older_than_hold: { message: 'The approval is older than the hold on payments to {{supplier}}: “{{why}}”. The accounts manager takes the hold off, or approves this payment again.' },
      payment_above: { message: 'It comes to {{amount}} {{currency}}. A payment above {{limit}} {{currency}} needs an approval.' },
      every_payment: { message: 'Every payment that takes money out needs an approval, whatever its amount.' },
      bill_above: { message: 'The lines without goods come to {{amount}} {{currency}} with tax. Above {{limit}} {{currency}} that needs an approval.' },
      no_rate: { message: 'There is no exchange rate for {{currency}} on {{date}}, so nobody can tell how large the payment is.' },
      in_advance: { message: 'Line {{line}}: {{amount}} {{currency}} is more than the {{left}} that is left to pay in advance on {{order}}.' },
      // For who does not see purchase prices, here and below: what is left on an order would tell them.
      in_advance_unseen: { message: 'Line {{line}}: {{amount}} {{currency}} is more than is left to pay in advance on {{order}}.' },
      left_over: { message: 'Its lines leave {{left_over}} {{currency}} over, for no bill and no order.' },
      approved_for_less: { message: 'It comes to {{amount}} {{currency}} now, and was approved for {{approved}}.' },
      more_left_over: { message: 'Its lines leave {{left_over}} {{currency}} over now, and it was approved with {{approved}} left over.' },
      more_in_advance: { message: 'Line {{line}}: {{left}} {{currency}} is left to pay in advance on {{order}} now, so the line is above it by {{above}}. It was above it by {{approved}} when it was approved.' },
      more_in_advance_unseen: { message: 'Line {{line}} is further above what is left to pay in advance on {{order}} than when it was approved.' },
      more: MORE,
    },
  },
  NO_APPROVAL_NEEDED: { message: '{{document}} needs no approval.', status: 409, params: ['document'] },
  NOT_APPROVED: { message: 'Nobody has approved {{document}}, so there is nothing to take back.', status: 409, params: ['document'] },
  BILL_NEEDS_COSTS: { message: "Whoever enters a supplier's bill or credit needs the permission *See and enter costs*. Ask an administrator for it.", status: 403 },
  CHANGED_SINCE_READ: {
    message: '{{document}} has changed since this page was opened, so nothing is approved. Reload the page, read it again, and then press Approve once more.',
    status: 409,
    params: ['document'],
    reasons: { not_named: { message: 'Nothing is approved: it is not known which state of {{document}} was read. Open its page, read it, and press Approve there.' } },
  },
  DRAFT_JUST_CHANGED: { message: 'Somebody has just changed {{document}}. Load the page again, read it, and then press the button once more.', status: 409, params: ['document'] },
  // 85: the credit of a customer. What is wrong stands above the message, also when it is one thing: refuseAll(…, null)
  CREDIT_NOT_ENOUGH: {
    message: '{{document}} is not confirmed. The accounts manager can press Approve Credit on it.',
    status: 409,
    params: ['document', 'customer', 'owed', 'limit', 'currency', 'count'],
    reasons: {
      on_hold: { message: '{{customer}} is on hold until the accounts manager takes the hold off.' },
      over_limit: { message: 'With this order {{customer}} would owe {{owed}} {{currency}}, and the credit limit is {{limit}}.' },
      over_limit_unseen: { message: 'With this order {{customer}} would owe more than the credit limit.' },
      more: MORE,
    },
  },
  CREDIT_NOT_APPROVED: { message: 'Nobody has approved the credit of {{document}}, so there is nothing to take back.', status: 409, params: ['document'] },
  // 85: goods for a customer on hold
  CUSTOMER_ON_HOLD: {
    message: '{{document}} was not posted, because {{customer_name}} is on hold. The accounts manager can take the hold off, or press Approve Credit on {{orders}}.',
    status: 409,
    params: ['document', 'customer_name', 'orders'],
    reasons: {
      no_order: { message: '{{document}} was not posted, because {{customer_name}} is on hold. The accounts manager can take the hold off.' },
    },
  },
  // 61a: goods wait for the deposit. Without an amount: whoever posts deliveries may not see prices
  DEPOSIT_NOT_IN: {
    message: '{{document}} was not posted, because the deposit is not in yet for {{orders}}. The accounts manager can let an order through with Deliver without Deposit.',
    status: 409,
    params: ['document', 'orders'],
  },
  NO_DEPOSIT_TO_WAIVE: {
    message: 'Nothing was changed on {{document}}.',
    status: 409,
    params: ['document'],
    reasons: {
      not_confirmed: { message: '{{document}} is not confirmed. Confirm it first.' },
      none: { message: '{{document}} asks for no deposit, so it is delivered as it is.' },
      off: { message: 'Goods do not wait for deposits in this company, so {{document}} is delivered as it is. That is decided in HotERP Settings.' },
    },
  },
  DEPOSIT_NOT_WAIVED: { message: 'Nobody has let {{document}} through without its deposit, so there is nothing to take back.', status: 409, params: ['document'] },
  // 86: closed for accounts
  ACCOUNTS_CLOSED: {
    message: 'Accounts are closed through {{closed_through}}, so nothing dated {{date}} is posted. Use a later date, or ask the accounts manager to reopen the period.',
    status: 409,
    params: ['date', 'closed_through'],
  },
  // 87, 88: closing accounts
  ACCOUNTS_NOT_CLOSED: {
    message: 'Accounts were not closed through {{closed_through}}.',
    status: 409,
    params: ['closed_through', 'stock_through', 'exported', 'items', 'minutes', 'count', 'documents'],
    reasons: {
      no_day: { message: '{{closed_through}} is not a day in the calendar. Enter the day as year-month-day, such as 2027-01-31.' },
      today: { message: 'Accounts are closed through yesterday at the latest.' },
      stock: { message: 'Stock is closed only through {{stock_through}}. Ask a stock manager to close it through {{closed_through}} first.' },
      stock_open: { message: 'Stock is not closed yet. Ask a stock manager to close it through {{closed_through}} first.' },
      exported: { message: 'The costs through {{exported}} were exported, and that day is open again. Close the accounts through {{exported}} first, then through {{closed_through}}.' },
      waiting: { message: 'The cost of these items is still being worked out: {{items}}. Try again in {{minutes}} minutes.' },
      no_rate: { message: 'These items came in for an order in another currency that has no exchange rate: {{items}}. Enter the rate, and try again ten minutes later.' },
      left_out: { message: 'The cost of these items could not be worked out: {{items}}. It is tried again every night. If they are still here tomorrow, ask an administrator to look for them in Setup under Job Runs.' },
      meanwhile: { message: 'Something with a date through {{closed_through}} was posted while the figures were worked out. Try again.' },
      check_first: { message: 'What is kept was not compared with the ledgers in the last 24 hours. It is done now: try again in some minutes.' },
      ...BEFORE_CLOSING,
      job_off: { message: 'The cost of these items is not worked out, because scheduled work is off: {{items}}. Ask an administrator to turn it on.' },
      more: MORE,
    },
  },
  REOPENING_WITHOUT_FIGURES: { message: 'This entry opened the accounts again. Only a closing has the figures of a month.', status: 409 },
  // 87: reopening stock
  STOCK_STAYS_CLOSED: {
    message: 'Accounts are closed through {{closed_through}}, so stock is not reopened to an earlier day. Ask the accounts manager to reopen the accounts first.',
    status: 409,
    params: ['closed_through'],
  },
  CLOSING_OF_ANOTHER_COMPANY: { message: 'Stock is closed and reopened for your own company only. Leave the company out.', status: 409 },
};
