import { defineMapping } from '@objectstack/spec/data';

// Plans, then their checks, then the plans of the items. The columns belong into the manual (src/docs/erp_quality_plans.md). Keep the two the same.

const same = (...columns: [source: string, target: string][]) => columns.map(([source, target]) => ({ source, target }));

export const InspectionPlanMapping = defineMapping({
  name: 'erp_inspection_plan_spreadsheet',
  label: 'Inspection plans from a spreadsheet',
  targetObject: 'erp_inspection_plan',
  mode: 'upsert',
  upsertKey: ['name'],
  fieldMapping: same(['Name', 'name'], ['Responsible', 'responsible'], ['Look At', 'look_at_percent'], ['But at Least', 'look_at_least'], ['Instructions', 'instructions'], ['Active', 'active']),
});

export const InspectionPlanCheckMapping = defineMapping({
  name: 'erp_inspection_plan_check_spreadsheet',
  label: 'Checks of inspection plans from a spreadsheet',
  targetObject: 'erp_inspection_plan_check',
  mode: 'insert',
  fieldMapping: same(
    ['Plan', 'inspection_plan'], ['What to Check', 'what'], ['Kind', 'kind'], ['Measured In', 'unit'], ['Lowest', 'lowest'], ['Highest', 'highest'], ['Pieces', 'pieces'],
    ['Calibrated Device', 'device_needed'], ['How to Do It', 'how_to'],
  ),
});

/** Changes the plans of items that exist and nothing else of them. */
export const ItemInspectionMapping = defineMapping({
  name: 'erp_item_inspection_spreadsheet',
  label: 'Inspection plans of items from a spreadsheet',
  targetObject: 'erp_item',
  mode: 'update',
  upsertKey: ['code'],
  fieldMapping: same(['Item', 'code'], ['When Received', 'inspect_when_received'], ['When a Customer Returns It', 'inspect_when_returned'], ['When Made', 'inspect_when_made']),
});
