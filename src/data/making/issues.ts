import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { MaterialIssueLine } from '../../objects/material-issue-line.object.js';
import { MaterialIssue } from '../../objects/material-issue.object.js';

// Three draft issues for the workshop of Maple Lane Furniture, to try posting on: one as *Issue* makes it, still without batches, one with a batch on every line,
// and one for something that went wrong. And a return, for the order of the past that waits (./company.ts). None takes wood glue: all of it is reserved for an order of a customer (../orders/reserving.ts). All of them can be posted as the demo company is loaded: test/making/issues/demo.test.ts. As with the other drafts, their
// number is given when they are saved, and the line hook numbers the lines in the order they are written here.
const env: Seed['env'] = ['dev'];
/** A material of a demo order by its line number: ./work-orders.ts. */
const material = (order: string, line: number) => `demo-work-order-${order}-material-${line}`;

const issues = defineSeed(MaterialIssue, {
  env,
  externalId: 'id',
  records: [
    { id: 'demo-issue-library', kind: 'issue', work_order: 'demo-work-order-library', warehouse: 'WORKSHOP', issue_date: cel`today()`, note: 'The glue follows with the next drum.' },
    { id: 'demo-issue-late', kind: 'issue', work_order: 'demo-work-order-late', warehouse: 'WORKSHOP', issue_date: cel`today()`, note: 'What is left of the old oil goes first.' },
    { id: 'demo-issue-tops', kind: 'issue', work_order: 'demo-work-order-tops', warehouse: 'WORKSHOP', issue_date: cel`today()`, note: 'One edge came loose and is glued again.' },
    { id: 'demo-return-waiting', kind: 'return', work_order: 'maple_lane_wo_000005', warehouse: 'WORKSHOP', issue_date: cel`today()`, note: 'The can goes back until the customer has decided.' },
  ],
});

const lines = defineSeed(MaterialIssueLine, {
  env,
  externalId: ['material_issue', 'item'],
  records: [
    { material_issue: 'demo-issue-library', material: material('library', 5), item: 'OIL-NAT', quantity: 1.6, unit: 'LTR' },
    { material_issue: 'demo-issue-late', material: material('late', 4), item: 'GLU-CONT', batch: 'CA-77', quantity: 0.65, unit: 'KGM' },
    { material_issue: 'demo-issue-late', material: material('late', 5), item: 'OIL-WHT', batch: 'HW-3310', quantity: 0.8, unit: 'LTR' },
    { material_issue: 'demo-issue-tops', item: 'EDG-OAK-22', quantity: 2.7, unit: 'MTR' },
    { material_issue: 'demo-issue-tops', item: 'GLU-CONT', batch: 'CA-77', quantity: 0.4, unit: 'KGM' },
    { material_issue: 'demo-return-waiting', material: 'maple_lane_wo_000005_5', item: 'OIL-NAT', batch: 'HN-4471', quantity: 0.3, unit: 'LTR' },
  ],
});

/** Draft issues of materials and a draft return, to try posting on. Posted ones move stock, so they come with the rest of the past: ./company.ts. */
export const materialIssues: Seed[] = [issues, lines];
