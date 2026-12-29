import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { showDepositMissing } from '../logic/money/deposit-first.js';

/**
 * Rule 61a of docs/stages/03/design.md: the page of an order says what is missing of its deposit, as things are when it is opened. It asks as the reader: ⛔ as the system it would answer for an order that they may not open.
 * When it cannot be worked out, the page is there without it.
 *
 * ⛔ The condition is what the page asks: one row with all its fields. When an order is deleted, the platform reads what belongs to it, and would then look for a row that was never stored.
 */
export const ShowDepositMissing = defineHook({
  name: 'erp_order_deposit_shown',
  label: 'An order shows what is missing of its deposit',
  object: 'erp_order_deposit',
  events: ['afterFind'],
  condition: P`!has(record.ast.fields) && has(record.ast.limit) && record.ast.limit == 1`,
  onError: 'log',
  handler: showDepositMissing,
  capabilities: ['api.read'],
  timeoutMs: 10_000,
});
