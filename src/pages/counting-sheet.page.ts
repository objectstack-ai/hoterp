import { definePage } from '@objectstack/spec/ui';

/** *Load Stock* numbers the lines in the order somebody walks past the shelves. A warehouse without shelves has no column for them. */
const lines = (columns: string[], visibleWhen: string) => ({
  type: 'record:line_items' as const,
  visibleWhen,
  properties: {
    childObject: 'erp_stock_count_line',
    relationshipField: 'stocktake',
    columns: columns.map((name) => ({ name })),
    sort: [{ field: 'line_number', order: 'asc' as const }],
    readonly: true,
  },
});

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
        lines(['item', 'batch', 'counted_quantity'], 'record.on_shelves != true'),
        lines(['shelf', 'item', 'batch', 'counted_quantity'], 'record.on_shelves == true'),
      ],
    },
  ],
});
