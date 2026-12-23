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
  },
});
