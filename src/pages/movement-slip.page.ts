import { definePage } from '@objectstack/spec/ui';

const title = (content: string, visibleWhen: string) => ({ type: 'element:text' as const, visibleWhen, properties: { content, variant: 'h1' as const } });

/** The receipt, issue or transfer slip that goes with the goods. ⛔ Never what they cost. Opened by *Print Slip*. */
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
        title('Receipt', "record.movement_type == 'receipt'"),
        title('Issue', "record.movement_type == 'issue'"),
        title('Transfer', "record.movement_type == 'transfer'"),
        { type: 'record:details', properties: { sections: [{ group: 'movement' }, { group: 'party' }] } },
        {
          type: 'record:line_items',
          properties: {
            childObject: 'erp_stock_movement_line',
            relationshipField: 'stock_movement',
            title: 'Lines',
            readonly: true,
            sort: [{ field: 'line_number', order: 'asc' }],
            columns: [{ name: 'line_number' }, { name: 'item_code' }, { name: 'item' }, { name: 'batch' }, { name: 'quantity' }, { name: 'unit' }],
          },
        },
      ],
    },
  ],
});
