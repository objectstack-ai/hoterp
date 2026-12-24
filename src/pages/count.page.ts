import { definePage } from '@objectstack/spec/ui';

const columns = ['movement_number', 'movement_type', 'reason', 'movement_date', 'created_by'];
const draftsWith = (relationshipField: string, title: string) => ({
  type: 'record:related_list' as const,
  visibleWhen: "record.status == 'draft'",
  properties: {
    objectName: 'erp_stock_movement',
    relationshipField,
    relationshipValueField: 'warehouse',
    filter: [{ field: 'status', operator: 'equals' as const, value: 'draft' }],
    columns,
    sort: [{ field: 'created_at', order: 'desc' as const }],
    limit: 5,
    title,
  },
});

/**
 * The page of a count. Rule 22 takes an ordinary movement as having happened when it was posted, so what already left or came in on
 * paper is posted before the counting: the page lists the warehouse's draft movements above the count.
 *
 * While the count is a draft, its lines are a grid to type the quantities into. Afterwards they are the ordinary list, which shows
 * those who post counts the differences.
 */
export const CountPage = definePage({
  name: 'erp_count',
  label: 'Stock Count',
  type: 'record',
  object: 'erp_stock_count',
  kind: 'slotted',
  isDefault: true,
  slots: {
    alerts: [
      {
        type: 'record:alert',
        visibleWhen: "record.status == 'draft'",
        properties: {
          severity: 'info',
          title: 'Post the drafts of this warehouse first',
          body: 'Goods that have already come in or gone out must be posted before you count. Otherwise the count takes them for a difference.',
          dismissible: true,
        },
      },
      draftsWith('from_warehouse', 'Drafts Going Out'),
      draftsWith('to_warehouse', 'Drafts Coming In'),
    ],
    details: [
      { type: 'record:details', properties: { sections: [{ group: 'count' }] } },
      {
        type: 'record:line_items',
        visibleWhen: "record.status == 'draft'",
        properties: {
          childObject: 'erp_stock_count_line',
          relationshipField: 'stocktake',
          title: 'What Was Counted',
          // Narrow enough that the item and the quantity are on a phone together.
          columns: [
            { name: 'item', width: 140 },
            { name: 'counted_quantity', width: 90 },
            { name: 'batch', width: 140 },
            { name: 'barcode', width: 120 },
          ],
          sort: [{ field: 'line_number', order: 'asc' }],
        },
      },
      {
        type: 'record:related_list',
        visibleWhen: "record.status == 'posted'",
        properties: {
          objectName: 'erp_stock_count_line',
          relationshipField: 'stocktake',
          // A phone shows the first four.
          columns: ['item', 'batch', 'counted_quantity', 'difference', 'system_quantity', 'counted_on', 'line_number'],
          sort: [{ field: 'line_number', order: 'asc' }],
          limit: 50,
          title: 'Lines',
        },
      },
    ],
  },
});
