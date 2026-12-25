import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { postDraftReport, reportOperation, reverseReport, startOperation, stopWork } from '../logic/production/report-buttons.js';
import { ONLY_RECEIVED_REFUSALS } from '../outside/receiving.js';
import { SENT_REFUSALS } from '../outside/sending.js';
import { POSTING_REFUSALS } from '../posting/posting.js';
import { refusals, type RefusalCode } from '../posting/refusals.js';
import { WORK_ORDER_REFUSALS } from '../production/work-orders.js';

/** What a button here may refuse with: these codes, and those of the functions that all of them use. */
const mayRefuse = (...codes: RefusalCode[]) => refusals(...new Set<RefusalCode>([...POSTING_REFUSALS, ...WORK_ORDER_REFUSALS, 'NOT_ALLOWED', 'DOCUMENT_BUSY', ...codes]));
/** Posting a report. */
const postingMayRefuse = mayRefuse(
  ...ONLY_RECEIVED_REFUSALS, ...SENT_REFUSALS,
  'ALREADY_POSTED', 'OPERATION_NOT_REPORTED', 'MADE_QUANTITY_NOT_POSSIBLE', 'MINUTES_NOT_POSSIBLE', 'SCRAP_REASON_MISSING', 'REPORT_IS_EMPTY',
  'BATCH_NUMBER_NOT_USED', 'MORE_THAN_GIVEN', 'MORE_THAN_WANTED', 'MATERIALS_MISSING',
);

/** Start and Report are on a row of *To Do*, for a phone. */
export const StartOperation = defineAction({
  name: 'erp_start_operation',
  label: 'Start',
  objectName: 'erp_work_order_operation',
  icon: 'play',
  type: 'script',
  order: 2,
  locations: ['record', 'record_row'],
  requiredPermissions: ['erp_report_production'],
  // What a supplier does is reported by its receipt, and the refusal is for whoever presses all the same.
  visible: P`record.reported == true && record.service == null && record.ready_quantity > 0`,
  description: 'Notes that you begin now. Report fills in the minutes from it.',
  successMessage: 'You have started at {{ record.name }}.',
  outcomeMessages: { started_before: 'You had already started at {{ record.name }}, so nothing has changed.' },
  refreshAfter: true,
  refusals: mayRefuse('OPERATION_NOT_REPORTED', ...ONLY_RECEIVED_REFUSALS),
  handler: startOperation,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const ReportOperation = defineAction({
  name: 'erp_report_operation',
  label: 'Report',
  objectName: 'erp_work_order_operation',
  icon: 'clipboard-check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record', 'record_row'],
  requiredPermissions: ['erp_report_production'],
  // Also with nothing ready: a report for it takes the materials that are owed.
  visible: P`record.reported == true && record.service == null && record.released == true`,
  description: '{{ record.name }}: enter what you made. It is posted at once, with the date of today.',
  submitText: 'Report',
  params: [
    { name: 'good_quantity', label: 'Good', type: 'number', defaultValue: 0 },
    { name: 'scrapped_quantity', label: 'Scrapped', type: 'number', defaultValue: 0 },
    { field: 'scrap_reason', objectOverride: 'erp_production_report', helpText: 'Only when pieces were scrapped.' },
    { name: 'minutes', label: 'Minutes', type: 'number', helpText: 'Leave empty to take the time since Start.' },
    { name: 'batch_number', label: 'Batch Number', type: 'text', helpText: "For the last operation of a product kept in batches. Leave empty for the work order's number." },
    { name: 'done_by', label: 'Done By', type: 'text', helpText: 'If somebody else did the work.' },
    { name: 'report_anyway', label: 'Report Anyway', type: 'boolean', defaultValue: false, helpText: 'Although the stock does not have all the materials. The next report takes the rest.' },
  ],
  successMessage: '{{ result.report_number }} is posted.',
  outcomeMessages: {
    count_again: '{{ result.report_number }} is posted. What it moved may already have been part of a count, so count these again: {{ result.count_again }}.',
    expiry: '{{ result.report_number }} is posted. Batch {{ result.batch }} was to expire on {{ result.was }}. It was made on {{ result.made_on }}, so it expires on {{ result.expires_on }}.',
    count_again_and_expiry:
      '{{ result.report_number }} is posted. Batch {{ result.batch }} was to expire on {{ result.was }}. It was made on {{ result.made_on }}, so it expires on {{ result.expires_on }}. What the report moved may already have been part of a count, so count these again: {{ result.count_again }}.',
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Reports production at one operation of a released work order, and posts it at once: good pieces, scrapped pieces with a reason, and minutes. It takes the materials of the operation out of stock, and good pieces of the last operation come into stock. It cannot be edited afterwards, only reversed.',
  },
  refusals: postingMayRefuse,
  handler: reportOperation,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const StopWork = defineAction({
  name: 'erp_stop_work',
  label: 'Stop',
  objectName: 'erp_production_report',
  icon: 'square',
  type: 'script',
  order: 2,
  locations: ['record', 'record_row'],
  requiredPermissions: ['erp_report_production'],
  visible: P`record.status == 'draft' && record.started_at != null`,
  confirmText: 'Stop without a report? What was started is forgotten.',
  successMessage: 'Stopped.',
  refreshAfter: true,
  refusals: mayRefuse('ALREADY_POSTED', 'NOT_STARTED', 'STARTED_BY_ANOTHER'),
  handler: stopWork,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const PostProductionReport = defineAction({
  name: 'erp_post_production_report',
  label: 'Post',
  objectName: 'erp_production_report',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_report_production'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Post {{ record.report_number }} with the date it has? It can no longer be changed then, only reversed.',
  successMessage: '{{ record.report_number }} is posted.',
  outcomeMessages: {
    count_again: '{{ record.report_number }} is posted. What it moved may already have been part of a count, so count these again: {{ result.count_again }}.',
    expiry: '{{ record.report_number }} is posted. Batch {{ result.batch }} was to expire on {{ result.was }}. It was made on {{ result.made_on }}, so it expires on {{ result.expires_on }}.',
    count_again_and_expiry:
      '{{ record.report_number }} is posted. Batch {{ result.batch }} was to expire on {{ result.was }}. It was made on {{ result.made_on }}, so it expires on {{ result.expires_on }}. What the report moved may already have been part of a count, so count these again: {{ result.count_again }}.',
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Posts a draft production report: takes the materials of the operation out of stock, brings good pieces of the last operation into stock, and changes how far the work order is. It cannot be edited afterwards, only reversed.',
  },
  refusals: postingMayRefuse,
  handler: postDraftReport,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const ReverseProductionReport = defineAction({
  name: 'erp_reverse_production_report',
  label: 'Reverse',
  objectName: 'erp_production_report',
  icon: 'undo-2',
  type: 'script',
  order: 9,
  locations: ['record'],
  requiredPermissions: ['erp_manage_production_reports'],
  visible: P`record.status == 'posted'`,
  description: 'Takes the pieces off the order again, and brings back the materials that the report took.',
  submitText: 'Reverse',
  params: [{ name: 'report_date', label: 'Date', type: 'date', helpText: 'Leave empty for today. Not earlier than the report and not later than today.' }],
  successMessage: '{{ record.report_number }} is reversed by {{ result.report_number }}.',
  outcomeMessages: {
    count_again:
      '{{ record.report_number }} is reversed by {{ result.report_number }}. It may already have been part of a count, so count these again: {{ result.count_again }}.',
  },
  refreshAfter: true,
  refusals: mayRefuse('NOT_POSTED', 'ALREADY_REVERSED', 'IS_A_REVERSAL', 'REVERSED_TOO_EARLY', 'MORE_THAN_GIVEN', 'LESS_USED_THAN_ZERO', ...ONLY_RECEIVED_REFUSALS, ...SENT_REFUSALS),
  handler: reverseReport,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
