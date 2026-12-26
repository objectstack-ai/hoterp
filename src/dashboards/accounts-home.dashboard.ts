import type { Dashboard } from '@objectstack/spec/ui';
import { reservedOnHold } from './reserved-on-hold.js';

const tile = (x: number, y: number) => ({ x, y, w: 3, h: 2 });
const drafts = { status: 'draft' };
const overdue = { open_amount: { $gt: 0 }, due_date: { $lt: '{today}' } };

/**
 * Where Accounts begins: docs/stages/03/design.md, *Screens*. A click on a number lists exactly the records it counted, as on the overview of Sales. Card 8 of stage 3 owns this file; what is
 * about costs comes with part 3C.
 */
export const AccountsHome: Dashboard = {
  name: 'erp_accounts_home',
  label: 'Accounts Overview',
  description: 'What is to be billed, what is overdue, and which drafts wait.',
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
    reservedOnHold(4),
  ],
};
