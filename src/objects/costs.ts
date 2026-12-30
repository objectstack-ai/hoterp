import { F } from '@objectstack/spec';
import { QUANTITY } from './quantity.js';

/**
 * What the objects of parts 3C and 3D of docs/stages/03/design.md have in common: what goods cost, closing the accounts and the export. Every amount here is in the company's own currency, which is that of a
 * currency field without a `currencyConfig`.
 */
export const companyAmount = (label: string, more: Record<string, unknown> = {}) => ({ type: 'currency' as const, label, ...more });
/** Whoever may read the rows without the capability sees the quantities only. */
export const FOR_WHO_SEES_COSTS = { requiredPermissions: ['erp_see_costs'] };
export const inBaseUnit = (label: string, more: Record<string, unknown> = {}) =>
  ({ ...QUANTITY, label, unitConfig: { unitMode: 'record' as const, unitField: 'unit' }, ...more });
/** The item's base unit, for the quantities of the row. */
export const baseUnit = { type: 'text' as const, label: 'Unit' };
export const itemCode = { type: 'formula' as const, label: 'Item Code', returnType: 'text' as const, expression: F`record.item.code` };
export const itemOf = (more: Record<string, unknown> = {}) => ({ type: 'lookup' as const, label: 'Item', reference: 'erp_item', required: true, deleteBehavior: 'restrict' as const, descriptionField: 'code', ...more });

/** Rows that only posting and the costing job write. They are themselves the history: no activity stream and no comments. */
export const WRITTEN_BY_POSTING = { sharingModel: 'public_read' as const, ownership: 'none' as const, enable: { activities: false, feeds: false } };
