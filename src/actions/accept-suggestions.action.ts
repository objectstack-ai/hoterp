import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';
import { TICKED_ROWS } from './ticked.js';

/**
 * Rules 263 to 265 of docs/stages/05/design.md. ⛔ **Card 4 of stage 5 (#283) writes the three bodies.** What they find to refuse is in src/posting/planning-refusals.ts, and how they and a run
 * keep out of each other's way in src/planning/run/protocol.ts. They run once for all ticked suggestions: the views name them (`bulkActionDefs`).
 */
const onTicked = { objectName: 'erp_suggestion', type: 'script' as const, ...TICKED_ROWS, refreshAfter: true };

export const OrderSuggestions = defineAction({
  ...onTicked,
  name: 'erp_order_suggestions',
  label: 'Order',
  icon: 'shopping-cart',
  visible: P`record.kind == 'order' && record.status == 'open'`,
  requiredPermissions: ['erp_keep_purchase_orders'],
  description: 'Makes draft purchase orders of these suggestions, one for each supplier and planning place. Nothing is confirmed by itself.',
  submitText: 'Order',
  params: [
    { name: 'supplier', label: 'Supplier', type: 'lookup', reference: 'erp_supplier', helpText: 'Leave empty to order each item from its preferred supplier.' },
  ],
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description: 'Makes a draft purchase order of a suggestion to order. The earliest open suggestion of an item is accepted first. Nothing is confirmed: a person checks the draft and confirms it.',
  },
  ...notBuiltYet(['erp_keep_purchase_orders'], 'ticked lines'),
});

export const RequestSuggestions = defineAction({
  ...onTicked,
  name: 'erp_request_suggestions',
  label: 'Request',
  icon: 'hand-helping',
  visible: P`record.kind == 'order' && record.status == 'open'`,
  requiredPermissions: ['erp_work_with_plan'],
  description: 'Makes one draft purchase request of these suggestions, for Purchasing to order.',
  ...notBuiltYet(['erp_work_with_plan'], 'ticked lines'),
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
  ...notBuiltYet(['erp_keep_work_orders'], 'ticked lines'),
});
