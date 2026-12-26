import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Rule 274 of docs/stages/05/design.md, on an outside operation. **Card 8 of stage 5 owns this file.** */
export const SendOutsideWork = defineAction({
  name: 'erp_send_outside_work',
  label: 'Send',
  objectName: 'erp_work_order_operation',
  icon: 'send',
  type: 'script',
  order: 3,
  locations: ['record', 'record_row'],
  requiredPermissions: ['erp_enter_issues'],
  visible: P`has(record.service) && record.service != null && record.released == true`,
  description: 'Makes draft issues of the materials that the supplier needs for {{ record.name }}, with the pieces that are ready to go.',
  refreshAfter: true,
  ...notBuiltYet(['erp_enter_issues']),
});
