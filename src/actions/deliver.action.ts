import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { LEFT_OUT, proposing } from '../posting/proposing.js';
import { refusals } from '../posting/refusals.js';
import { TICKED, TICKED_ROWS } from './ticked.js';

/** Rule 36: from an order, and once for ticked lines of several orders, which the view *To Deliver* offers (`bulkActionDefs`). */
const FROM_ORDER = `
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!callerMay('erp_enter_deliveries')) throw { code: 'NOT_ALLOWED' };
const lines = await allOf('erp_sales_order_line', { sales_order: ctx.recordId }, ['line_number']);
const proposal = await proposeDrafts(lines.map(({ id }) => id));
if (!proposal.drafts.length) refuseEmpty(proposal, ctx.record.order_number);
return answerForOrder(proposal);
`;
/** The dialog shows the drafts. What the list then says itself is about the lines that are on none of them. */
const FROM_LINES = `${TICKED}
if (!ctx.user || !ticked.length) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!callerMay('erp_enter_deliveries')) throw { code: 'NOT_ALLOWED' };
const proposal = await proposeDrafts(ticked);
if (!proposal.drafts.length) refuseEmpty(proposal);
return { drafts: proposal.drafts, ...(proposal.aside.length ? { aside: proposal.aside } : {}), ...(await answerByLine(proposal, ticked)) };
`;

export const Deliver = defineAction({
  name: 'erp_deliver',
  label: 'Deliver',
  objectName: 'erp_sales_order',
  icon: 'truck',
  type: 'script',
  variant: 'primary',
  order: 2,
  locations: ['record'],
  requiredPermissions: ['erp_enter_deliveries'],
  visible: P`record.status == 'confirmed'`,
  description: 'Makes a draft delivery of what can leave now, one for each warehouse.',
  successMessage: '{{ result.drafts }} is a draft with what can leave now.',
  outcomeMessages: {
    several: '{{ result.drafts }} are drafts with what can leave now, one for each warehouse.',
    not_on_hand: 'Drafts with what can leave now: {{ result.drafts }}. Not on hand: {{ result.not_on_hand }}.',
    held: 'Drafts with what can leave now: {{ result.drafts }}. Left out: {{ result.left_out }}. The goods are with: {{ result.held_by }}.',
    held_and_not_on_hand:
      'Drafts with what can leave now: {{ result.drafts }}. Left out: {{ result.left_out }}. The goods are with: {{ result.held_by }}. Not on hand: {{ result.not_on_hand }}.',
    aside: 'Drafts with what can leave now: {{ result.drafts }}. Not usable now, because it waits for inspection, is held or is of a blocked batch: {{ result.aside }}.',
    aside_and_not_on_hand:
      'Drafts with what can leave now: {{ result.drafts }}. Not usable now, because it waits for inspection, is held or is of a blocked batch: {{ result.aside }}. Not on hand: {{ result.not_on_hand }}.',
    aside_and_held:
      'Drafts with what can leave now: {{ result.drafts }}. Not usable now, because it waits for inspection, is held or is of a blocked batch: {{ result.aside }}. Left out: {{ result.left_out }}. The goods are with: {{ result.held_by }}.',
    aside_held_and_not_on_hand:
      'Drafts with what can leave now: {{ result.drafts }}. Not usable now, because it waits for inspection, is held or is of a blocked batch: {{ result.aside }}. Left out: {{ result.left_out }}. The goods are with: {{ result.held_by }}. Not on hand: {{ result.not_on_hand }}.',
  },
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_delivery/record/${result.id}' },
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Makes a draft delivery from a confirmed sales order with what can leave now, one for each warehouse. Nothing leaves stock until the delivery is posted. The answer names the `drafts`, the goods `left_out` because other drafts and orders hold them (`held_by`), those `not_on_hand`, and those that nobody can use now because they wait for inspection, are held or are of a blocked batch (`aside`).',
  },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NOTHING_TO_DELIVER', ...POSTING_REFUSALS),
  body: postingBody(proposing('deliver') + FROM_ORDER),
});

export const DeliverLines = defineAction({
  name: 'erp_deliver_lines',
  label: 'Deliver',
  objectName: 'erp_sales_order_line',
  icon: 'truck',
  type: 'script',
  ...TICKED_ROWS,
  requiredPermissions: ['erp_enter_deliveries'],
  visible: P`record.open_quantity > 0`,
  description: 'Makes draft deliveries of what can leave now of the ticked lines: one for each customer, address and warehouse.',
  resultDialog: {
    title: 'Draft Deliveries',
    acknowledge: 'Close',
    fields: [
      {
        path: 'drafts',
        label: 'New drafts',
        format: 'table',
        columns: [
          { path: 'number', label: 'Delivery' },
          { path: 'party', label: 'Customer' },
          { path: 'warehouse', label: 'Warehouse' },
          { path: 'lines', label: 'Lines' },
        ],
      },
      {
        path: 'aside',
        label: 'Not Usable Now',
        format: 'table',
        columns: [
          { path: 'item', label: 'Item' },
          { path: 'by', label: 'Because Of' },
          { path: 'waiting', label: 'Waiting for Inspection' },
          { path: 'held', label: 'Held' },
          { path: 'blocked', label: 'Of Blocked Batches' },
          { path: 'warehouse', label: 'Warehouse' },
        ],
      },
    ],
  },
  refreshAfter: true,
  texts: LEFT_OUT.deliver,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NOTHING_TO_DELIVER', ...POSTING_REFUSALS),
  body: postingBody(proposing('deliver') + FROM_LINES),
});
