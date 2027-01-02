import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { reverseMovement } from '../logic/stock/reverse-movement.js';
import { reversedReceipt } from '../posting/reversed.js';
import { POSTING_REFUSALS } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';

export const ReverseMovement = defineAction({
  name: 'erp_reverse_movement',
  label: 'Reverse',
  objectName: 'erp_stock_movement',
  icon: 'undo-2',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_reverse_movement'],
  visible: P`record.status == 'posted'`,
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
  successMessage: '{{ record.movement_number }} is reversed by {{ result.movement_number }}.',
  outcomeMessages: reversedReceipt('{{ record.movement_number }} is reversed by {{ result.movement_number }}.', {
    count_again: ' It may already have been part of a count, so count these again: {{ result.count_again }}.',
    date: ' These have left since, and nothing else of them was there on {{ result.right_date }}: {{ result.left_since }}. When you enter the right receipt, give it that date, or what left keeps a wrong cost.',
  }),
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Reverses a posted stock movement: posts a new movement with the opposite quantities and marks the original as reversed. Neither can be undone. When it answers `count_again`, the goods it names have to be counted again. When it answers `right_date`, the receipt that takes the place of this one has to be dated that day.',
  },
  refusals: refusals(
    'WAITS_FOR_APPROVAL',
    'DOCUMENT_NOT_FOUND',
    'NOT_ALLOWED',
    'REASON_NOT_ALLOWED',
    'ALREADY_REVERSED',
    'NOT_POSTED',
    'IS_A_REVERSAL',
    'REVERSED_TOO_EARLY',
    'DOCUMENT_BUSY',
    'GOODS_ARE_BILLED',
    'HELD_GOODS_TAKEN',
    'GOODS_WERE_MOVED',
    ...POSTING_REFUSALS,
  ),
  handler: reverseMovement,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
