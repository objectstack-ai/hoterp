import { defineAction } from '@objectstack/spec/ui';
import { MAY_ASK } from '../logic/money/open-items.js';
import { moneyOfCustomer, moneyOfSupplier } from '../logic/money/party-money.js';
import { refusals } from '../posting/refusals.js';

/**
 * On the page of a customer and of a supplier: docs/stages/03/design.md, *Screens*. Their bills, payments and open items are tabs there. What these come to is behind a button, because no block of a page
 * adds up amounts by their currency.
 */
const open = (whose: string) => ({
  label: 'What Is Open',
  icon: 'wallet',
  type: 'script' as const,
  order: 10,
  locations: ['record' as const],
  description: `What is open and overdue, deposits, and the last payments of this ${whose}.`,
  resultDialog: {
    title: 'What Is Open',
    description: 'As of today, each currency for itself. Deposits and money that no bill has used yet are below zero.',
    acknowledge: 'Close',
    fields: [
      {
        path: 'currencies', label: 'Open', format: 'table' as const,
        columns: [
          { path: 'currency', label: 'Currency' }, { path: 'open', label: 'Open' }, { path: 'overdue', label: 'Of It Overdue' }, { path: 'deposits', label: 'Deposits' }, { path: 'not_used', label: 'Not Used Yet' },
          { path: 'together', label: 'Together' },
        ],
      },
      {
        path: 'payments', label: 'Last Payments', format: 'table' as const,
        columns: [{ path: 'date', label: 'Date' }, { path: 'amount', label: 'Amount' }, { path: 'currency', label: 'Currency' }, { path: 'payment', label: 'Payment' }, { path: 'reference', label: 'Reference' }],
      },
    ],
  },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'COMPANY_CURRENCY_MISSING'),
  capabilities: ['api.read' as const],
  timeoutMs: 30_000,
});
export const CustomerMoney = defineAction({ ...open('customer'), name: 'erp_customer_open', objectName: 'erp_customer', requiredPermissions: [MAY_ASK.sales], handler: moneyOfCustomer });
export const SupplierMoney = defineAction({ ...open('supplier'), name: 'erp_supplier_open', objectName: 'erp_supplier', requiredPermissions: [MAY_ASK.purchase], handler: moneyOfSupplier });

/** Opens the list where Match is, with this one's open items only. ⛔ It matches nothing by itself: all of them together would use up a deposit that is for an order. */
const toMatch = { label: 'Match', icon: 'link', type: 'url' as const, order: 30, locations: ['record' as const], requiredPermissions: ['erp_enter_money'] };
export const CustomerToMatch = defineAction({
  ...toMatch, name: 'erp_customer_to_match', objectName: 'erp_customer', target: '/apps/erp_app/erp_receivable/view/open?filter[customer]=${ctx.recordId}',
  description: 'Opens what is open for this customer. Tick what belongs together and press Match.',
});
export const SupplierToMatch = defineAction({
  ...toMatch, name: 'erp_supplier_to_match', objectName: 'erp_supplier', target: '/apps/erp_app/erp_payable/view/open?filter[supplier]=${ctx.recordId}',
  description: 'Opens what is open for this supplier. Tick what belongs together and press Match.',
});
