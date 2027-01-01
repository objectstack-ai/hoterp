import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import {
  cancelBlanketPurchaseOrder, cancelBlanketSalesOrder, closeBlanketPurchaseOrder, closeBlanketSalesOrder, confirmBlanketPurchaseOrder, confirmBlanketSalesOrder, reopenBlanketPurchaseOrder,
  reopenBlanketSalesOrder,
} from '../logic/blanket/blanket-buttons.js';
import { callOffBlanketPurchaseOrder, callOffBlanketPurchaseOrderLines, callOffBlanketSalesOrder, callOffBlanketSalesOrderLines } from '../logic/blanket/call-off.js';
import { whatHasComeOfPurchases, whatHasComeOfSales } from '../logic/blanket/what-has-come.js';
import { refusals } from '../posting/refusals.js';
import { TICKED_ROWS } from './ticked.js';

/** The buttons of a blanket order (docs/stages/07/design.md, part 7B). */
const STATES = ['DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'BLANKET_IS_DRAFT', 'BLANKET_ALREADY_CONFIRMED', 'BLANKET_IS_CLOSED', 'BLANKET_IS_CANCELLED'] as const;
const SALES = { objectName: 'erp_blanket_sales_order' as const, requiredPermissions: ['erp_keep_sales_orders'] };
const PURCHASE = { objectName: 'erp_blanket_purchase_order' as const, requiredPermissions: ['erp_keep_purchase_orders'] };
const button = {
  type: 'script' as const, refreshAfter: true, capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const], timeoutMs: 30_000,
};

const confirm = {
  ...button,
  label: 'Confirm',
  icon: 'check',
  variant: 'primary' as const,
  order: 1,
  locations: ['record' as const, 'record_row' as const],
  visible: P`record.status == 'draft'`,
  confirmText: 'Confirm {{ record.order_number }}? From then on, orders dated in its period are taken from it. To change it afterwards, reopen it.',
  successMessage: '{{ record.order_number }} is confirmed.',
  refusals: refusals(
    ...STATES, 'BLANKET_WITHOUT_LINES', 'BLANKET_TOO_LONG', 'BLANKET_ITEM_TWICE', 'LESS_THAN_TAKEN', 'PARTY_INACTIVE', 'ORDERED_ITEM_INACTIVE', 'BASE_UNIT_CHANGED', 'PRICE_MISSING', 'ZERO_ON_NEW_LINE',
    'QUANTITY_NOT_ABOVE_ZERO', 'UNIT_NOT_OF_ITEM', 'TOO_MANY_DECIMALS', 'NOT_WHOLE', 'ROUNDS_TO_ZERO',
  ),
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Confirms a draft blanket order: from then on, orders of that customer or to that supplier that are dated in its period get the agreed prices and count against the agreed quantities. It reserves no stock and orders nothing by itself. To change a confirmed one, reopen it and confirm it again.',
  },
};
export const ConfirmBlanketSalesOrder = defineAction({ name: 'erp_confirm_blanket_sales_order', ...SALES, ...confirm, handler: confirmBlanketSalesOrder });
export const ConfirmBlanketPurchaseOrder = defineAction({ name: 'erp_confirm_blanket_purchase_order', ...PURCHASE, ...confirm, handler: confirmBlanketPurchaseOrder });

/** Rule 328. A dialog and no message, because what was left out is told too. A draft that is alone opens. */
const callOff = (party: 'Customer' | 'Supplier') => ({
  ...button,
  label: 'Call Off',
  icon: 'shopping-cart',
  order: 2,
  resultDialog: {
    title: 'Draft Orders',
    description: 'Check them under Orders, then confirm them. A draft takes nothing of the blanket order until it is confirmed.',
    acknowledge: 'Close',
    fields: [
      { path: 'made', format: 'table' as const, columns: [{ path: 'order', label: 'Order', recordLink: { object: party === 'Customer' ? 'erp_sales_order' as const : 'erp_purchase_order' as const, recordId: 'id' } }, { path: 'party', label: party }, { path: 'lines', label: 'Lines' }] },
      { path: 'on_drafts', label: 'Only the Rest Called Off: Drafts Already Ask for a Part', format: 'table' as const, columns: [{ path: 'line', label: 'Blanket Order Line' }, { path: 'drafts', label: 'Drafts' }] },
      { path: 'nothing_left', label: 'Not Called Off: Nothing Left', format: 'text' as const },
      { path: 'item_inactive', label: 'Not Called Off: The Item Is Inactive', format: 'text' as const },
      { path: 'not_confirmed', label: 'Not Called Off: The Blanket Order Is Not Confirmed', format: 'text' as const },
      { path: 'not_running', label: 'Not Called Off: Today Is outside the Period', format: 'text' as const },
      { path: 'party_inactive', label: `Not Called Off: The ${party} Is Inactive`, format: 'text' as const },
      { path: 'warehouse_inactive', label: 'Not Called Off: The Warehouse Is Inactive', format: 'text' as const },
    ],
  },
});
const allOfIt = {
  locations: ['record' as const],
  visible: P`record.status == 'confirmed'`,
  description: 'Makes a draft order, dated today, of what is left of the blanket order and no draft asks for yet.',
  refusals: refusals(...STATES, 'DOCUMENT_BUSY', 'NOTHING_TO_CALL_OFF'),
  ai: {
    exposed: true,
    description:
      'Makes a draft order from a confirmed blanket order, dated today, with the agreed prices and all that is left and that no draft order asks for yet. Nothing is taken from the blanket order until the draft is confirmed. The answer names the draft (`made`) and what was left out.',
  },
};
export const CallOffBlanketSalesOrder = defineAction({ name: 'erp_call_off_blanket_sales_order', ...SALES, ...callOff('Customer'), ...allOfIt, handler: callOffBlanketSalesOrder });
export const CallOffBlanketPurchaseOrder = defineAction({ name: 'erp_call_off_blanket_purchase_order', ...PURCHASE, ...callOff('Supplier'), ...allOfIt, handler: callOffBlanketPurchaseOrder });

/** Runs once for all ticked lines: the view *What Is Left* names it (`bulkActionDefs`). */
const ofLines = {
  ...TICKED_ROWS,
  visible: P`record.left_quantity != null && record.left_quantity > 0`,
  description: 'Makes draft orders, dated today, of what is left of the ticked lines and no draft asks for yet: one for each blanket order.',
  submitText: 'Call Off',
  params: [{ name: 'quantity', label: 'Quantity', type: 'number' as const, helpText: 'In the unit of the blanket order, and only for one line. Leave empty to call off all that is left.' }],
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'NOTHING_TO_CALL_OFF', 'MORE_THAN_LEFT', 'QUANTITY_NOT_ABOVE_ZERO', 'UNIT_NOT_OF_ITEM', 'TOO_MANY_DECIMALS', 'NOT_WHOLE', 'ROUNDS_TO_ZERO'),
};
export const CallOffBlanketSalesOrderLines = defineAction({
  name: 'erp_call_off_blanket_sales_order_lines', objectName: 'erp_blanket_sales_order_line', requiredPermissions: SALES.requiredPermissions, ...callOff('Customer'), ...ofLines, handler: callOffBlanketSalesOrderLines,
});
export const CallOffBlanketPurchaseOrderLines = defineAction({
  name: 'erp_call_off_blanket_purchase_order_lines', objectName: 'erp_blanket_purchase_order_line', requiredPermissions: PURCHASE.requiredPermissions, ...callOff('Supplier'), ...ofLines, handler: callOffBlanketPurchaseOrderLines,
});

const reopen = {
  ...button,
  label: 'Reopen',
  icon: 'pencil',
  order: 5,
  locations: ['record' as const],
  visible: P`record.status in ['confirmed', 'closed']`,
  confirmText: 'Reopen {{ record.order_number }} to change it? Until it is confirmed again, new order lines get the normal price and do not count against it. That is not put right afterwards.',
  successMessage: '{{ record.order_number }} can be changed now. Confirm it soon: order lines entered until then get the normal price and do not count against it.',
  refusals: refusals(...STATES),
};
export const ReopenBlanketSalesOrder = defineAction({ name: 'erp_reopen_blanket_sales_order', ...SALES, ...reopen, handler: reopenBlanketSalesOrder });
export const ReopenBlanketPurchaseOrder = defineAction({ name: 'erp_reopen_blanket_purchase_order', ...PURCHASE, ...reopen, handler: reopenBlanketPurchaseOrder });

const close = {
  ...button,
  label: 'Close',
  icon: 'archive',
  order: 6,
  locations: ['record' as const],
  visible: P`record.status == 'confirmed' || (record.status == 'draft' && record.first_confirmed_at != null)`,
  confirmText: 'Close {{ record.order_number }}? No order takes more of it from then on. Orders that are confirmed keep their prices.',
  successMessage: '{{ record.order_number }} is closed.',
  refusals: refusals(...STATES),
};
export const CloseBlanketSalesOrder = defineAction({ name: 'erp_close_blanket_sales_order', ...SALES, ...close, handler: closeBlanketSalesOrder });
export const CloseBlanketPurchaseOrder = defineAction({ name: 'erp_close_blanket_purchase_order', ...PURCHASE, ...close, handler: closeBlanketPurchaseOrder });

const cancel = {
  ...button,
  label: 'Cancel Blanket Order',
  icon: 'ban',
  order: 7,
  locations: ['record' as const],
  visible: P`record.status in ['draft', 'confirmed']`,
  confirmText: 'Cancel {{ record.order_number }} for good? One that orders have taken something of is closed instead.',
  successMessage: '{{ record.order_number }} is cancelled.',
  refusals: refusals(...STATES, 'BLANKET_HAS_TAKEN'),
};
export const CancelBlanketSalesOrder = defineAction({ name: 'erp_cancel_blanket_sales_order', ...SALES, ...cancel, handler: cancelBlanketSalesOrder });
export const CancelBlanketPurchaseOrder = defineAction({ name: 'erp_cancel_blanket_purchase_order', ...PURCHASE, ...cancel, handler: cancelBlanketPurchaseOrder });

/** *What Has Come of It*: a window, for whoever reads the blanket order. */
const whatHasCome = (delivered: 'Delivered' | 'Received') => ({
  label: 'What Has Come of It',
  icon: 'list-checks',
  type: 'script' as const,
  order: 3,
  locations: ['record' as const],
  description: `Shows for each line what is agreed, taken and left, what was ${delivered.toLowerCase()} and billed, and what drafts ask for.`,
  resultDialog: {
    title: 'What Has Come of It',
    description: `In the base unit of each item. ${delivered} is without what came back. Drafts take nothing until they are confirmed.`,
    acknowledge: 'Close',
    fields: [{
      path: 'lines', format: 'table' as const,
      columns: [
        { path: 'line', label: 'Line' }, { path: 'item', label: 'Item' }, { path: 'agreed', label: 'Agreed' }, { path: 'taken', label: 'Taken' }, { path: 'left', label: 'Left' },
        { path: 'delivered', label: delivered }, { path: 'billed', label: 'Billed' }, { path: 'on_drafts', label: 'On Drafts' },
      ],
    }],
  },
  refusals: refusals('DOCUMENT_NOT_FOUND'),
  capabilities: ['api.read' as const],
  timeoutMs: 30_000,
});
export const WhatHasComeOfBlanketSalesOrder = defineAction({ name: 'erp_what_has_come_of_blanket_sales_order', objectName: 'erp_blanket_sales_order', ...whatHasCome('Delivered'), handler: whatHasComeOfSales });
export const WhatHasComeOfBlanketPurchaseOrder = defineAction({ name: 'erp_what_has_come_of_blanket_purchase_order', objectName: 'erp_blanket_purchase_order', ...whatHasCome('Received'), handler: whatHasComeOfPurchases });

/** The pages are in src/pages/blanket-orders.page.ts. Not while one that was confirmed is reopened: what is printed then is agreed with nobody. */
const print = { label: 'Print', icon: 'printer', type: 'url' as const, order: 20, locations: ['record' as const] };
export const PrintBlanketSalesOrder = defineAction({
  name: 'erp_print_blanket_sales_order',
  objectName: 'erp_blanket_sales_order',
  ...print,
  target: '/apps/erp_app/erp_blanket_sales_order/record/${ctx.recordId}/page/erp_blanket_sales_order_print',
  visible: P`record.status in ['confirmed', 'closed'] || (record.status == 'draft' && isBlank(record.first_confirmed_at))`,
  description: 'The blanket order for the customer, or an offer while it was never confirmed.',
});
export const PrintBlanketPurchaseOrder = defineAction({
  name: 'erp_print_blanket_purchase_order',
  objectName: 'erp_blanket_purchase_order',
  ...print,
  target: '/apps/erp_app/erp_blanket_purchase_order/record/${ctx.recordId}/page/erp_blanket_purchase_order_print',
  visible: P`record.status in ['confirmed', 'closed']`,
  description: 'The blanket order for the supplier.',
});
