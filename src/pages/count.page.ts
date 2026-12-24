import { definePage } from '@objectstack/spec/ui';

const columns = ['movement_number', 'movement_type', 'reason', 'movement_date', 'created_by'];
const draftsWith = (relationshipField: string, title: { en: string; 'zh-Hans': string }) => ({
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
 * The grid of a draft count, to type the quantities into. Narrow enough that the item and the quantity are on a phone together.
 * `autofill: false` as on the count line's own columns.
 */
const grid = (visibleWhen: string, more: { name: string; width: number }[] = []) => ({
  type: 'record:line_items' as const,
  visibleWhen: `record.status == 'draft' && ${visibleWhen}`,
  properties: {
    childObject: 'erp_stock_count_line',
    relationshipField: 'stocktake',
    columns: [
      { name: 'item', width: 140, autofill: false },
      { name: 'counted_quantity', width: 90 },
      { name: 'batch', width: 140 },
      { name: 'barcode', width: 120 },
      ...more,
    ],
    sort: [{ field: 'line_number', order: 'asc' as const }],
  },
});

/**
 * The page of a count. Rule 22 takes an ordinary movement as having happened when it was posted, so what already left or came in on
 * paper is posted before the counting: the page lists the warehouse's draft movements above the count.
 *
 * While the count is a draft, its lines are a grid. Who may post it sees at its end what the system held and the difference, empty until
 * Work Out Differences has written them. Nobody else may read the two, and the grid would show their columns with nothing in them, so
 * there are two grids. Afterwards the lines are the ordinary list.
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
          title: { en: 'Post the drafts of this warehouse first', 'zh-Hans': '请先过账该仓库的草稿' },
          body: {
            en: 'Goods that have already come in or gone out must be posted before you count. Otherwise the count takes them for a difference.',
            'zh-Hans': '已经入库或出库的货物，要先过账再盘点，否则盘点会把它们算成差异。',
          },
          dismissible: true,
        },
      },
      // A phone cuts these titles off after some seven letters, so they differ from the first one on.
      draftsWith('from_warehouse', { en: 'Outgoing Drafts', 'zh-Hans': '出库草稿' }),
      draftsWith('to_warehouse', { en: 'Incoming Drafts', 'zh-Hans': '入库草稿' }),
    ],
    details: [
      { type: 'record:details', properties: { sections: [{ group: 'count' }] } },
      grid("current_user.hasCapability('erp_post_count')", [{ name: 'system_quantity', width: 110 }, { name: 'difference', width: 100 }]),
      grid("!current_user.hasCapability('erp_post_count')"),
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
          title: { en: 'Lines', 'zh-Hans': '明细' },
        },
      },
    ],
  },
});
