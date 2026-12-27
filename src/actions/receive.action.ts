import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { receiveLines, receiveOrder } from '../logic/goods/proposing.js';
import { POSTING_REFUSALS } from '../posting/posting.js';
import { LEFT_OUT } from '../posting/proposing.js';
import { refusals } from '../posting/refusals.js';
import { TICKED_ROWS } from './ticked.js';

export const Receive = defineAction({
  name: 'erp_receive',
  label: 'Receive',
  objectName: 'erp_purchase_order',
  icon: 'package-check',
  type: 'script',
  variant: 'primary',
  order: 2,
  locations: ['record'],
  requiredPermissions: ['erp_enter_receipts'],
  visible: P`record.status == 'confirmed' && record.delivered != 'all'`,
  description: 'Makes a draft receipt of what is still open, one for each warehouse.',
  successMessage: '{{ result.drafts }} is a draft with what is open.',
  outcomeMessages: {
    several: '{{ result.drafts }} are drafts with what is open, one for each warehouse.',
    held: 'Drafts with what is open: {{ result.drafts }}. Left out: {{ result.left_out }}. Already on these drafts: {{ result.held_by }}.',
  },
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_purchase_receipt/record/${result.id}' },
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Makes a draft receipt from a confirmed purchase order with what is still open, one for each warehouse. Nothing comes into stock until the receipt is posted. The answer names the `drafts`, the goods `left_out` and the drafts that already have these (`held_by`).',
  },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NOTHING_TO_RECEIVE', ...POSTING_REFUSALS),
  handler: receiveOrder,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const ReceiveLines = defineAction({
  name: 'erp_receive_lines',
  label: 'Receive',
  objectName: 'erp_purchase_order_line',
  icon: 'package-check',
  type: 'script',
  ...TICKED_ROWS,
  requiredPermissions: ['erp_enter_receipts'],
  visible: P`record.open_quantity > 0`,
  description: 'Makes draft receipts of what is open of the ticked lines: one for each supplier and warehouse.',
  resultDialog: {
    title: 'Draft Receipts',
    acknowledge: 'Close',
    fields: [
      {
        path: 'drafts',
        label: 'New drafts',
        format: 'table',
        columns: [
          { path: 'number', label: 'Receipt' },
          { path: 'party', label: 'Supplier' },
          { path: 'warehouse', label: 'Warehouse' },
          { path: 'lines', label: 'Lines' },
        ],
      },
    ],
  },
  refreshAfter: true,
  texts: LEFT_OUT.receive,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NOTHING_TO_RECEIVE', ...POSTING_REFUSALS),
  handler: receiveLines,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
