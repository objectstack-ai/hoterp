/**
 * Rule 170: what Finish and Cancel ask, whether the machine runs again. By its default it ends nothing, so a standstill that somebody else began after the dialog was
 * opened goes on.
 *
 * PLATFORM-GAP: these are for a machine that stands still, but ObjectStack 19.0.0 cannot hide a field of a dialog by the record it was opened on: `visible` does
 * not find the record there and shows the field (docs/stages/06-equipment/trials.md). So they are always shown, and the body ignores them for a machine that
 * runs. From the version with objectstack-ai/objectstack#44049 on, a `preflight` that reads the record can hide them.
 */
export const runsAgain = [
  { name: 'runs_again', label: 'The Machine Runs Again', type: 'boolean' as const, defaultValue: false, helpText: 'Only for a machine that stands still. Without it, it goes on standing still.' },
  { name: 'runs_since', label: 'Runs Again Since', type: 'datetime' as const, helpText: 'Leave empty for now. Enter it when the work was done on an earlier day.' },
];
