/**
 * The tiles of the plan and of outside work on the overviews of Purchasing and of Production: docs/stages/05/design.md, *Screens*. ⛔ Not on the *Stock Overview*, for the reason
 * that production.dashboard.ts gives. Who may not read the plan does not get its tiles.
 */
type At = { x: number; y: number; w: number; h: number };
const metric = { type: 'metric' as const };

/** Something is on order and was expected before today. */
export const lateOutsideWork = (layout: At) => ({
  ...metric, id: 'outside_work_late', title: 'Late Outside Work', dataset: 'erp_work_order_operation', values: ['operations'],
  filter: { on_order_quantity: { $gt: 0 }, expected_on: { $lt: '{today}' } }, colorVariant: 'danger' as const, layout,
});

/** Suggestions of one kind, open ones only: what should be ordered or started by today, and what will be late whatever is done. */
export const suggestionsOf = (kind: 'order' | 'make', at: [by_today: At, late: At]) => {
  const to = kind === 'order' ? { today: 'Suggestions to Order by Today', late: 'Late Suggestions to Order' } : { today: 'Suggestions to Start by Today', late: 'Late Suggestions to Make' };
  const open = { kind, status: 'open' };
  return [
    { ...metric, id: `suggestions_to_${kind}_today`, title: to.today, dataset: 'erp_suggestion', values: ['suggestions'], filter: { ...open, start_on: { $lte: '{today}' } }, layout: at[0] },
    {
      ...metric, id: `suggestions_to_${kind}_late`, title: to.late, dataset: 'erp_suggestion', values: ['suggestions'],
      filter: { ...open, late_by: { $gt: 0 } }, colorVariant: 'danger' as const, layout: at[1],
    },
  ];
};

/** Whether the plan can still be followed. A run that failed counts until the plan itself is too old. */
export const stateOfPlan = (at: [old: At, failed: At]) => [
  { ...metric, id: 'plan_old', title: 'Plan Older Than Two Days', dataset: 'erp_plan', values: ['plans'], filter: { calculated_at: { $lt: '{2_days_ago}' } }, colorVariant: 'warning' as const, layout: at[0] },
  {
    ...metric, id: 'planning_failed', title: 'Failed Planning Runs, Last Two Days', dataset: 'erp_planning_run', values: ['runs'],
    filter: { status: 'failed', asked_at: { $gte: '{2_days_ago}' } }, colorVariant: 'danger' as const, layout: at[1],
  },
];
