import { defineMapping } from '@objectstack/spec/data';
import { same } from './prices.mapping.js';

const MONEY: [source: string, target: string][] = [['Kind', 'kind'], ['Bill Date', 'bill_date'], ['Due Date', 'due_date'], ['Currency', 'currency'], ['Opening Amount', 'opening_amount'], ['Note', 'note']];
/** The number is saved in capitals, and compared so. What the hook of the bill refuses goes by the two hidden fields that only a row sets. */
const numbered = (source: string, target: string) => ({ source, target, transform: 'uppercase' as const });
const marked = [{ source: 'Bill Date', target: 'spreadsheet_date' }, { source: 'Kind', target: 'from_spreadsheet', transform: 'constant' as const, params: { value: true } }];

/**
 * What customers owe on the day of the change-over (rule 60 of docs/stages/03/design.md), one row for each open bill of the old system. It has the columns of the template in the manual
 * (src/docs/erp_money_billing.md): keep the two the same. An opening bill whose number is there already is changed as long as it is a draft, so that a corrected spreadsheet can be imported again.
 * A row without a reference is refused, or it would be added once more each time, and so is one of another kind.
 */
export const OpeningSalesBillMapping = defineMapping({
  name: 'erp_sales_bill_spreadsheet',
  label: 'Opening bills to customers from a spreadsheet',
  targetObject: 'erp_sales_bill',
  mode: 'upsert',
  upsertKey: ['customer', 'reference', 'kind'],
  fieldMapping: [...same(['Customer', 'customer'], ...MONEY), numbered('Reference', 'reference'), ...marked],
});

/** What we owe suppliers on that day, in the same way (src/docs/erp_money_suppliers.md). */
export const OpeningPurchaseBillMapping = defineMapping({
  name: 'erp_purchase_bill_spreadsheet',
  label: 'Opening bills from suppliers from a spreadsheet',
  targetObject: 'erp_purchase_bill',
  mode: 'upsert',
  upsertKey: ['supplier', 'supplier_bill_number', 'kind'],
  fieldMapping: [...same(['Supplier', 'supplier'], ...MONEY), numbered('Their Bill Number', 'supplier_bill_number'), ...marked],
});
