import { definePage } from '@objectstack/spec/ui';
import { companyHeader, details, heading, onPaper } from './on-paper.js';

const table = (childObject: string, columns: string[]) => ({
  type: 'record:line_items' as const,
  properties: {
    childObject,
    relationshipField: 'maintenance_job',
    readonly: true,
    sort: [{ field: 'position', order: 'asc' as const }],
    columns: columns.map((name) => ({ name })),
  },
});

/** For whoever works on paper. ⛔ Never the cost. Opened by *Print Job Sheet*. Card 7 lays it out. */
export const MaintenanceJobSheet = definePage({
  name: 'erp_maintenance_job_sheet',
  label: 'Maintenance Job Sheet',
  type: 'record',
  object: 'erp_maintenance_job',
  ...onPaper,
  regions: [
    { name: 'header', components: [companyHeader, heading({ en: 'Maintenance Job', 'zh-Hans': '维护工单' })] },
    {
      name: 'main',
      components: [
        details(['job_number', 'equipment', 'kind', 'planned_for', 'due_on', 'assigned_to', 'subject', 'details']),
        table('erp_maintenance_job_step', ['line_number', 'what', 'result', 'note']),
        table('erp_maintenance_job_part', ['line_number', 'item', 'quantity', 'unit']),
      ],
    },
  ],
});
