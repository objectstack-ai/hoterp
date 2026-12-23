import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { NOT_BUILT_YET, refusals } from '../posting/refusals.js';

export const LoadStock = defineAction({
  name: 'erp_load_stock',
  label: 'Load Stock',
  objectName: 'erp_stock_count',
  icon: 'list-plus',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_enter_stock'],
  visible: P`record.status == 'draft'`,
  description: 'Adds a line for everything on hand in the warehouse that is on no other draft count, up to 500 lines.',
  successMessage: 'The lines are loaded.',
  refusals: refusals('NOT_BUILT_YET', 'DOCUMENT_NOT_FOUND', 'ALREADY_POSTED', 'NOTHING_TO_LOAD', 'COUNT_IS_FULL', 'WAREHOUSE_INACTIVE'),
  body: { language: 'js', source: NOT_BUILT_YET, capabilities: ['api.read', 'api.write', 'api.transaction'], timeoutMs: 30_000 },
});
