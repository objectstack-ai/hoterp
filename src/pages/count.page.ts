import { definePage } from '@objectstack/spec/ui';
import { linesToRead } from './lines.js';
import { OWN_FIELDS } from './own-fields.js';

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
/** Those of conversions take goods out and bring others in: rule 361 of docs/stages/07/design.md. */
const draftConversions = {
  type: 'record:related_list' as const,
  visibleWhen: "record.status == 'draft'",
  properties: {
    objectName: 'erp_conversion',
    relationshipField: 'warehouse',
    relationshipValueField: 'warehouse',
    filter: [{ field: 'status', operator: 'equals' as const, value: 'draft' }],
    columns: ['conversion_number', 'conversion_date', 'note', 'created_by'],
    sort: [{ field: 'created_at', order: 'desc' as const }],
    limit: 5,
    title: { en: 'Conversion Drafts', 'zh-Hans': '转换草稿' },
  },
};
/** Rule 217 of docs/stages/06-quality/design.md: goods that wait or are held are counted with the rest, and often stand somewhere else. Pieces that an operation still has are in no stock. */
const setAside = (objectName: string, status: string[], columns: string[], title: { en: string; 'zh-Hans': string }) => ({
  type: 'record:related_list' as const,
  visibleWhen: "record.status == 'draft'",
  properties: {
    objectName,
    relationshipField: 'warehouse',
    relationshipValueField: 'warehouse',
    filter: [{ field: 'status', operator: 'in' as const, value: status }, { field: 'operation', operator: 'is_null' as const }],
    columns, // a phone shows the first four
    sort: [{ field: columns[0], order: 'asc' as const }],
    limit: 10,
    title,
  },
});

/**
 * The page of a count. Rule 22 takes an ordinary movement as having happened when it was posted, so what already left or came in on
 * paper is posted before the counting: the page lists the warehouse's draft movements and conversions above the count, and then what waits for inspection or is held there.
 *
 * While the count is a draft, who counts types the quantities into a grid on the page and saves every few lines. Who may post it finds Post
 * and Work Out Differences on the page, and they must not stand beside quantities that are not saved. They read the lines, with what the
 * system held and the difference, and enter quantities with Edit: see `linesToRead`. Afterwards everyone reads them.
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
            en: 'Goods that have already come in or gone out must be posted before you count. Otherwise the count takes them for a difference. Count goods that wait for inspection or are held as well. Do not count pieces that an operation still has.',
            'zh-Hans': '已经入库或出库的货物，要先过账再盘点，否则盘点会把它们算成差异。待检和已扣留的货物也要盘点，还在工序上的在制品不要盘点。',
          },
          dismissible: true,
        },
      },
      // A phone cuts these titles off after some seven letters, so they differ from the first one on.
      draftsWith('from_warehouse', { en: 'Outgoing Drafts', 'zh-Hans': '出库草稿' }),
      draftsWith('to_warehouse', { en: 'Incoming Drafts', 'zh-Hans': '入库草稿' }),
      draftConversions,
      setAside('erp_inspection', ['open', 'in_progress'], ['inspection_number', 'item', 'quantity', 'where_they_stand', 'batch', 'shelf', 'status'], { en: 'Waiting for Inspection', 'zh-Hans': '待检的货物' }),
      setAside('erp_hold', ['open'], ['hold_number', 'item', 'left_quantity', 'where_they_stand', 'batch', 'shelf', 'what_is_wrong'], { en: 'Held Goods', 'zh-Hans': '已扣留的货物' }),
    ],
    details: [
      { type: 'record:details', properties: { sections: [{ group: 'count' }, OWN_FIELDS] } },
      {
        type: 'record:line_items',
        visibleWhen: "record.status == 'draft' && !current_user.hasCapability('erp_post_count')",
        properties: {
          childObject: 'erp_stock_count_line',
          relationshipField: 'stocktake',
          // Narrow enough that the item and the quantity are on a phone together.
          columns: [
            { name: 'item', width: 140 },
            { name: 'counted_quantity', width: 90 },
            { name: 'batch', width: 140 },
            { name: 'shelf', width: 140 },
            { name: 'scanned_barcode', width: 120 },
          ],
          sort: [{ field: 'line_number', order: 'asc' }],
        },
      },
      linesToRead(
        {
          objectName: 'erp_stock_count_line',
          relationshipField: 'stocktake',
          // A phone shows the first four.
          columns: ['item', 'batch', 'shelf', 'counted_quantity', 'difference', 'system_quantity', 'counted_on', 'line_number'],
        },
        "record.status == 'posted' || current_user.hasCapability('erp_post_count')",
      ),
    ],
  },
});
