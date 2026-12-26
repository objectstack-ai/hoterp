import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { loadStock } from '../logic/stock/load-stock.js';
import { refusals } from '../posting/refusals.js';

export const LoadStock = defineAction({
  name: 'erp_load_stock',
  label: 'Load Stock',
  objectName: 'erp_stock_count',
  icon: 'list-plus',
  type: 'script',
  order: 3,
  locations: ['record'],
  requiredPermissions: ['erp_enter_stock'],
  visible: P`record.status == 'draft'`,
  description: 'Adds a line for everything on hand in the warehouse that is on no other draft count, up to 500 lines.',
  successMessage: 'The lines are loaded.',
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'DOCUMENT_BUSY', 'ALREADY_POSTED', 'NOTHING_TO_LOAD', 'COUNT_IS_FULL', 'WAREHOUSE_INACTIVE'),
  handler: loadStock,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
