/**
 * Every refusal of cost entries, by rule of docs/stages/03/design.md. `refusals.ts` puts them together with the others, and its head says what a body passes. What is wrong with a supplier's bill because a cost entry
 * names it is in `money-refusals.ts`, under the codes that Post and Reverse of a bill have.
 */
const NOT_BEFORE = 'Use that day or a later one.';

export const COST_REFUSALS = {
  // 75, 76: what a cost entry needs to be posted. Several are lines above the message. `goods` is an item code; `receipt`, `order`, `bill` and `other` are numbers of documents
  COST_ENTRY_NOT_POSTED: {
    message: '{{document}} was not posted.',
    status: 409,
    params: ['document', 'line', 'other_line', 'goods', 'other_goods', 'receipt', 'order', 'bill', 'bill_line', 'other', 'date', 'amount', 'currency', 'decimals', 'cost', 'count'],
    reasons: {
      names_nothing: { message: 'Line {{line}}: choose the goods: a receipt line, a movement line, or to set a cost a count line.' },
      names_two: { message: 'Line {{line}}: it names two kinds of goods. Leave only one of them.' },
      twice: { message: 'Line {{line}}: these goods are on line {{other_line}} already.' },
      not_posted: { message: 'Line {{line}}: {{receipt}} is not posted yet.' },
      nothing_in: { message: 'Line {{line}}: {{receipt}} brought no {{goods}} into stock, so there is nothing to give a cost to.' },
      of_reversal: { message: 'Line {{line}}: {{receipt}} is a reversal, and what it brings back costs what it did before. Choose the line with which the goods came in.' },
      goods_gone: { message: 'Line {{line}}: all {{goods}} of {{receipt}} were sent back or reversed. Delete the line.' },
      gone_by_then: { message: 'Line {{line}}: the last {{goods}} of {{receipt}} were sent back or reversed on {{date}}, and a cost counts only before that day. Use an earlier date, or delete the line.' },
      gone_for_good: { message: 'Line {{line}}: the last {{goods}} of {{receipt}} were sent back or reversed on {{date}}, and there is no earlier date on which a cost can count. Delete the line.' },
      found: { message: 'Line {{line}}: {{goods}} was found in a count. Nothing is added to its cost. Set it instead.' },
      cost_missing: { message: 'Line {{line}}: enter the cost per base unit. Zero is a cost too.' },
      cost_typed: { message: 'Line {{line}}: an added cost has no cost per base unit. Remove it, or choose the kind Set Cost.' },
      other_item: { message: 'Line {{line}}: the cost was entered for {{goods}}, and {{receipt}} brought {{other_goods}}. Enter the cost of one {{other_goods}} and save the line.' },
      ordered_price: { message: 'Line {{line}}: {{goods}} has a price on {{order}}. Reopen the order, correct the price and confirm it.' },
      no_currency: { message: 'The company has not chosen its currency yet. Ask an administrator to do so under Settings > Localization.' },
      amount_missing: { message: 'Enter the amount. It must be above zero.' },
      amount_decimals: { message: '{{amount}} has more decimals than the {{decimals}} of {{currency}}. Correct the amount.' },
      amount_whole: { message: '{{currency}} has no decimals, so {{amount}} is not possible. Correct the amount.' },
      bill_not_in_force: { message: '{{bill}} is not a posted bill, or has been reversed. Choose another line.' },
      bill_goods: { message: 'Line {{bill_line}} of {{bill}} is for {{goods}}, whose cost is on its receipt already. Choose a line without goods, or one for a service.' },
      bill_later: { message: `{{bill}} is dated {{date}}. ${NOT_BEFORE}` },
      bill_used: { message: 'Line {{bill_line}} of {{bill}} has been added to goods already, with {{other}}. Reverse that first.' },
      bill_used_then: { message: `{{other}}, which added line {{bill_line}} of {{bill}}, was reversed on {{date}}. ${NOT_BEFORE}` },
      bill_nothing_left: { message: 'Nothing is left of line {{bill_line}} of {{bill}}: it has been credited.' },
      bill_amount: { message: 'Line {{bill_line}} of {{bill}} costs {{cost}}, and here it says {{amount}}. Leave the amount empty.' },
      conversion_and_lines: { message: 'It names {{receipt}} and has lines too. Delete the lines, or leave the conversion empty.' },
      conversion_not_in_force: { message: '{{receipt}} is not a posted conversion, or has been reversed. Choose another one.' },
      more: { message: 'And {{count}} more.' },
    },
  },
};
