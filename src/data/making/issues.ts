import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { MaterialIssueLine } from '../../objects/material-issue-line.object.js';
import { MaterialIssue } from '../../objects/material-issue.object.js';

// Three draft issues for the workshop of Maple Lane Furniture, to try posting on: one as *Issue* makes it, still without batches, one with a batch on every line,
// and one for something that went wrong. All of them can be posted as the demo company is loaded: test/making/issues/demo.test.ts. As with the other drafts, their
// number is given when they are saved, and the line hook numbers the lines in the order they are written here.
const env: Seed['env'] = ['dev'];
/** A material of a demo order by its line number: ./work-orders.ts. */
const material = (order: string, line: number) => `demo-work-order-${order}-material-${line}`;

const issues = defineSeed(MaterialIssue, {
  env,
  externalId: 'id',
  records: [
    { id: 'demo-issue-library', kind: 'issue', work_order: 'demo-work-order-library', warehouse: 'WORKSHOP', issue_date: cel`today()`, note: 'Glue first, the oil by noon.' },
    { id: 'demo-issue-late', kind: 'issue', work_order: 'demo-work-order-late', warehouse: 'WORKSHOP', issue_date: cel`today()`, note: 'What is left of the old oil goes first.' },
    { id: 'demo-issue-tops', kind: 'issue', work_order: 'demo-work-order-tops', warehouse: 'WORKSHOP', issue_date: cel`today()`, note: 'One edge came loose and is glued again.' },
  ],
});

const lines = defineSeed(MaterialIssueLine, {
  env,
  externalId: ['material_issue', 'item'],
  records: [
    { material_issue: 'demo-issue-library', material: material('library', 4), item: 'GLU-WOOD', quantity: 1.2, unit: 'KGM' },
    { material_issue: 'demo-issue-library', material: material('library', 5), item: 'OIL-NAT', quantity: 1.6, unit: 'LTR' },
    { material_issue: 'demo-issue-late', material: material('late', 4), item: 'GLU-CONT', batch: 'CA-77', quantity: 0.65, unit: 'KGM' },
    { material_issue: 'demo-issue-late', material: material('late', 5), item: 'OIL-WHT', batch: 'HW-3310', quantity: 0.8, unit: 'LTR' },
    { material_issue: 'demo-issue-tops', item: 'EDG-OAK-22', quantity: 2.7, unit: 'MTR' },
    { material_issue: 'demo-issue-tops', item: 'GLU-WOOD', batch: 'WG-215', quantity: 0.4, unit: 'KGM' },
  ],
});

/** Draft issues of materials, to try posting on. Posted ones move stock, so they come with what makes the demo company whole: ./company.ts. */
export const materialIssues: Seed[] = [issues, lines];
