import { defineHook } from '@objectstack/spec/data';
import { keepStockClosed } from '../logic/accounts/closing.js';
import { refusals } from '../posting/refusals.js';

/** Rule 87 of docs/stages/03/design.md: stock is not reopened to a day before the accounts are. In one transaction with the new entry, which waits for whoever closes the accounts. */
export const KeepStockClosed = defineHook({
  name: 'erp_stock_stays_closed',
  label: 'Stock stays closed as long as the accounts are',
  object: 'erp_stock_closing',
  events: ['beforeInsert'],
  runAs: 'system', // who closes stock may not read the closings of the accounts
  refusals: refusals('STOCK_STAYS_CLOSED', 'CLOSING_OF_ANOTHER_COMPANY'),
  handler: keepStockClosed,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});
