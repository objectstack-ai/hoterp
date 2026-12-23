import { definePage } from '@objectstack/spec/ui';

/** The receipt, issue or transfer slip that goes with the goods. Opened by *Print Slip*. */
export const MovementSlip = definePage({
  name: 'erp_movement_slip',
  label: 'Movement Slip',
  type: 'record',
  object: 'erp_stock_movement',
  print: { paperSize: 'A4', margins: { top: 15, right: 12, bottom: 15, left: 12 }, pageNumbers: true },
  regions: [
    {
      name: 'main',
      components: [
        { type: 'record:details', properties: { sections: [{ group: 'movement' }] } },
        {
          type: 'record:line_items',
          properties: {
            childObject: 'erp_stock_movement_line',
            relationshipField: 'stock_movement',
            columns: [{ name: 'line_number' }, { name: 'item' }, { name: 'batch' }, { name: 'quantity' }, { name: 'unit' }],
          },
        },
      ],
    },
  ],
});
