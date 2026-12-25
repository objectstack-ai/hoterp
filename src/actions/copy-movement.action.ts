import { defineAction } from '@objectstack/spec/ui';
import { copyMovement } from '../logic/stock/copy-movement.js';
import { refusals } from '../posting/refusals.js';

export const CopyMovement = defineAction({
  name: 'erp_copy_movement',
  label: 'Copy',
  objectName: 'erp_stock_movement',
  icon: 'copy',
  type: 'script',
  order: 10,
  locations: ['record'],
  requiredPermissions: ['erp_enter_stock'],
  description: 'Makes a new draft with the same lines, dated today.',
  successMessage: '{{ result.movement_number }} is a new draft with the same lines.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_stock_movement/record/${result.id}' },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED'),
  handler: copyMovement,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
