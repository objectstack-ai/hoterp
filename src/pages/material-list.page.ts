import { definePage } from '@objectstack/spec/ui';
import { companyHeader, details, heading, onPaper, table } from './on-paper.js';

/** What to fetch from the warehouse for a released work order. Opened by *Print Picking List*. */
export const MaterialList = definePage({
  name: 'erp_material_list',
  label: 'Picking List',
  type: 'record',
  object: 'erp_work_order',
  ...onPaper,
  regions: [
    { name: 'header', components: [companyHeader, heading({ en: 'Picking List', 'zh-Hans': '领料清单' })] },
    {
      name: 'main',
      components: [
        details(['order_number', 'product', 'to_make_quantity', 'start_on', 'material_warehouse']),
        table(
          'erp_materials',
          { childObject: 'erp_work_order_material', relationshipField: 'work_order', title: 'Materials', sort: ['line_number'] },
          ['item_code', 'item', 'still_needed_quantity', 'base_unit', 'how_taken', 'warehouse'],
        ),
      ],
    },
  ],
});
