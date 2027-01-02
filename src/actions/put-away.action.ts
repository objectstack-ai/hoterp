import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { putAway } from '../logic/shelves/put-away.js';
import { refusals } from '../posting/refusals.js';
import { TICKED_ROWS } from './ticked.js';

/** Rule 386 of docs/stages/07/design.md. Runs once for all ticked rows of *Not on a Shelf*, whose view names it (`bulkActionDefs`). */
export const PutAway = defineAction({
  name: 'erp_put_away',
  label: 'Put Away',
  objectName: 'erp_stock_balance',
  icon: 'archive',
  type: 'script',
  ...TICKED_ROWS,
  requiredPermissions: ['erp_enter_stock'],
  visible: P`record.shelf == null && record.warehouse_has_shelves == true`,
  description: 'Makes a draft transfer to the usual shelves, of what neither waits for inspection nor is held. Give the other lines a shelf, then post it.',
  resultDialog: {
    title: 'Draft Transfers',
    description: 'Check them under Movements, then post them.',
    acknowledge: 'Close',
    fields: [
      {
        path: 'made',
        format: 'table',
        columns: [{ path: 'transfer', label: 'Transfer', recordLink: { object: 'erp_stock_movement', recordId: 'id' } }, { path: 'warehouse', label: 'Warehouse' }, { path: 'lines', label: 'Lines' }, { path: 'without', label: 'Without a usual shelf' }],
      },
      { path: 'left', label: 'Not Put Away: It Waits, Is Held or Is Gone', format: 'text' },
    ],
  },
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NOTHING_TO_PUT_AWAY'),
  handler: putAway,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
