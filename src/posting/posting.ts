import type { RefusalCode } from './refusals.js';

/** What the posting routine (src/logic/stock/posting.ts) may refuse with: every action that posts declares these. */
export const POSTING_REFUSALS = [
  'WAREHOUSE_INACTIVE',
  'DATE_IN_FUTURE',
  'NOT_ENOUGH_STOCK',
  'NOT_ENOUGH_STOCK_THEN',
  'PERIOD_CLOSED',
  'STOCK_BUSY',
  'ITEM_CHANGED',
  'SERVICE_NOT_IN_STOCK',
  'RESERVED_FOR_OTHERS',
  'BATCH_BLOCKED',
  'SHELF_NOT_POSSIBLE',
  'SHELF_ON_LINE',
] satisfies RefusalCode[];
