import { definePage } from '@objectstack/spec/ui';
import { PARTS, STEPS } from './maintenance.page.js';
import { companyHeader, details, heading, onPaper } from './on-paper.js';

type Text = typeof STEPS;
const text = (content: Text, variant: 'h3' | 'body', visibleWhen?: string) => ({ type: 'element:text' as const, visibleWhen, properties: { content, variant } });

// PLATFORM-GAP: the title of `record:line_items` is a plain text, the same in every language, so each
// table has a heading of its own above it (objectstack#44946).
const table = (childObject: string, content: Text, columns: string[]) => [
  text(content, 'h3'),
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

const CANCELLED = "record.status == 'cancelled'";
const DONE = "record.status == 'done'";
const UNFINISHED = "record.status in ['open', 'in_progress']";
const RULE = '_'.repeat(18);
const LONG_RULE = '_'.repeat(84);
/** What Finish asks for, to be written by hand and entered afterwards. */
const byHand = [
  { en: `Done on: ${RULE} Hours worked: ${RULE} Signature: ${RULE}`, 'zh-Hans': `完成日期：${RULE} 工时：${RULE} 签名：${RULE}` },
  { en: `Work done: ${LONG_RULE}`, 'zh-Hans': `所做的工作：${LONG_RULE}` },
].map((content) => text(content, 'body', UNFINISHED));

/**
 * For whoever works on paper. ⛔ Never the cost. Opened by *Print Job Sheet*. The header is on every page, so it names the job: 100 steps take five.
 * A cancelled job says so, because nobody is to work by its sheet.
 */
export const MaintenanceJobSheet = definePage({
  name: 'erp_maintenance_job_sheet',
  label: 'Maintenance Job Sheet',
  type: 'record',
  object: 'erp_maintenance_job',
  ...onPaper,
  regions: [
    {
      name: 'header',
      components: [
        companyHeader,
        heading({ en: 'Maintenance Job ${record.job_number}', 'zh-Hans': '维护工单 ${record.job_number}' }, `!(${CANCELLED})`),
        heading({ en: 'Cancelled Maintenance Job ${record.job_number}', 'zh-Hans': '已取消的维护工单 ${record.job_number}' }, CANCELLED),
      ],
    },
    {
      name: 'main',
      components: [
        details(['equipment', 'subject', 'details', 'assigned_to', 'planned_for', 'due_on']),
        ...table('erp_maintenance_job_step', STEPS, ['what', 'result', 'note']),
        ...table('erp_maintenance_job_part', PARTS, ['item', 'quantity', 'unit']),
        text({ en: 'What Was Done', 'zh-Hans': '完成情况' }, 'h3', `!(${CANCELLED})`),
        ...byHand,
        details(['done_on', 'hours_worked', 'work_done'], DONE),
      ],
    },
  ],
});
