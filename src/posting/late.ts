/** What is said of a customer who is late, at Confirm of an order and on the page of its draft: rule 85a of docs/stages/03/design.md. A line for each currency. */
export const LATE = {
  overdue: { message: '{{overdue}} {{currency}} overdue, the longest for {{days}} days.', params: ['overdue', 'currency', 'days'] },
  overdue_and_not_used: {
    message: '{{overdue}} {{currency}} overdue, the longest for {{days}} days. Not used yet: {{not_used}} {{currency}}.', params: ['overdue', 'currency', 'days', 'not_used'],
  },
};
