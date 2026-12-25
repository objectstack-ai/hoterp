import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { sending } from './material-issues.action.js';

/** Rule 274 of docs/stages/05/design.md, on an outside operation. */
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
  successMessage: 'Draft issues are made: {{ result.issues }}. Post them when the goods leave.',
  outcomeMessages: {
    partly: 'Draft issues are made: {{ result.issues }}. This much is not in the stock, is reserved, or is on other drafts: {{ result.missing }}.',
    partly_and_aside:
      'Draft issues are made: {{ result.issues }}. This much is missing: {{ result.missing }}. Not usable now, because it waits for inspection, is held or is of a blocked batch: {{ result.aside }}.',
  },
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_material_issue/record/${result.id}' },
  ...sending(),
});
