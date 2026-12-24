import { definePage } from '@objectstack/spec/ui';
import { companyHeader, details, heading, linesOf, onPaper } from './on-paper.js';

/** What goes with a job through the shop: product, quantity, operations with their instructions, and materials. Opened by *Print Job Sheet*. */
export const JobSheet = definePage({
  name: 'erp_job_sheet',
  label: 'Job Sheet',
  type: 'record',
  object: 'erp_work_order',
  ...onPaper,
  regions: [
    { name: 'header', components: [companyHeader, heading('Job Sheet')] },
    {
      name: 'main',
      components: [
        details(['order_number', 'product', 'to_make_quantity', 'start_on', 'due_on', 'product_warehouse', 'note']),
        details(['revision'], 'record.revision >= 2'),
        linesOf('erp_work_order_operation', 'work_order', ['operation_number', 'name', 'work_center', 'planned_minutes', 'instructions'], { title: 'Operations', sortBy: 'operation_number' }),
        linesOf('erp_work_order_material', 'work_order', ['line_number', 'item_code', 'item', 'required_quantity', 'how_taken', 'operation', 'warehouse'], { title: 'Materials' }),
      ],
    },
  ],
});
