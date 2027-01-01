import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { LONGEST_PRESS, makeSuggestions, orderSuggestions, requestSuggestions } from '../logic/planning/accept.js';
import { refusals } from '../posting/refusals.js';
import { OVER_BLANKET, TICKED_ROWS } from './ticked.js';

/**
 * Rules 263 to 265 of docs/stages/05/design.md. They run once for all ticked suggestions: the views name them (`bulkActionDefs`). What was left alone is named in the dialog, a line for each reason. A
 * part that is not in the answer is not shown.
 */
const leftAlone = (reasons: Record<string, string>) => Object.entries(reasons).map(([path, label]) => ({ path, label, format: 'text' as const }));
const FOR_ALL = {
  accepted: 'Left Alone: Accepted Already',
  accepted_deleted: 'Left Alone: Accepted Already, and the Draft Was Deleted since. Press Calculate',
  earlier_first: 'Left Alone: an Earlier Suggestion for the Item Is Still Open. Tick That One Too',
  changed: 'Left Alone: Something Was Ordered or Made Meanwhile, or Less Is Needed. Press Calculate',
  too_many_changed: 'Left Alone: More than 50 of the Items Have Changed since the Plan Was Calculated. Press Calculate',
  not_by_need: 'Left Alone: Not Planned by Need Any More',
  item_inactive: 'Left Alone: the Item Is Inactive',
  not_a_place: 'Left Alone: the Plan No Longer Suggests for the Warehouse',
};
const onTicked = {
  objectName: 'erp_suggestion', type: 'script' as const, ...TICKED_ROWS, refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'PLAN_IS_BEING_WRITTEN', 'TOO_MANY_SUGGESTIONS', 'SUGGESTIONS_NOT_ACCEPTED'),
  capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const],
  timeoutMs: LONGEST_PRESS,
};

export const OrderSuggestions = defineAction({
  ...onTicked,
  name: 'erp_order_suggestions',
  label: 'Order',
  icon: 'shopping-cart',
  visible: P`record.kind == 'order' && record.status == 'open'`,
  requiredPermissions: ['erp_keep_purchase_orders'],
  description: 'Makes draft purchase orders of these suggestions, one for each supplier and each warehouse that is planned by itself. Nothing is confirmed by itself.',
  submitText: 'Order',
  params: [
    { name: 'supplier', label: 'Supplier', type: 'lookup', reference: 'erp_supplier', helpText: 'Leave empty to order each item from its preferred supplier.' },
  ],
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description: 'Makes a draft purchase order of a suggestion to order. The earliest open suggestion of an item is accepted first. Nothing is confirmed: a person checks the draft and confirms it.',
  },
  resultDialog: {
    title: 'Draft Purchase Orders',
    description: 'Check them under Purchase Orders, then confirm them.',
    acknowledge: 'Close',
    fields: [
      {
        path: 'made', format: 'table',
        columns: [{ path: 'order', label: 'Order', recordLink: { object: 'erp_purchase_order', recordId: 'id' } }, { path: 'supplier', label: 'Supplier' }, { path: 'lines', label: 'Lines' }, { path: 'warehouse', label: 'Planned For' }],
      },
      OVER_BLANKET,
      ...leftAlone({ no_supplier: 'Left Alone: No Active Preferred Supplier', to_make: 'Left Alone: to Be Made, Not to Be Ordered', ...FOR_ALL }),
    ],
  },
  handler: orderSuggestions,
});

export const RequestSuggestions = defineAction({
  ...onTicked,
  name: 'erp_request_suggestions',
  label: 'Request',
  icon: 'hand-helping',
  visible: P`record.kind == 'order' && record.status == 'open'`,
  requiredPermissions: ['erp_work_with_plan'],
  description: 'Makes one draft purchase request of these suggestions, for Purchasing to order.',
  resultDialog: {
    title: 'Draft Purchase Request',
    description: 'Check it under Purchase Requests, then submit it.',
    acknowledge: 'Close',
    fields: [
      { path: 'made', format: 'table', columns: [{ path: 'request', label: 'Request' }, { path: 'lines', label: 'Lines' }] },
      ...leftAlone({ to_make: 'Left Alone: to Be Made, Not to Be Ordered', ...FOR_ALL }),
    ],
  },
  handler: requestSuggestions,
});

export const MakeSuggestions = defineAction({
  ...onTicked,
  name: 'erp_make_suggestions',
  label: 'Make',
  icon: 'factory',
  visible: P`record.kind == 'make' && record.status == 'open'`,
  requiredPermissions: ['erp_keep_work_orders'],
  description: 'Makes a draft work order of each of these suggestions, from the bill of materials that is active now. Nothing is released by itself.',
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description: 'Makes a draft work order of a suggestion to make. The earliest open suggestion of an item is accepted first. Nothing is released: a person checks the draft and releases it.',
  },
  resultDialog: {
    title: 'Draft Work Orders',
    description: 'Check them under Work Orders, then release them.',
    acknowledge: 'Close',
    fields: [
      {
        path: 'made', format: 'table',
        columns: [{ path: 'order', label: 'Work Order' }, { path: 'item', label: 'Item' }, { path: 'quantity', label: 'Quantity' }, { path: 'start_on', label: 'Start On' }],
      },
      ...leftAlone({ no_bill: 'Left Alone: No Active Bill of Materials', to_order: 'Left Alone: to Be Ordered, Not to Be Made', ...FOR_ALL }),
    ],
  },
  handler: makeSuggestions,
});
