import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { NOT_BUILT_YET, refusals } from '../posting/refusals.js';

export const ReverseMovement = defineAction({
  name: 'erp_reverse_movement',
  label: 'Reverse',
  objectName: 'erp_stock_movement',
  icon: 'undo-2',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_reverse_movement'],
  visible: P`record.status == 'posted' && (!has(record.reverses) || record.reverses == null)`,
  description: 'Posts a new movement with the opposite quantities. {{ record.movement_number }} stays as it is and is marked reversed.',
  submitText: 'Reverse',
  params: [
    {
      name: 'movement_date',
      label: 'Date',
      type: 'date',
      helpText: 'Leave empty for today. Not earlier than the movement and not later than today.',
    },
  ],
  successMessage: '{{ record.movement_number }} is reversed.',
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Reverses a posted stock movement: posts a new movement with the opposite quantities and marks the original as reversed. Neither can be undone.',
  },
  refusals: refusals(
    'NOT_BUILT_YET',
    'DOCUMENT_NOT_FOUND',
    'ALREADY_REVERSED',
    'NOT_POSTED',
    'IS_A_REVERSAL',
    'REVERSED_TOO_EARLY',
    'WAREHOUSE_INACTIVE',
    'DATE_IN_FUTURE',
    ...POSTING_REFUSALS,
  ),
  body: postingBody(NOT_BUILT_YET),
});
