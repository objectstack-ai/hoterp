import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { fillInMovement } from '../logic/stock/fill-in-batches.js';
import { refusals } from '../posting/refusals.js';

export const FillInBatches = defineAction({
  name: 'erp_fill_in_batches',
  label: 'Fill in Batches',
  objectName: 'erp_stock_movement',
  icon: 'layers',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_enter_stock'],
  visible: P`record.status == 'draft' && record.movement_type in ['issue', 'transfer']`,
  description: 'Splits each line without a batch over the batches on hand, the one that expires first coming first.',
  successMessage: 'Batches are filled in.',
  outcomeMessages: {
    partly: 'Not every line has a batch. Lines still without one: {{ result.left }}.',
    nothing: 'No line needs a batch.',
  },
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'ALREADY_POSTED', 'NOTHING_TO_FILL', 'TOO_MANY_LINES', 'WAITS_FOR_APPROVAL'),
  handler: fillInMovement,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
