import { P } from '@objectstack/spec';

/**
 * Rule 170: what Finish and Cancel ask while the machine stands still. Hidden otherwise, and then `runs_again` arrives as no: so a standstill that somebody else began
 * after the dialog was opened goes on.
 */
export const runsAgain = [
  {
    name: 'runs_again', label: 'The Machine Runs Again', type: 'boolean' as const, defaultValue: false,
    visible: P`record.machine_stands_still == true`, helpText: 'No leaves it standing still.',
  },
  {
    name: 'runs_since', label: 'Runs Again Since', type: 'datetime' as const,
    visible: P`record.machine_stands_still == true`, helpText: 'Leave empty for now. Enter it when the work was done on an earlier day.',
  },
];
