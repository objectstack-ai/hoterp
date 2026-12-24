import { defineCapability } from '@objectstack/spec';

// What a permission set may let someone do beyond reading and saving records. Actions and fields name these.
export const EnterStock = defineCapability({
  name: 'erp_enter_stock',
  label: 'Prepare stock documents',
  description: 'Copy a movement, fill in batches and load stock into a count.',
  scope: 'org',
});
export const PostMovement = defineCapability({
  name: 'erp_post_movement',
  label: 'Post stock movements',
  description: 'Post receipts and deliveries for orders, and movements, except with the reasons opening stock, found, scrap and other, and except goods dated back of a batch that has expired since.',
  scope: 'org',
});
export const PostCorrection = defineCapability({
  name: 'erp_post_correction',
  label: 'Post stock corrections',
  description: 'Post a movement with the reason opening stock, found, scrap or other, and an issue dated back of a batch that has expired since.',
  scope: 'org',
});
export const ReverseMovement = defineCapability({
  name: 'erp_reverse_movement',
  label: 'Reverse stock movements',
  description: 'Reverse a posted movement, receipt or delivery.',
  scope: 'org',
});
export const PostCount = defineCapability({
  name: 'erp_post_count',
  label: 'Post stock counts',
  description: 'Post a count, work out its differences before that, and see what the system held and by how much the count differs.',
  scope: 'org',
});
export const SeeCosts = defineCapability({
  name: 'erp_see_costs',
  label: 'See and enter costs',
  description: 'See and enter the unit cost on receipt lines, and what suppliers ask: prices, discounts, amounts and totals in purchasing.',
  scope: 'org',
});
export const SeeSalesPrices = defineCapability({
  name: 'erp_see_sales_prices',
  label: 'See and enter sales prices',
  description: 'See and enter what customers pay: prices, discounts, amounts and totals in sales.',
  scope: 'org',
});
export const KeepSalesOrders = defineCapability({
  name: 'erp_keep_sales_orders',
  label: 'Confirm and change sales orders',
  description: 'Confirm, reopen, close, cancel and copy sales orders, and change their dates.',
  scope: 'org',
});
export const KeepPurchaseOrders = defineCapability({
  name: 'erp_keep_purchase_orders',
  label: 'Confirm and change purchase orders',
  description: 'Order what runs low, and confirm, reopen, close, cancel and copy purchase orders, and change their dates.',
  scope: 'org',
});
export const DecideOnRequests = defineCapability({
  name: 'erp_decide_on_requests',
  label: 'Decide on purchase requests',
  description: 'Set the item and the warehouse on a submitted request, and reject or close it.',
  scope: 'org',
});
export const ReserveStock = defineCapability({
  name: 'erp_reserve_stock',
  label: 'Reserve and release stock',
  description: 'Reserve stock for a confirmed sales order, and give reservations back.',
  scope: 'org',
});
export const EnterDeliveries = defineCapability({
  name: 'erp_enter_deliveries',
  label: 'Prepare deliveries',
  description: 'Make deliveries from sales orders and returns from deliveries, and fill in batches. Post a delivery that has only services.',
  scope: 'org',
});
export const EnterReceipts = defineCapability({
  name: 'erp_enter_receipts',
  label: 'Prepare receipts',
  description: 'Make receipts from purchase orders, and returns from receipts.',
  scope: 'org',
});
export const SeeFreeStock = defineCapability({
  name: 'erp_see_free_stock',
  label: 'See free and reserved stock',
  description: 'See for each warehouse how much of an item is reserved, free and on order.',
  scope: 'org',
});
// Maintenance (docs/stages/06-equipment/design.md). The design names the capability for the costs. The two others say which set an action asks for.
export const SeeMaintenanceCosts = defineCapability({
  name: 'erp_see_maintenance_costs',
  label: 'See and enter maintenance costs',
  description: 'See and enter what an outside firm charged for a maintenance job.',
  scope: 'org',
});
export const WorkOnMaintenance = defineCapability({
  name: 'erp_work_on_maintenance',
  label: 'Work on maintenance jobs',
  description: 'Start and finish maintenance jobs, make the next job of a plan now, ask for parts, cancel a job without a plan, and say that a machine stands still or runs again.',
  scope: 'org',
});
export const ManageMaintenance = defineCapability({
  name: 'erp_manage_maintenance',
  label: 'Manage maintenance jobs',
  description: 'Cancel a maintenance job of a plan, and reopen a job.',
  scope: 'org',
});
