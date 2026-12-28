import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { makeLowStock, makeMissingOfSalesOrder, makeMissingOfWorkOrder } from '../logic/production/make-missing.js';
import { NEEDS_OF_SALES_ORDER_REFUSALS } from '../posting/missing.js';
import { POSTING_REFUSALS } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';
import { WORK_ORDER_BUTTON_REFUSALS } from '../production/work-orders.js';
import { TICKED_ROWS } from './ticked.js';

const made = {
  path: 'made', format: 'table' as const,
  columns: [{ path: 'order', label: 'Work Order' }, { path: 'item', label: 'Item' }, { path: 'quantity', label: 'Quantity' }],
};
const ai = (description: string) => ({ exposed: true, requiresConfirmation: true, description });

/** Runs once for all ticked levels: the views of the reorder levels name it (`bulkActionDefs`). */
export const MakeLowStock = defineAction({
  name: 'erp_make_low_stock',
  label: 'Make',
  objectName: 'erp_reorder_level',
  icon: 'factory',
  type: 'script',
  ...TICKED_ROWS,
  requiredPermissions: ['erp_keep_work_orders'],
  description: 'Makes a draft work order for each item that is low now and has an active bill of materials. What drafts already ask for is not made again.',
  // As *Order*: order-low-stock.action.ts.
  resultDialog: {
    title: 'Draft Work Orders',
    description: 'Check them under Work Orders, then release them.',
    acknowledge: 'Close',
    fields: [
      made,
      {
        path: 'on_drafts',
        label: 'Not Made Again: Drafts Already Ask for It',
        format: 'table',
        columns: [{ path: 'item', label: 'Item' }, { path: 'warehouse', label: 'Warehouse' }, { path: 'drafts', label: 'Drafts' }],
      },
      {
        path: 'partly',
        label: 'Only the Rest Made: Drafts Already Ask for a Part',
        format: 'table',
        columns: [{ path: 'item', label: 'Item' }, { path: 'warehouse', label: 'Warehouse' }, { path: 'drafts', label: 'Drafts' }],
      },
      { path: 'no_bill', label: 'Not Made: No Active Bill of Materials', format: 'text' },
      { path: 'not_low', label: 'Not Made: Not Low', format: 'text' },
      { path: 'planned', label: 'Not Made: Planned by Need. See Suggestions, view To Make', format: 'text' },
      {
        path: 'part_on_drafts',
        label: 'Not Made, but Drafts Already Ask for a Part',
        format: 'table',
        columns: [{ path: 'item', label: 'Item' }, { path: 'warehouse', label: 'Warehouse' }, { path: 'drafts', label: 'Drafts' }],
      },
    ],
  },
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'NOTHING_TO_MAKE'),
  handler: makeLowStock,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

const missing = {
  label: 'Make What Is Missing',
  icon: 'factory',
  type: 'script' as const,
  locations: ['record' as const],
  requiredPermissions: ['erp_keep_work_orders'],
  resultDialog: {
    title: 'Draft Work Orders',
    description: 'Each one names the line it is for, and what it makes is reserved for that line. Check them under Work Orders, then release them.',
    acknowledge: 'Close',
    fields: [
      made,
      { path: 'drafts', label: 'Not Made Again: These Drafts Already Cover the Rest', format: 'text' as const },
      { path: 'partly', label: 'Only the Rest Made: These Drafts Already Ask for a Part', format: 'text' as const },
      { path: 'bought', label: 'Missing Too, but Without an Active Bill of Materials', format: 'text' as const },
      { path: 'bought_in_part', label: 'Of That, These Drafts Already Ask for a Part', format: 'text' as const },
      { path: 'planned', label: 'Not Made: Planned by Need. See Suggestions, view To Make', format: 'text' as const },
    ],
  },
  refreshAfter: true,
};

export const MakeMissing = defineAction({
  ...missing,
  name: 'erp_make_missing',
  objectName: 'erp_sales_order',
  order: 10,
  visible: P`record.status == 'confirmed' || (record.status == 'draft' && record.first_confirmed_at != null)`,
  description: 'Makes a draft work order for each line that lacks something and has an active bill of materials.',
  ai: ai(
    'Makes draft work orders for what a confirmed sales order lacks: one for each line whose item has an active bill of materials, for what neither stock, purchasing nor production covers yet. Nothing is made until a draft is released. The answer names the drafts it `made`, the `drafts` that already cover other lines, in `partly` those that ask for a part of the same lines, what has to be `bought`, in `bought_in_part` the drafts that ask for a part of that already, and in `planned` the items that are planned by need, which are left to the plan.',
  ),
  refusals: refusals(...NEEDS_OF_SALES_ORDER_REFUSALS, 'NOT_ALLOWED', 'NOTHING_TO_MAKE'),
  handler: makeMissingOfSalesOrder,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

/** One level down each time it is pressed: the drafts it makes have materials of their own. */
export const MakeMissingMaterials = defineAction({
  ...missing,
  name: 'erp_make_missing_materials',
  objectName: 'erp_work_order',
  order: 9,
  visible: P`record.status == 'released' || (record.status == 'draft' && record.first_released_at != null)`,
  description: 'Makes a draft work order for each material that is missing and has an active bill of materials.',
  ai: ai(
    'Makes draft work orders for the materials that a released work order lacks: one for each material that has an active bill of materials, for what neither stock, purchasing nor production covers yet. Nothing is made until a draft is released. The answer names the drafts it `made`, the `drafts` that already cover other materials, in `partly` those that ask for a part of the same materials, what has to be `bought`, in `bought_in_part` the drafts that ask for a part of that already, and in `planned` the items that are planned by need, which are left to the plan.',
  ),
  refusals: refusals(...new Set([...POSTING_REFUSALS, ...WORK_ORDER_BUTTON_REFUSALS, 'NOTHING_TO_MAKE' as const])),
  handler: makeMissingOfWorkOrder,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
