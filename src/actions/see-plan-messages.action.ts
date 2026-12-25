import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';
import { TICKED_ROWS } from './ticked.js';

/** Rule 261 of docs/stages/05/design.md: a message that was seen is hidden until something of it changes, which the run finds out. ⛔ **Card 3 of stage 5 (#283) writes the body.** */
export const SeePlanMessages = defineAction({
  name: 'erp_see_plan_messages',
  label: 'Seen',
  objectName: 'erp_plan_message',
  icon: 'eye',
  type: 'script',
  ...TICKED_ROWS,
  visible: P`!has(record.seen_at) || record.seen_at == null`,
  requiredPermissions: ['erp_work_with_plan'],
  description: 'Hides these messages until something of them changes. Still a Draft comes back after seven days.',
  refreshAfter: true,
  ...notBuiltYet(['erp_work_with_plan'], 'ticked lines'),
});
