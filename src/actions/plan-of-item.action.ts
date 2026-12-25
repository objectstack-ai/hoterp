import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** *Screens* of docs/stages/05/design.md: stock, needs, supplies and suggestions of an item by date, with the balance after each. ⛔ **Card 4 of stage 5 (#283) writes the body and its table.** */
export const PlanOfItem = defineAction({
  name: 'erp_plan_of_item',
  label: 'Plan',
  objectName: 'erp_item',
  icon: 'calendar-range',
  type: 'script',
  locations: ['record'],
  visible: P`has(record.planned_by) && record.planned_by == 'need'`,
  requiredPermissions: ['erp_see_plan'],
  description: 'Shows by date what is there, what is needed, what comes and what is suggested.',
  ...notBuiltYet(['erp_see_plan']),
});
