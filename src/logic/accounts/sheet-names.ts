/** The spreadsheets of an export, in the order they are written and listed: rules 91 and 92 of docs/stages/03/design.md. */
export const EXPORT_SHEETS = [
  { value: 'customers', label: 'Customers' },
  { value: 'suppliers', label: 'Suppliers' },
  { value: 'sales_bills', label: 'Bills to Customers' },
  { value: 'sales_bill_lines', label: 'Lines of Bills to Customers' },
  { value: 'sales_bill_taxes', label: 'Tax on Bills to Customers' },
  { value: 'purchase_bills', label: "Suppliers' Bills" },
  { value: 'purchase_bill_lines', label: "Lines of Suppliers' Bills" },
  { value: 'purchase_bill_taxes', label: "Tax on Suppliers' Bills" },
  { value: 'customer_payments', label: 'Payments Received' },
  { value: 'supplier_payments', label: 'Payments Made' },
  { value: 'matches', label: 'Matches and Write-Offs' },
  { value: 'cost_journal', label: 'Cost Journal' },
  { value: 'quickbooks_invoices', label: 'Invoices for QuickBooks Online' },
  { value: 'quickbooks_by_hand', label: 'By Hand in QuickBooks Online' },
] as const;
export type ExportSheet = (typeof EXPORT_SHEETS)[number]['value'];

/** How long these may be in a row. On a customer or a supplier they have no limit, so what is longer is cut. */
export const LONGEST = { phone: 255, email: 255, address: 4000 };
