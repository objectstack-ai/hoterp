/** What is said of a customer who is late, at Confirm of an order and on the page of its draft: rule 85a of docs/stages/03/design.md. A line for each currency. It is only shown and never kept, so it is in the language of whoever reads it. */
export const LATE = {
  overdue: { message: '{{overdue}} {{currency}} overdue, the longest for {{days}} days.', params: ['overdue', 'currency', 'days'], locale: 'caller' as const },
  overdue_and_not_used: {
    message: '{{overdue}} {{currency}} overdue, the longest for {{days}} days. Not used yet: {{not_used}} {{currency}}.', params: ['overdue', 'currency', 'days', 'not_used'], locale: 'caller' as const,
  },
};

/** The answers of Confirm, and each of them once more with what is overdue behind it. `plain` stands before it where Confirm says nothing of its own. */
export const withLate = <T extends Record<string, string>>(answers: T, plain: string, late: string): Record<string, string> => ({
  ...answers,
  late: plain + late,
  ...Object.fromEntries(Object.entries(answers).map(([outcome, said]) => [`${outcome}_and_late`, `${said}\n${late}`])),
});
