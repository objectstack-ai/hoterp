import { definePage } from '@objectstack/spec/ui';
import { StockMovement } from '../objects/stock-movement.object.js';
import { APPROVAL, WAITS_FOR_APPROVAL } from './approval-on-page.js';
import { linesWithShelves } from './lines.js';
import { ownFieldsOf } from './own-fields.js';

/** The page of a movement is the platform's, except that Edit opens a form over it: see `linesToRead` in lines.ts. */
export const MovementPage = definePage({
  name: 'erp_movement',
  label: 'Stock Movement',
  type: 'record',
  object: 'erp_stock_movement',
  kind: 'slotted',
  isDefault: true,
  slots: {
    alerts: [WAITS_FOR_APPROVAL],
    details: [
      APPROVAL,
      { type: 'record:details', properties: { sections: [{ group: 'movement' }] } },
      ...linesWithShelves({
        objectName: 'erp_stock_movement_line',
        relationshipField: 'stock_movement',
        columns: ['line_number', 'item', 'batch', 'quantity', 'shelf', 'to_shelf', 'base_quantity', 'unit_cost'],
      }, { onShelves: 'record.slip_with_shelves' }),
      { type: 'record:details', properties: { sections: [{ group: 'party' }] } },
      ownFieldsOf(StockMovement),
    ],
  },
});
