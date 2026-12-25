import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { CREDITING_REFUSALS, creditingBody, draftCredits, NOT_CREDITED } from '../money/crediting.js';
import type { Side } from '../objects/money.js';
import { refusals } from '../posting/refusals.js';
import { TICKED, TICKED_ROWS } from './ticked.js';

/**
 * **Credit**: rule 58 of docs/stages/03/design.md, from orders and their lines for goods that came back after they were billed, and from a posted bill, also for a price that was too high. Each makes
 * drafts. Card 4 of stage 3 owns this file.
 */
const pressed = (source: string) => creditingBody('sales', `${TICKED}
if (!ctx.user || !ticked.length) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!callerMay('erp_enter_money')) throw { code: 'NOT_ALLOWED' };
${source}`);

/** What Credit on a posted bill does, on either side. */
export const CREDIT_BILL = (side: Side) => `
const bill = await Bill.findOne({ where: { id: ticked[0] } });
if (!bill) throw { code: 'DOCUMENT_NOT_FOUND' };
const { status, kind, bill_number: document } = bill;
if (!['bill', 'settled_outside'].includes(kind)) throw { code: 'NOTHING_TO_CREDIT', reason: 'no_bill', params: { documents: document } };
if (status === 'draft') throw { code: 'NOT_POSTED', params: { document } };
if (status !== 'posted') throw { code: 'ALREADY_REVERSED', params: { document } };
const lines = await rowsNaming('erp_${side}_bill_line', '${side}_bill', [bill.id], ['order_line', 'movement_line']);
const idsOf = (field) => lines.map((line) => line[field]).filter(Boolean);
const proposed = input.price_only ? await proposePriceOnly(bill.id) : await proposeCredits(idsOf('order_line'), bill.id${side === 'sales' ? '' : ", idsOf('movement_line')"});
return answerCredits(proposed, [bill.id], () => bill.id, bill);`;

const credit = {
  label: 'Credit',
  icon: 'receipt-text',
  type: 'script' as const,
  requiredPermissions: ['erp_enter_money'],
  refreshAfter: true,
  resultDialog: draftCredits('sales'),
  texts: NOT_CREDITED,
  refusals: refusals(...CREDITING_REFUSALS),
};

export const CreditSalesOrders = defineAction({
  ...credit,
  name: 'erp_credit_sales_orders',
  objectName: 'erp_sales_order',
  locations: ['record', 'record_row'],
  order: 4,
  visible: P`record.status in ['confirmed', 'closed'] && has(record.billed) && record.billed in ['partly', 'all']`,
  description: 'Makes draft credits of what was billed and came back, the newest bill first.',
  body: pressed(`
const lines = await rowsNaming('erp_sales_order_line', 'sales_order', ticked, ['sales_order']);
return answerCredits(await proposeCredits(lines.map(({ id }) => id)), ticked, (line) => line.sales_order);`),
});

export const CreditSalesLines = defineAction({
  ...credit,
  name: 'erp_credit_sales_lines',
  objectName: 'erp_sales_order_line',
  ...TICKED_ROWS,
  visible: P`record.to_credit_quantity > 0`,
  description: 'Makes draft credits of what was billed and came back, the newest bill first.',
  body: pressed('return answerCredits(await proposeCredits(ticked), ticked, (line) => line.id);'),
});

export const CreditSalesBill = defineAction({
  ...credit,
  name: 'erp_credit_sales_bill',
  objectName: 'erp_sales_bill',
  locations: ['record', 'record_row'],
  order: 4,
  visible: P`record.status == 'posted' && record.kind in ['bill', 'settled_outside']`,
  description: 'Makes a draft credit of what this bill has for goods that came back.',
  submitText: 'Credit',
  params: [{
    name: 'price_only', label: 'Price Only', type: 'boolean',
    helpText: 'For money and no goods, as when a price was too high. The draft has each line of the bill: enter what you give back, and delete the other lines.',
  }],
  body: pressed(CREDIT_BILL('sales')),
});
