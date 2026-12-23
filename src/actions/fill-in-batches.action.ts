import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { NOT_BUILT_YET, refusals } from '../posting/refusals.js';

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
  refusals: refusals('NOT_BUILT_YET', 'DOCUMENT_NOT_FOUND', 'ALREADY_POSTED', 'NOTHING_TO_FILL', 'JUST_POSTED'),
  body: { language: 'js', source: NOT_BUILT_YET, capabilities: ['api.read', 'api.write', 'api.transaction'], timeoutMs: 30_000 },
});
