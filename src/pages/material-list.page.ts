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
        // A material has no shelf: the lines of the issues that are entered and not posted have one. As somebody walks past the shelves, what is on none first: rule 382 of
        // docs/stages/07/design.md. Only from warehouses that have shelves; without such lines the table is not there.
        table(
          'erp_from_shelves',
          {
            childObject: 'erp_material_issue_line', relationshipField: 'material_issue.work_order', title: 'On Issues Not Posted Yet', sort: ['shelf_place', 'line_number'],
            only: [
              { field: 'material_issue.status', operator: 'in', value: ['draft'] },
              { field: 'material_issue.kind', operator: 'in', value: ['issue'] },
              { field: 'material_issue.warehouse.has_shelves', operator: 'equals', value: true },
            ],
            hideEmpty: true,
          },
          ['shelf', 'item_code', 'item', 'batch', 'quantity', 'unit', 'material_issue'],
        ),
      ],
    },
  ],
});
