/**
 * Rule 411 of docs/stages/07/design.md: since when stock or accounts are open, when that is longer than Settings say. A table and not a number, because a number shows 0 where there is no day. Who may not read it does not
 * get it.
 */
export const notClosed = (of: 'stock' | 'accounts', layout: { x: number; y: number; w: number; h: number }) => ({
  id: `${of}_not_closed`, type: 'table' as const, title: of === 'stock' ? 'Stock Not Closed for Long' : 'Accounts Not Closed for Long',
  emptyState: { title: 'Closed in time' },
  dataset: `erp_${of}_open`, dimensions: ['closed_through'], values: ['open_since'], filter: { remind_from: { $lte: '{today}' } },
  // With a limit the table has no line of totals.
  options: { limit: 1 }, layout,
});
