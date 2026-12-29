import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { showLate } from '../logic/money/late.js';
import { LATE } from '../posting/late.js';

/**
 * Rule 85a of docs/stages/03/design.md: the page of a draft says what the customer has overdue before anybody presses Confirm, as things are when it is opened. As the system, which the platform then hides
 * from whoever may not read the field. When it cannot be worked out, the page is there without it. ⛔ The condition is for the reason in `approval-in-advance.hook.ts`.
 */
export const ShowLateCustomer = defineHook({
  name: 'erp_sales_order_late_customer_shown',
  label: 'A draft of a sales order shows what the customer has overdue',
  object: 'erp_sales_order',
  events: ['afterFind'],
  condition: P`!has(record.ast.fields) && has(record.ast.limit) && record.ast.limit == 1`,
  texts: LATE,
  runAs: 'system',
  onError: 'log',
  handler: showLate,
  capabilities: ['api.read'],
  timeoutMs: 10_000,
});
