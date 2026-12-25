import { UNITS } from './stock-company';

/** The plans of docs/stages/06-quality/examples.md, and which item is inspected by which. */
export const PLANS = {
  PLAN_PANEL: {
    name: 'PANEL', look_at_percent: 10, look_at_least: 5,
    checks: [{ what: 'Surface', kind: 'yes_or_no' }, { what: 'Thickness', kind: 'measured', unit: 'mm', lowest: 17.8, highest: 18.2, pieces: 3 }],
  },
  LOOK: { name: 'LOOK', look_at_percent: 100, checks: [] },
} as const;
export type PlanCode = keyof typeof PLANS;
/** In these examples PANEL has no batches. In those of stage 4 it has, so this is another item, which a test calls PANEL as the examples do. */
export const PANEL = { code: 'PANEL-18', name: 'Panel, 18 mm', base_unit: UNITS.piece, decimals: 0 };
export const INSPECTED: Record<string, { inspect_when_received?: PlanCode; inspect_when_returned?: PlanCode }> = {
  PANEL: { inspect_when_received: 'PLAN_PANEL' },
  OIL: { inspect_when_received: 'LOOK' },
  GLUE: { inspect_when_received: 'LOOK' },
  DESK: { inspect_when_returned: 'LOOK' },
};
/** Both supply PANEL, and what Quick Boards sends is received without inspection. */
export const BOARD_SUPPLIERS = { BOARDMILL: 'Board Mill', QUICKBOARDS: 'Quick Boards' };
/** Ana is responsible for both plans, and Ben keeps MAIN. */
export const PEOPLE = { Ana: 'qualityManager', Ben: 'clerk' } as const;
export type Person = keyof typeof PEOPLE;
