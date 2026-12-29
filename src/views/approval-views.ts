/**
 * The two views that the lists of orders, purchase requests and stock movements have for approvals (docs/stages/07/design.md, part 7C). They are always there, and empty while nothing is
 * switched on. `about` are the columns that say what the document is: with the number, two of the three that a phone shows, before who is asked.
 */
export const approvalViews = <D extends object>(data: D, number: string, about: string[], more: string[] = []) => {
  const columns = (then: string[]) => [{ field: number, link: true }, ...[...about, ...then, ...more].map((field) => ({ field }))];
  const sort = [{ field: 'asked_at', order: 'asc' as const }];
  return {
    waiting_for_approval: {
      label: 'Waiting for Approval', type: 'grid' as const, data, columns: columns(['asked_of', 'asked_at', 'asked_by']), sort,
      filter: [{ field: 'approval', operator: 'equals' as const, value: 'pending' }],
    },
    approved_to_go_on: {
      label: 'Approved, to Go On', type: 'grid' as const, data, columns: columns(['approved_by', 'approved_at', 'asked_by']), sort: [{ field: 'approved_at', order: 'asc' as const }],
      filter: [{ field: 'approval', operator: 'equals' as const, value: 'approved' }, { field: 'to_go_on', operator: 'equals' as const, value: true }, { field: 'status', operator: 'equals' as const, value: 'draft' }],
    },
  };
};
