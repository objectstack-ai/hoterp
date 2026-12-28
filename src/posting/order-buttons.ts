import { ON_ORDER_REFUSALS } from '../outside/ordering.js';
import { POSTING_REFUSALS } from './posting.js';

/** What the functions for the buttons of orders and the posting routine may refuse with. Every such button declares them, because the platform asks for each code that is in its script. */
export const ORDER_BUTTON_REFUSALS = [
  ...POSTING_REFUSALS,
  'DOCUMENT_NOT_FOUND',
  'NOT_ALLOWED',
  'DOCUMENT_BUSY',
  'ORDER_IS_DRAFT',
  'ORDER_ALREADY_CONFIRMED',
  'ORDER_IS_CLOSED',
  'ORDER_IS_CANCELLED',
  'WAITS_FOR_APPROVAL',
  ...ON_ORDER_REFUSALS,
] as const;
