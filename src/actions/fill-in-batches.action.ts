import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { fillInMovement } from '../logic/stock/fill-in-batches.js';
import { BATCHES, FILLING_MOVEMENT_REFUSALS, SHELVES } from './fill-in.js';

export const FillInBatches = defineAction({
  ...BATCHES,
  name: 'erp_fill_in_batches',
  objectName: 'erp_stock_movement',
  requiredPermissions: ['erp_enter_stock'],
  visible: P`record.status == 'draft' && record.movement_type in ['issue', 'transfer'] && record.on_shelves != true`,
  refusals: FILLING_MOVEMENT_REFUSALS,
  handler: fillInMovement,
});

export const FillInMovement = defineAction({
  ...SHELVES,
  name: 'erp_fill_in_movement',
  objectName: 'erp_stock_movement',
  requiredPermissions: ['erp_enter_stock'],
  visible: P`record.status == 'draft' && record.movement_type in ['issue', 'transfer'] && record.on_shelves == true`,
  refusals: FILLING_MOVEMENT_REFUSALS,
  handler: fillInMovement,
});
