import { definePage } from '@objectstack/spec/ui';

/** A list to write the counted quantities on. ⛔ Never what the system holds. Opened by *Print Counting Sheet*. */
export const CountingSheet = definePage({
  name: 'erp_counting_sheet',
  label: 'Counting Sheet',
  type: 'record',
  object: 'erp_stock_count',
  print: { paperSize: 'A4', margins: { top: 15, right: 12, bottom: 15, left: 12 }, pageNumbers: true },
  regions: [
    {
      name: 'main',
      components: [
        { type: 'record:details', properties: { sections: [{ group: 'count' }] } },
        {
          type: 'record:line_items',
          properties: {
            childObject: 'erp_stock_count_line',
            relationshipField: 'stocktake',
            columns: [{ name: 'item' }, { name: 'batch' }, { name: 'counted_quantity' }],
            sort: [{ field: 'line_number', order: 'asc' }],
            title: 'Lines',
            readonly: true,
          },
        },
      ],
    },
  ],
});
