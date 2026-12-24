import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { LEFT_OUT, proposing } from '../posting/proposing.js';
import { refusals } from '../posting/refusals.js';
import { TICKED, TICKED_ROWS } from './ticked.js';

/** Rule 36: from an order, and once for ticked lines of several orders, which the view *To Receive* offers (`bulkActionDefs`). */
const FROM_ORDER = `
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!callerMay('erp_enter_receipts')) throw { code: 'NOT_ALLOWED' };
const lines = await allOf('erp_purchase_order_line', { purchase_order: ctx.recordId }, ['line_number']);
const proposal = await proposeDrafts(lines.map(({ id }) => id));
if (!proposal.drafts.length) refuseEmpty(proposal.leftOut, ctx.record.order_number);
return answerForOrder(proposal);
`;
/** The dialog shows the drafts. What the list then says itself is about the lines that are on none of them. */
const FROM_LINES = `${TICKED}
if (!ctx.user || !ticked.length) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!callerMay('erp_enter_receipts')) throw { code: 'NOT_ALLOWED' };
const proposal = await proposeDrafts(ticked);
if (!proposal.drafts.length) refuseEmpty(proposal.leftOut);
return { drafts: proposal.drafts, ...(await answerByLine(proposal, ticked)) };
`;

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
  visible: P`record.status == 'confirmed'`,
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
  body: postingBody(proposing('receive') + FROM_ORDER),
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
  body: postingBody(proposing('receive') + FROM_LINES),
});
