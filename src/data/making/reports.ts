import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { ProductionReport } from '../../objects/production-report.object.js';

// Two drafts at the orders of work-orders.ts: one to try Post on, which takes the panels and the edging of four desks, and one of somebody who has just started.
// Nothing here has been posted: what was made in the past comes with the story of the workshop, which the real actions write.
const by = { person: 'Marcus Reyes', created_by: 'Marcus Reyes', report_date: cel`today()` };
const at = (order: string, operation: number) => ({ work_order: `demo-work-order-${order}`, operation: `demo-work-order-${order}-op-${operation}` });

export const productionReports: Seed[] = [
  defineSeed(ProductionReport, {
    env: ['dev'],
    externalId: 'id',
    records: [
      { id: 'demo-report-desks', ...by, ...at('coworking', 10), good_quantity: 4, minutes: 85 },
      // The hook writes the key by which Start and Report find it.
      { id: 'demo-report-chairs', ...by, ...at('library', 20), started_at: cel`now() - duration("25m")` },
    ],
  }),
];
