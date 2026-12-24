import { definePage } from '@objectstack/spec/ui';
import { PARTS, STEPS } from './maintenance.page.js';
import { companyHeader, details, heading, onPaper } from './on-paper.js';

// PLATFORM-GAP: the title of `record:line_items` is a plain text, the same in every language, so each
// table has a heading of its own above it (objectstack#44946).
const table = (childObject: string, content: typeof STEPS, columns: string[]) => [
  { type: 'element:text' as const, properties: { content, variant: 'h3' as const } },
  {
    type: 'record:line_items' as const,
    properties: {
      childObject,
      relationshipField: 'maintenance_job',
      readonly: true,
      sort: [{ field: 'position', order: 'asc' as const }],
      columns: columns.map((name) => ({ name })),
    },
  },
];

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
        ...table('erp_maintenance_job_step', STEPS, ['what', 'result', 'note']),
        ...table('erp_maintenance_job_part', PARTS, ['item', 'quantity', 'unit']),
      ],
    },
  ],
});
