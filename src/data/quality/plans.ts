import { defineSeed, type Seed } from '@objectstack/spec/data';
import { InspectionPlanCheck } from '../../objects/inspection-plan-check.object.js';
import { InspectionPlan } from '../../objects/inspection-plan.object.js';

// What Maple Lane Furniture looks at when goods come, and after the first operation of its big desk tops (../making/bills.ts). Which items are inspected stands with the items (master-data.ts), so these are loaded before them, and which supplier
// is trusted with what it sells (orders/prices.ts). The caliper is one of the devices of maintenance/plans.ts and is calibrated once a year. Each plan has a name of
// its own here, so that its checks can name it by that alone.
const env: Seed['env'] = ['dev'];
const responsible = 'Ingrid Solberg';

const PANELS = 'Panels, Surface and Thickness';
/** Of the operation *Cut and edge* of a top. What was made by it: ./workshop.ts. */
export const TOPS = 'Desk Tops, After Sawing';
export const inspectionPlans: Seed[] = [
  defineSeed(InspectionPlan, {
    env,
    externalId: 'name',
    records: [
      { name: PANELS, responsible, look_at_percent: 10, look_at_least: 5, instructions: 'Take them from different places in the stack, not only from the top.' },
      { name: 'Glue, Before It Is Used', responsible, look_at_percent: 100, look_at_least: 0, instructions: 'Is the seal of every container whole, and is the date on it the one of the batch?' },
      { name: 'Returned Furniture', responsible, look_at_percent: 100, look_at_least: 0 },
      { name: TOPS, responsible, look_at_percent: 100, look_at_least: 0, instructions: 'Before the glue. A top that is too short cannot be saved later.' },
    ],
  }),
  defineSeed(InspectionPlanCheck, {
    env,
    externalId: ['inspection_plan', 'position'],
    records: [
      { inspection_plan: PANELS, position: 1, what: 'Surface', kind: 'yes_or_no', how_to: 'Hold the panel against the light. Scratches, dents and stains that cannot be sanded out are not OK.' },
      {
        inspection_plan: PANELS, position: 2, what: 'Thickness', kind: 'measured', unit: 'mm', lowest: 17.8, highest: 18.2, pieces: 3, device_needed: true,
        how_to: 'Measure with the caliper in the middle of a long edge.',
      },
      { inspection_plan: 'Returned Furniture', position: 1, what: 'Surface', kind: 'yes_or_no' },
      { inspection_plan: 'Returned Furniture', position: 2, what: 'Legs and joints are firm', kind: 'yes_or_no' },
      { inspection_plan: 'Returned Furniture', position: 3, what: 'All fittings are there', kind: 'yes_or_no' },
      { inspection_plan: TOPS, position: 1, what: 'Length', kind: 'measured', unit: 'mm', lowest: 1799, highest: 1801, pieces: 1, how_to: 'Along the front edge, with the steel tape.' },
      { inspection_plan: TOPS, position: 2, what: 'Corners are square', kind: 'yes_or_no', how_to: 'Hold the big square against each corner.' },
      { inspection_plan: TOPS, position: 3, what: 'Edges are whole', kind: 'yes_or_no' },
    ],
  }),
];
