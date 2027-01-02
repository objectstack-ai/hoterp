import type { Role } from '../fixtures/stock-company';

const ACCOUNTS: Role[] = ['accounts', 'accountsManager'];
const MANAGER: Role[] = ['accountsManager'];

/**
 * Who may press which button of bills and payments: the table *Who may do what* of docs/stages/03/design.md. The object it is on, and the state in which the test presses it. What a rule adds,
 * such as the reasons and kinds that only the accounts manager posts, is tested with the rule.
 */
export const PRESSED: Record<string, { on: string; status?: 'draft' | 'posted' | 'confirmed'; may: Role[] }> = {
  // Card 3
  erp_bill_sales_orders: { on: 'erp_sales_order', status: 'confirmed', may: ACCOUNTS },
  erp_bill_sales_lines: { on: 'erp_sales_order_line', status: 'confirmed', may: ACCOUNTS },
  erp_bill_sold_goods: { on: 'erp_stock_movement', status: 'posted', may: ACCOUNTS },
  erp_bill_sold_lines: { on: 'erp_stock_movement_line', status: 'posted', may: ACCOUNTS },
  erp_settle_sales_lines: { on: 'erp_sales_order_line', status: 'confirmed', may: MANAGER },
  erp_settle_sold_lines: { on: 'erp_stock_movement_line', status: 'posted', may: MANAGER },
  erp_post_sales_bill: { on: 'erp_sales_bill', status: 'draft', may: ACCOUNTS },
  erp_reverse_sales_bill: { on: 'erp_sales_bill', status: 'posted', may: MANAGER },
  erp_correct_sales_bill: { on: 'erp_sales_bill', status: 'posted', may: MANAGER },
  erp_change_sales_bill_due_date: { on: 'erp_sales_bill', status: 'posted', may: ACCOUNTS },
  // Card 4
  erp_credit_sales_orders: { on: 'erp_sales_order', status: 'confirmed', may: ACCOUNTS },
  erp_credit_sales_bill: { on: 'erp_sales_bill', status: 'posted', may: ACCOUNTS },
  erp_credit_sales_lines: { on: 'erp_sales_order_line', status: 'confirmed', may: ACCOUNTS },
  // Card 5
  erp_post_customer_payment: { on: 'erp_customer_payment', status: 'draft', may: ACCOUNTS },
  erp_post_supplier_payment: { on: 'erp_supplier_payment', status: 'draft', may: ACCOUNTS },
  erp_reverse_customer_payment: { on: 'erp_customer_payment', status: 'posted', may: MANAGER },
  erp_correct_customer_payment: { on: 'erp_customer_payment', status: 'posted', may: MANAGER },
  erp_reverse_supplier_payment: { on: 'erp_supplier_payment', status: 'posted', may: MANAGER },
  erp_correct_supplier_payment: { on: 'erp_supplier_payment', status: 'posted', may: MANAGER },
  erp_propose_receivables: { on: 'erp_customer_payment', status: 'draft', may: ACCOUNTS },
  erp_propose_payables: { on: 'erp_supplier_payment', status: 'draft', may: ACCOUNTS },
  erp_match_receivables: { on: 'erp_receivable', may: ACCOUNTS },
  erp_match_payables: { on: 'erp_payable', may: ACCOUNTS },
  erp_write_off_receivables: { on: 'erp_receivable', may: ACCOUNTS },
  erp_write_off_payables: { on: 'erp_payable', may: ACCOUNTS },
  erp_undo_receivable_entry: { on: 'erp_receivable_entry', may: ACCOUNTS },
  erp_undo_payable_entry: { on: 'erp_payable_entry', may: ACCOUNTS },
  // Card 6
  erp_bill_purchase_orders: { on: 'erp_purchase_order', status: 'confirmed', may: ACCOUNTS },
  erp_bill_purchase_lines: { on: 'erp_purchase_order_line', status: 'confirmed', may: ACCOUNTS },
  erp_bill_receipts: { on: 'erp_purchase_receipt', status: 'posted', may: ACCOUNTS },
  erp_bill_bought_goods: { on: 'erp_stock_movement', status: 'posted', may: ACCOUNTS },
  erp_bill_bought_lines: { on: 'erp_stock_movement_line', status: 'posted', may: ACCOUNTS },
  erp_settle_purchase_lines: { on: 'erp_purchase_order_line', status: 'confirmed', may: MANAGER },
  erp_settle_bought_lines: { on: 'erp_stock_movement_line', status: 'posted', may: MANAGER },
  erp_credit_purchase_orders: { on: 'erp_purchase_order', status: 'confirmed', may: ACCOUNTS },
  erp_credit_purchase_lines: { on: 'erp_purchase_order_line', status: 'confirmed', may: ACCOUNTS },
  erp_credit_bought_lines: { on: 'erp_stock_movement_line', status: 'posted', may: ACCOUNTS },
  erp_credit_purchase_bill: { on: 'erp_purchase_bill', status: 'posted', may: ACCOUNTS },
  erp_post_purchase_bill: { on: 'erp_purchase_bill', status: 'draft', may: ACCOUNTS },
  erp_reverse_purchase_bill: { on: 'erp_purchase_bill', status: 'posted', may: MANAGER },
  erp_correct_purchase_bill: { on: 'erp_purchase_bill', status: 'posted', may: MANAGER },
  erp_accept_difference: { on: 'erp_purchase_bill', status: 'draft', may: ['purchasing', 'accountsManager'] },
  erp_change_purchase_bill_due_date: { on: 'erp_purchase_bill', status: 'posted', may: ACCOUNTS },
  erp_pay_purchase_bill: { on: 'erp_purchase_bill', status: 'posted', may: ACCOUNTS },
  erp_receive_for_sales_bill: { on: 'erp_sales_bill', status: 'posted', may: ACCOUNTS },
  erp_pay_payables: { on: 'erp_payable', may: ACCOUNTS },
  // Card 7
  erp_approve_credit: { on: 'erp_sales_order', status: 'draft', may: MANAGER },
  erp_take_approval_back: { on: 'erp_sales_order', status: 'draft', may: MANAGER },
  erp_deliver_without_deposit: { on: 'erp_sales_order', status: 'confirmed', may: MANAGER },
  erp_ask_for_deposit_again: { on: 'erp_sales_order', status: 'confirmed', may: MANAGER },
  erp_customer_statement: { on: 'erp_customer', may: ['sales', ...ACCOUNTS] },
  erp_supplier_statement: { on: 'erp_supplier', may: ACCOUNTS },
  erp_print_statement: { on: 'erp_statement', may: ['sales', ...ACCOUNTS] },
  erp_ageing_of_receivables: { on: 'erp_receivable', may: ['sales', ...ACCOUNTS] },
  erp_ageing_of_payables: { on: 'erp_payable', may: ACCOUNTS },
  erp_credit_limits: { on: 'erp_customer', may: ['sales', ...ACCOUNTS] },
  // Card 8
  erp_customer_open: { on: 'erp_customer', may: ['sales', ...ACCOUNTS] },
  erp_supplier_open: { on: 'erp_supplier', may: ACCOUNTS },
  erp_customer_to_match: { on: 'erp_customer', may: ACCOUNTS },
  erp_supplier_to_match: { on: 'erp_supplier', may: ACCOUNTS },
  erp_print_sales_bill: { on: 'erp_sales_bill', status: 'posted', may: ['sales', ...ACCOUNTS] },
  erp_print_payment_receipt: { on: 'erp_customer_payment', status: 'posted', may: ['sales', ...ACCOUNTS] },
  // Rule 95
  erp_approve_customer_payment: { on: 'erp_customer_payment', status: 'draft', may: MANAGER },
  erp_take_customer_payment_approval_back: { on: 'erp_customer_payment', status: 'draft', may: MANAGER },
  erp_approve_supplier_payment: { on: 'erp_supplier_payment', status: 'draft', may: MANAGER },
  erp_take_supplier_payment_approval_back: { on: 'erp_supplier_payment', status: 'draft', may: MANAGER },
  erp_approve_purchase_bill: { on: 'erp_purchase_bill', status: 'draft', may: MANAGER },
  erp_take_purchase_bill_approval_back: { on: 'erp_purchase_bill', status: 'draft', may: MANAGER },
};
/** What is asked for in the dialog before the button does anything. */
export const ASKED: Record<string, Record<string, unknown>> = {
  erp_settle_sales_lines: { note: 'Billed before.' },
  erp_settle_sold_lines: { note: 'Billed before.' },
  erp_settle_purchase_lines: { note: 'Billed before.' },
  erp_settle_bought_lines: { note: 'Billed before.' },
  erp_change_sales_bill_due_date: { due_date: '2030-01-01' },
  erp_change_purchase_bill_due_date: { due_date: '2030-01-01' },
  erp_write_off_receivables: { reason: 'bank_charge' },
  erp_write_off_payables: { reason: 'bank_charge' },
};
