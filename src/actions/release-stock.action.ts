import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';
import { TICKED_ROWS } from './ticked.js';

/** Card 5: rule 41. Sales and the stock manager. */
export const ReleaseStock = defineAction({
  name: 'erp_release_stock',
  label: 'Release',
  objectName: 'erp_sales_order',
  icon: 'lock-open',
  type: 'script',
  order: 8,
  locations: ['record'],
  requiredPermissions: ['erp_reserve_stock'],
  visible: P`record.status == 'confirmed' || (record.status == 'draft' && record.first_confirmed_at != null)`,
  confirmText: 'Give back everything that is reserved for {{ record.order_number }}? It takes nothing by itself any more.',
  successMessage: 'Nothing is reserved for {{ record.order_number }} any more.',
  refreshAfter: true,
  ...notBuiltYet(['erp_reserve_stock']),
});

export const ReleaseLines = defineAction({
  name: 'erp_release_lines',
  label: 'Release',
  objectName: 'erp_sales_order_line',
  icon: 'lock-open',
  type: 'script',
  ...TICKED_ROWS,
  requiredPermissions: ['erp_reserve_stock'],
  visible: P`record.reserved_quantity > 0`,
  description: 'Gives back what is reserved for the ticked lines.',
  successMessage: 'What was reserved for these lines is free.',
  refreshAfter: true,
  ...notBuiltYet(['erp_reserve_stock'], 'ticked lines'),
});
