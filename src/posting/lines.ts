import type { RefusalCode } from './refusals.js';

/** What these checks may refuse with: an action that posts what its lines say declares them. */
export const LINE_REFUSALS = [
  'NO_LINES',
  'TOO_MANY_LINES',
  'ITEM_INACTIVE',
  'BATCH_MISSING',
  'BATCH_NOT_USED',
  'BATCH_OF_ANOTHER_ITEM',
  'BATCH_EXPIRED',
  'BATCH_EXPIRED_SINCE',
  'QUANTITY_NOT_ABOVE_ZERO',
  'UNIT_NOT_OF_ITEM',
  'UNIT_HOLDS_OTHERWISE',
  'TOO_MANY_DECIMALS',
  'NOT_WHOLE',
  'ROUNDS_TO_ZERO',
] satisfies RefusalCode[];
