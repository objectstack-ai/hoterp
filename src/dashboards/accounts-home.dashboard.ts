import type { Dashboard } from '@objectstack/spec/ui';
import { notClosed } from './not-closed.js';
import { correctionsNotPosted } from './corrections.js';
import { reservedOnHold } from './reserved-on-hold.js';

const tile = (x: number, y: number) => ({ x, y, w: 3, h: 2 });
const drafts = { status: 'draft' };
const toApprove = { status: 'draft', approval: 'needed' };
/**
 * Rule 67: a deposit on an order that is closed or cancelled, or has nothing left to deliver or bill. The lists *Deposits to Give Back* and *Deposits to Get Back* in src/views/open-items.view.ts have the
 * same condition.
 */
const depositLeft = {
  kind: 'deposit', open_amount: { $ne: 0 },
  $or: [{ 'order.status': { $in: ['closed', 'cancelled'] } }, { 'order.delivered': 'all', 'order.billed': 'all' }],
};
const overdue = { open_amount: { $gt: 0 }, due_date: { $lt: '{today}' } };

/**
 * Where Accounts begins: docs/stages/03/design.md, *Screens*. A click on a number lists exactly the records it counted, as on the overview of Sales.
 */
export const AccountsHome: Dashboard = {
  name: 'erp_accounts_home',
  label: 'Accounts Overview',
  description: 'What is to be billed, what is overdue, which drafts wait, which need an approval, which deposits are left over, which corrections are not posted, and where a cost needs a look.',
  columns: 12,
  widgets: [
    {
      id: 'sales_lines_to_bill', type: 'metric', title: 'Delivered Lines to Bill', dataset: 'erp_sales_order_line', values: ['sales_lines'],
      filter: { to_bill_quantity: { $gt: 0 } }, layout: tile(0, 0),
    },
    {
      id: 'receivables_overdue', type: 'metric', title: 'Overdue from Customers', dataset: 'erp_receivable', values: ['receivables'], filter: overdue, colorVariant: 'danger',
      layout: tile(3, 0),
    },
    {
      id: 'sales_bills_drafts', type: 'metric', title: 'Draft Bills to Customers', dataset: 'erp_sales_bill', values: ['sales_bills'], filter: drafts, layout: tile(6, 0),
    },
    {
      id: 'customer_payments_drafts', type: 'metric', title: 'Draft Payments Received', dataset: 'erp_customer_payment', values: ['customer_payments'], filter: drafts, layout: tile(9, 0),
    },
    {
      id: 'purchase_lines_to_bill', type: 'metric', title: 'Received Lines Not Billed', dataset: 'erp_purchase_order_line', values: ['purchase_lines'],
      filter: { to_bill_quantity: { $gt: 0 } }, layout: tile(0, 2),
    },
    {
      id: 'payables_overdue', type: 'metric', title: 'Overdue to Suppliers', dataset: 'erp_payable', values: ['payables'], filter: overdue, colorVariant: 'danger', layout: tile(3, 2),
    },
    {
      id: 'purchase_bills_drafts', type: 'metric', title: "Draft Suppliers' Bills", dataset: 'erp_purchase_bill', values: ['purchase_bills'], filter: drafts, layout: tile(6, 2),
    },
    {
      id: 'supplier_payments_drafts', type: 'metric', title: 'Draft Payments Made', dataset: 'erp_supplier_payment', values: ['supplier_payments'], filter: drafts, layout: tile(9, 2),
    },
    // Rule 95, as of the last save of each draft. Nothing is counted while Settings asks for no approval.
    {
      id: 'supplier_payments_to_approve', type: 'metric', title: 'Payments Made to Approve', dataset: 'erp_supplier_payment', values: ['supplier_payments'], filter: toApprove, colorVariant: 'warning',
      layout: { ...tile(0, 4), w: 4 },
    },
    {
      id: 'customer_payments_to_approve', type: 'metric', title: 'Payments Back to Customers to Approve', dataset: 'erp_customer_payment', values: ['customer_payments'], filter: toApprove,
      colorVariant: 'warning', layout: { ...tile(4, 4), w: 4 },
    },
    {
      id: 'purchase_bills_to_approve', type: 'metric', title: "Suppliers' Bills to Approve", dataset: 'erp_purchase_bill', values: ['purchase_bills'], filter: toApprove, colorVariant: 'warning',
      layout: { ...tile(8, 4), w: 4 },
    },
    {
      id: 'sold_lines_to_bill', type: 'metric', title: 'Sold Without an Order, to Bill', dataset: 'erp_goods_without_order', values: ['lines_without_order'],
      filter: { to_bill_quantity: { $gt: 0 }, customer: { $ne: null } }, layout: tile(0, 6),
    },
    {
      id: 'bought_lines_to_bill', type: 'metric', title: 'Bought Without an Order, Not Billed', dataset: 'erp_goods_without_order', values: ['lines_without_order'],
      filter: { to_bill_quantity: { $gt: 0 }, supplier: { $ne: null } }, layout: tile(3, 6),
    },
    {
      id: 'deposits_to_give_back', type: 'metric', title: 'Deposits to Give Back', dataset: 'erp_receivable', values: ['receivables'], filter: depositLeft, colorVariant: 'warning', layout: tile(6, 6),
    },
    {
      id: 'deposits_to_get_back', type: 'metric', title: 'Deposits to Get Back', dataset: 'erp_payable', values: ['payables'], filter: depositLeft, colorVariant: 'warning', layout: tile(9, 6),
    },
    {
      id: 'costs_missing', type: 'metric', title: 'Items with a Cost Missing', dataset: 'erp_item_cost', values: ['item_costs'], filter: { cost_missing: true }, colorVariant: 'warning', layout: tile(0, 8),
    },
    {
      id: 'added_to_gone', type: 'metric', title: 'Costs Added to Goods That Are Gone', dataset: 'erp_cost_entry_line', values: ['cost_lines'], filter: { goods_gone: true }, colorVariant: 'warning', layout: tile(3, 8),
    },
    {
      id: 'credited_short', type: 'metric', title: 'Credited Short by Suppliers', dataset: 'erp_purchase_bill_line', values: ['purchase_bill_lines'], filter: { credited_short: { $gt: 0 } }, colorVariant: 'warning',
      layout: tile(6, 8),
    },
    {
      id: 'differences_of_money', type: 'metric', title: 'Differences from the Ledger', dataset: 'erp_difference', values: ['differences'], filter: { status: 'open', whose: 'money' }, colorVariant: 'danger', layout: tile(9, 8),
    },
    ...correctionsNotPosted(10, { sales_bills: 'erp_sales_bill', purchase_bills: 'erp_purchase_bill', customer_payments: 'erp_customer_payment', supplier_payments: 'erp_supplier_payment' }),
    notClosed('accounts', { ...tile(0, 12), w: 6 }),
    reservedOnHold(14),
  ],
};
