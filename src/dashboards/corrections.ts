import type { Dashboard } from '@objectstack/spec/ui';

const TITLES = {
  movements: 'Movement Corrections', receipts: 'Receipt Corrections', deliveries: 'Delivery Corrections', material_issues: 'Issue Corrections',
  sales_bills: 'Bills to Customers Being Corrected', purchase_bills: "Suppliers' Bills Being Corrected", customer_payments: 'Payments Received Being Corrected',
  supplier_payments: 'Payments Made Being Corrected',
};
/**
 * Rule 410 of docs/stages/07/design.md: documents that *Correct* took back and whose draft waits. Until it is posted, its goods or its money are missing in the books. A click lists what the view
 * *Corrections Not Posted* lists. One row of four, by the measure of the dataset that each counts with. Who may not read a document does not get its number.
 * A `kpi` looks like a `metric`, but a phone shows it in its place, and every `metric` before all the rest.
 */
export const correctionsNotPosted = (y: number, datasets: { [Measure in keyof typeof TITLES]?: string }, type: 'metric' | 'kpi' = 'metric'): NonNullable<Dashboard['widgets']> =>
  (Object.keys(datasets) as (keyof typeof TITLES)[]).map((measure, i) => ({
    id: `corrected_${measure}`, type, title: TITLES[measure], dataset: datasets[measure]!, values: [measure], filter: { status: 'draft', corrects: { $ne: null } },
    colorVariant: 'warning' as const, layout: { x: i * 3, y, w: 3, h: 2 },
  }));
