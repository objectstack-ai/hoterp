/** Rule 403 of docs/stages/07/design.md: what a closing was made over, on both kinds of closing. Who did it is who made the closing. */
export const PASSED_OVER = {
  closed_anyway: {
    type: 'boolean' as const, label: 'Closed Anyway', defaultValue: false,
    inlineHelpText: 'Tick it only when the closing was refused for differences, for corrections that are not posted or for a check that was not done. It is kept that you closed all the same.',
  },
  open_differences: { type: 'number' as const, label: 'Differences Open', scale: 0, readonly: true, inlineHelpText: 'How many numbers were not what the ledger gives when it was closed.' },
  open_corrections: { type: 'number' as const, label: 'Corrections Not Posted', scale: 0, readonly: true, inlineHelpText: 'How many drafts that correct a document were not posted when it was closed.' },
  not_checked: { type: 'boolean' as const, label: 'Not Checked', readonly: true, defaultValue: false, inlineHelpText: 'The last check had failed or did not end, so nobody knew.' },
};
