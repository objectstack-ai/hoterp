import { definePage } from '@objectstack/spec/ui';
import { companyHeader, details, heading, onPaper, table } from './on-paper.js';

/** What goes with a job through the shop: product, quantity, operations with their instructions, and materials. Opened by *Print Job Sheet*. */
export const JobSheet = definePage({
  name: 'erp_job_sheet',
  label: 'Job Sheet',
  type: 'record',
  object: 'erp_work_order',
  ...onPaper,
  regions: [
    { name: 'header', components: [companyHeader, heading({ en: 'Job Sheet', 'zh-Hans': '派工单' })] },
    {
      name: 'main',
      components: [
        details(['order_number', 'product', 'to_make_quantity', 'start_on', 'due_on', 'product_warehouse', 'note']),
        details(['revision'], 'record.revision >= 2'),
        table(
          'erp_operations',
          { childObject: 'erp_work_order_operation', relationshipField: 'work_order', title: 'Operations', sort: ['operation_number'] },
          ['operation_number', 'name', 'work_center', 'planned_minutes', 'instructions'],
        ),
        table(
          'erp_materials',
          { childObject: 'erp_work_order_material', relationshipField: 'work_order', title: 'Materials', sort: ['line_number'] },
          ['item_code', 'item', 'required_quantity', 'base_unit', 'how_taken', 'operation', 'warehouse'],
        ),
      ],
    },
  ],
});
