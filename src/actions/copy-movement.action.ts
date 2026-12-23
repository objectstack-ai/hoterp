import { defineAction } from '@objectstack/spec/ui';
import { NOT_BUILT_YET, refusals } from '../posting/refusals.js';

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
  successMessage: 'The copy is a new draft.',
  refusals: refusals('NOT_BUILT_YET', 'DOCUMENT_NOT_FOUND'),
  body: { language: 'js', source: NOT_BUILT_YET, capabilities: ['api.read', 'api.write', 'api.transaction'], timeoutMs: 30_000 },
});
