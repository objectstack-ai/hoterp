import { defineView } from '@objectstack/spec';

/** Payment terms, tax rates, categories and money accounts. Card 2 of stage 3 owns this file. */
const master = (object: string, label: string, fields: string[]) => defineView({
  list: {
    label, type: 'grid', data: { provider: 'object', object }, sort: [{ field: 'name', order: 'asc' }], columns: fields.map((field, i) => ({ field, ...(i ? {} : { link: true }) })),
  },
});

export const PaymentTermsViews = master('erp_payment_terms', 'All Payment Terms', ['name', 'days', 'from_end_of_month']);
export const TaxRateViews = master('erp_tax_rate', 'All Tax Rates', ['name', 'percentage', 'counts_as_cost', 'accounting_code', 'active']);
export const BillCategoryViews = master('erp_bill_category', 'All Bill Categories', ['name', 'account', 'active']);
export const MoneyAccountViews = master('erp_money_account', 'All Money Accounts', ['name', 'kind', 'currency', 'account', 'active']);
