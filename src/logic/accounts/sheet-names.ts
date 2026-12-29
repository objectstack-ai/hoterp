/** The spreadsheets of an export, in the order they are written and listed: rules 91 and 92 of docs/stages/03/design.md. */
export const EXPORT_SHEETS = ['customers', 'suppliers', 'sales_bills', 'sales_bill_lines', 'sales_bill_taxes', 'purchase_bills', 'purchase_bill_lines', 'purchase_bill_taxes', 'customer_payments', 'supplier_payments', 'matches', 'cost_journal', 'quickbooks_invoices', 'quickbooks_by_hand'] as const;
export type ExportSheet = (typeof EXPORT_SHEETS)[number];

/** How long these may be in a row. On a customer or a supplier they have no limit, so what is longer is cut. */
export const LONGEST = { phone: 255, email: 255, address: 4000 };
/** This one has rows of its own. */
export const INVOICES = 'quickbooks_invoices';
