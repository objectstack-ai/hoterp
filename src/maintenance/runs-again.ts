/**
 * Rule 170: what Finish and Cancel ask, whether the machine runs again. By its default it ends nothing, so a standstill that somebody else began after the dialog was
 * opened goes on.
 *
 * These are for a machine that stands still, but `visible` does not find the record of the dialog and shows the field (docs/stages/06-equipment/trials.md). So they are
 * always shown, and the body ignores them for a machine that runs. An action with a `preflight` that reads the record could hide them (objectstack-ai/objectstack#44049).
 */
export const runsAgain = [
  { name: 'runs_again', label: 'The Machine Runs Again', type: 'boolean' as const, defaultValue: false, helpText: 'Only for a machine that stands still. Without it, it goes on standing still.' },
  { name: 'runs_since', label: 'Runs Again Since', type: 'datetime' as const, helpText: 'Leave empty for now. Enter it when the work was done on an earlier day.' },
];
