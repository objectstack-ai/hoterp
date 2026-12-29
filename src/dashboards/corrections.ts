import type { Dashboard } from '@objectstack/spec/ui';

const TITLES = {
  movements: 'Corrected Movements Not Posted', receipts: 'Corrected Receipts Not Posted', deliveries: 'Corrected Deliveries Not Posted', material_issues: 'Corrected Issues Not Posted',
  sales_bills: 'Corrected Bills to Customers Not Posted', purchase_bills: "Corrected Suppliers' Bills Not Posted", customer_payments: 'Corrected Payments Received Not Posted',
  supplier_payments: 'Corrected Payments Made Not Posted',
};
/**
 * Rule 410 of docs/stages/07/design.md: documents that *Correct* took back and whose draft waits. Until it is posted, its goods or its money are missing in the books. A click lists what the view
 * *Corrections Not Posted* lists. One row of four, by the measure of the dataset that each counts with. Who may not read a document does not get its number.
 */
export const correctionsNotPosted = (y: number, datasets: { [Measure in keyof typeof TITLES]?: string }): NonNullable<Dashboard['widgets']> =>
  (Object.keys(datasets) as (keyof typeof TITLES)[]).map((measure, i) => ({
    id: `corrected_${measure}`, type: 'metric' as const, title: TITLES[measure], dataset: datasets[measure]!, values: [measure], filter: { status: 'draft', corrects: { $ne: null } },
    colorVariant: 'warning' as const, layout: { x: i * 3, y, w: 3, h: 2 },
  }));
