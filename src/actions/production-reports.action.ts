import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/**
 * Card 7: rules 114 to 121. Start and Report are on a row of *To Do*, for a phone. Their body has the system's rights: it checks that the caller may report, and
 * that a report somebody works on is their own, unless they may take care of everybody's.
 */
export const StartOperation = defineAction({
  name: 'erp_start_operation',
  label: 'Start',
  objectName: 'erp_work_order_operation',
  icon: 'play',
  type: 'script',
  order: 2,
  locations: ['record', 'record_row'],
  requiredPermissions: ['erp_report_production'],
  visible: P`record.reported == true && record.ready_quantity > 0`,
  description: 'Notes that you begin now. Report fills in the minutes from it.',
  successMessage: 'You have started at {{ record.name }}.',
  refreshAfter: true,
  ...notBuiltYet(['erp_report_production']),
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
  visible: P`record.reported == true && record.released == true`,
  description: '{{ record.name }}: enter what you made. It is posted at once.',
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
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Reports production at one operation of a released work order, and posts it at once: good pieces, scrapped pieces with a reason, and minutes. It takes the materials of the operation out of stock, and good pieces of the last operation come into stock. It cannot be edited afterwards, only reversed.',
  },
  ...notBuiltYet(['erp_report_production']),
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
  ...notBuiltYet(['erp_report_production']),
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
  confirmText: 'Post {{ record.report_number }}? It can no longer be changed then, only reversed.',
  successMessage: '{{ record.report_number }} is posted.',
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Posts a draft production report: takes the materials of the operation out of stock, brings good pieces of the last operation into stock, and changes how far the work order is. It cannot be edited afterwards, only reversed.',
  },
  ...notBuiltYet(['erp_report_production']),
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
  refreshAfter: true,
  ...notBuiltYet(['erp_manage_production_reports']),
});
