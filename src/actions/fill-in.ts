import { refusals } from '../posting/refusals.js';

/**
 * What the buttons *Fill in Batches* and *Fill In* say, of whatever document. They are one action body: where the warehouse of a draft has shelves the button is called *Fill In* and fills in these too (rule 385 of
 * docs/stages/07/design.md). A label cannot depend on the record, so there are two buttons, and one of them is shown.
 */
const shared = {
  icon: 'layers',
  type: 'script' as const,
  locations: ['record' as const],
  refreshAfter: true,
  capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const],
  timeoutMs: 30_000,
};
export const BATCHES = {
  ...shared,
  label: 'Fill in Batches',
  description: 'Splits each line without a batch over the batches on hand, the one that expires first coming first.',
  successMessage: 'Batches are filled in.',
  outcomeMessages: {
    partly: 'Not every line has a batch. Lines still without one: {{ result.left }}.',
    nothing: 'No line needs a batch.',
  },
};
export const SHELVES = {
  ...shared,
  label: 'Fill In',
  description: 'Splits each line without a batch or a shelf over what is there: the batch that expires first, then what is not on a shelf, then in walking order.',
  successMessage: 'Batches and shelves are filled in.',
  outcomeMessages: {
    partly: 'There is not enough for every line. Lines with too little: {{ result.left }}.',
    nothing: 'Every line says where its goods are taken from.',
  },
  // It changes a draft and nothing else, so no person is asked first.
  ai: {
    exposed: true,
    requiresConfirmation: false,
    description:
      'Fills in the batch and the shelf of each line of a draft that takes goods from a warehouse with shelves, by what is there: the batch that expires first, then what is not on a shelf, then shelf by shelf in walking order. It splits a line when one place has not enough, and leaves what a line names already. It moves and posts nothing: the draft stays a draft for a person to post. When it answers `partly`, there is too little for the lines in `left`.',
  },
};
export const FILLING_REFUSALS = refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'ALREADY_POSTED', 'NOTHING_TO_FILL', 'TOO_MANY_LINES');
/** For an issue or a transfer, which can wait for an approval (rule 346). */
export const FILLING_MOVEMENT_REFUSALS = refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'ALREADY_POSTED', 'NOTHING_TO_FILL', 'TOO_MANY_LINES', 'WAITS_FOR_APPROVAL');
/** For a delivery and a return to a supplier, which can be without a warehouse and have lines for no line of their order. */
export const FILLING_TRADE_REFUSALS = refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'ALREADY_POSTED', 'NOTHING_TO_FILL', 'TOO_MANY_LINES', 'WAREHOUSE_MISSING', 'ORDER_LINE_MISSING');
