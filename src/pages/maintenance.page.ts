import { definePage } from '@objectstack/spec/ui';
import { linesToRead } from './lines.js';

/** The titles of the two lists of lines, here and on the job sheet. */
export const STEPS = { en: 'Steps', 'zh-Hans': '步骤' };
export const PARTS = { en: 'Parts', 'zh-Hans': '备件' };

const linesOf = (record: 'job' | 'plan', lines: 'step' | 'part', columns: string[]) =>
  linesToRead({
    objectName: `erp_maintenance_${record}_${lines}`,
    relationshipField: `maintenance_${record}`,
    columns: ['line_number', ...columns],
    title: lines === 'step' ? STEPS : PARTS,
    sortedBy: 'position', // the number of the line is a formula
  });

/**
 * The page of a job or a plan is the platform's, except that Edit opens a form over it: see `linesToRead`. So nobody presses Finish while a result, or Make Job Now
 * while a step, is on the screen and not saved.
 */
const maintenancePage = (record: 'job' | 'plan', label: string, groups: { first: string[]; last: string[] }, columns: { step: string[]; part: string[] }) => {
  const details = (group: string) => ({ type: 'record:details' as const, properties: { sections: [{ group }] } });
  return definePage({
    name: `erp_maintenance_${record}`,
    label,
    type: 'record',
    object: `erp_maintenance_${record}`,
    kind: 'slotted',
    isDefault: true,
    slots: { details: [...groups.first.map(details), linesOf(record, 'step', columns.step), linesOf(record, 'part', columns.part), ...groups.last.map(details)] },
  });
};

export const MaintenanceJobPage = maintenancePage(
  'job', 'Maintenance Job', { first: ['job'], last: ['work', 'origin'] }, { step: ['what', 'result', 'note', 'repair'], part: ['item', 'quantity', 'unit', 'movement_line'] },
);
export const MaintenancePlanPage = maintenancePage('plan', 'Maintenance Plan', { first: ['plan', 'due'], last: [] }, { step: ['what'], part: ['item', 'quantity', 'unit'] });
