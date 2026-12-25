import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { byId } from '../records.js';
import { refuseAll, type Finding } from '../refusals.js';
import { inWords } from './amounts.js';
import { companyCurrency } from './currency.js';
import { exposureOf, inCompany, type OrderToBe } from './exposure.js';

/** The credit limit: rule 85 of docs/stages/03/design.md. Customers on hold are in hold.ts, which the actions of the warehouse need as well. */
type SalesOrder = AppRecord<'erp_sales_order'>;

/**
 * For Confirm of a sales order, once its total with tax is worked out: refuses it for a customer who is on hold or would owe more than the limit, unless the accounts manager approved this order with
 * this total or a higher one. Answers what Confirm writes to the order: an approval goes when the order is confirmed for more without it.
 */
export const creditAtConfirm = async (ctx: Ctx, order: SalesOrder, confirmed: { line: AppRecord<'erp_sales_order_line'>; next: object }[], confirmed_total_with_tax: number, today: string) => {
  if (order.credit_approved_total != null && confirmed_total_with_tax <= Number(order.credit_approved_total)) return {};
  const customer = (await byId(ctx, 'erp_customer', [order.customer], ['name', 'credit_limit', 'on_hold'])).get(order.customer)!;
  const found: Finding[] = customer.on_hold ? [{ reason: 'on_hold' }] : [];
  let currency = '';
  if (customer.credit_limit != null) {
    // As the lines will be: from now on they count with what they say.
    const lines = confirmed.map(({ line, next }) => ({ ...line, ...next, id: line.id, confirmed_quantity: null })) as OrderToBe['lines'];
    currency = await companyCurrency(ctx);
    const [{ owed, missing }] = await inCompany(ctx, [...(await exposureOf(ctx, [order.customer], { order, lines })).values()], currency, today);
    if (missing) throw { code: 'EXCHANGE_RATE_MISSING', params: { currency: missing, date: today } };
    if (owed > Number(customer.credit_limit)) found.push({ reason: 'over_limit', params: { owed: inWords(owed, currency), limit: inWords(Number(customer.credit_limit), currency) } });
  }
  if (found.length) refuseAll('CREDIT_NOT_ENOUGH', found, { document: order.order_number!, customer: customer.name, currency }, null);
  return order.credit_approved_total == null ? {} : { credit_approved_total: null, credit_approved_by: null, credit_approved_at: null };
};
