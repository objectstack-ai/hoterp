import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { reportSaved } from '../logic/production/reports-as-saved.js';
import { REPORTED_BY_HAND_REFUSALS } from '../outside/receiving.js';
import { refusals } from '../posting/refusals.js';

/** Rule 8 for a production report. ⛔ Card 7 writes in the shared text and not here. A new refusal is the one thing to add to this file. */
export const KeepReportWithDraft = defineHook({
  name: 'erp_production_report_of_draft',
  label: 'A production report changes only while it is a draft',
  object: 'erp_production_report',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  // A new one with its product is a reversal or one of the demo company, and has everything else too. No person can write the product.
  // ⛔ A receipt of outside work writes `posted_at` to all its reports at once, and what the hook adds to one goes to all of them: the product of one work order to the reports of another (#768).
  condition: P`previous == null ? record.product == null : (record.status == previous.status && record.posted_at == previous.posted_at)`,
  refusals: refusals('JUST_POSTED', 'WORK_ORDER_NOT_RELEASED', 'MADE_QUANTITY_NOT_POSSIBLE', 'OPERATION_NOT_REPORTED', ...REPORTED_BY_HAND_REFUSALS),
  runAs: 'system', // the status is read-only for a person
  handler: reportSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 5_000,
});
