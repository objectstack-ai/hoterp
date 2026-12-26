import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { fromCoins } from '../amounts.js';
import { rowsOf, type Row } from '../context.js';
import { dayOf, dayText } from '../days.js';
import { refuseUnseen } from '../pressed.js';
import { compare } from '../records.js';
import { inWords } from './amounts.js';
import { companyCurrency } from './currency.js';
import { daysOverdue, OPEN_ITEMS, openOn, refuseReader, steady, type MoneySide } from './open-items.js';

const PAYMENTS = { sales: 'erp_customer_payment', purchase: 'erp_supplier_payment' } as const;
const SUMS = ['open', 'overdue', 'deposits', 'not_used', 'together'] as const;

/**
 * *What Is Open* on a customer and a supplier: docs/stages/03/design.md, *Screens*. One row for each currency, because currencies are never added up (rule 83), and the five newest payments that are in
 * force. *Together* is the total that *Ageing* has for them.
 *
 * `open` is what is owed the usual way: bills, and money that was paid back or came back. `deposits` and `not_used` are below zero, and so is a credit in `not_used`.
 */
const partyMoney = (side: MoneySide) => async (_input: object, ctx: ActionContext<'erp_customer' | 'erp_supplier', unknown>) => {
  refuseUnseen(ctx);
  refuseReader(ctx, side);
  const { party: field } = OPEN_ITEMS[side];
  const party = (await rowsOf(ctx, `erp_${field}`).findOne({ where: { id: ctx.recordId } })) as AppRecord<'erp_customer'> | null;
  if (!party) throw { code: 'DOCUMENT_NOT_FOUND' };
  const today = dayOf(ctx, new Date());
  const usual = party.currency || (await companyCurrency(ctx));
  const theirs = { [field]: party.id };
  const nothing = () => Object.fromEntries(SUMS.map((sum) => [sum, 0n])) as Record<(typeof SUMS)[number], bigint>;
  const sums = await steady(ctx, side, { [OPEN_ITEMS[side].link]: theirs }, async () => {
    // Where nothing is open, the row of their own currency says so.
    const found = new Map([[usual, nothing()]]);
    await openOn(ctx, side, today, theirs, (some) => {
      for (const { item, coins } of some) {
        if (!found.has(item.currency)) found.set(item.currency, nothing());
        const row = found.get(item.currency)!;
        row[coins > 0n ? 'open' : item.kind === 'deposit' ? 'deposits' : 'not_used'] += coins;
        if (coins > 0n && daysOverdue(dayText(item.due_date || item.item_date), today) > 0) row.overdue += coins;
        row.together += coins;
      }
    });
    return found;
  });
  const payments = (await rowsOf(ctx, PAYMENTS[side]).find({
    where: { ...theirs, status: 'posted' }, fields: ['payment_number', 'payment_date', 'kind', 'amount', 'currency', 'reference'],
    orderBy: [{ field: 'payment_date', order: 'desc' }, { field: 'payment_number', order: 'desc' }], limit: 5,
  })) as Row[];
  const usualWay = side === 'sales' ? 'received' : 'paid';
  return {
    currencies: [...sums].sort(([a], [b]) => compare(a, b)).map(([currency, coins]) => ({
      currency, ...Object.fromEntries(SUMS.map((sum) => [sum, inWords(fromCoins(coins[sum], currency), currency)])),
    })),
    // Money that went the other way stands below zero.
    payments: payments.map(({ payment_number, payment_date, kind, amount, currency, reference }) => ({
      payment: payment_number, date: dayText(payment_date), amount: inWords(kind === usualWay ? Number(amount) : -Number(amount), currency), currency, reference,
    })),
  };
};
export const moneyOfCustomer = partyMoney('sales');
export const moneyOfSupplier = partyMoney('purchase');
