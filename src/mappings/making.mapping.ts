import { defineMapping } from '@objectstack/spec/data';
import { same, unit } from './master-data.mapping.js';

/**
 * Work centers, and bills of materials in three files, because an import fills one object: the bills, then their operations, then their materials. The last two name
 * the bill by its name, such as `DESK · 1`, and a material names its operation by the operation's name. Each has the columns of a template in the manual. Card 4 of
 * stage 4 owns this file.
 */
export const WorkCenterMapping = defineMapping({
  name: 'erp_work_center_spreadsheet',
  label: 'Work centers from a spreadsheet',
  targetObject: 'erp_work_center',
  mode: 'upsert',
  upsertKey: ['code'],
  fieldMapping: same(['Code', 'code'], ['Name', 'name'], ['Hourly Rate', 'hourly_rate'], ['Supplier', 'supplier'], ['Note', 'note'], ['Active', 'active']),
});

/** The program numbers the versions, so importing a file twice makes two of each bill. */
export const BillOfMaterialsMapping = defineMapping({
  name: 'erp_bill_of_materials_spreadsheet',
  label: 'Bills of materials from a spreadsheet',
  targetObject: 'erp_bill_of_materials',
  mode: 'insert',
  fieldMapping: same(['Product', 'item'], ['Makes', 'makes'], ['May Make More By', 'may_exceed_percent'], ['Note', 'note']),
});

export const BillOperationMapping = defineMapping({
  name: 'erp_bill_of_materials_operation_spreadsheet',
  label: 'Operations of bills of materials from a spreadsheet',
  targetObject: 'erp_bill_of_materials_operation',
  mode: 'upsert',
  upsertKey: ['bill', 'operation_number'],
  fieldMapping: same(
    ['Bill of Materials', 'bill'], ['Number', 'operation_number'], ['Name', 'name'], ['Work Center', 'work_center'], ['Setup Minutes', 'setup_minutes'],
    ['Minutes', 'minutes'], ['Reported', 'reported'], ['Service', 'service'], ['Inspection Plan', 'plan'], ['Instructions', 'instructions'],
  ),
});

/** Lines have no key of their own: importing a file twice adds them twice. */
export const BillLineMapping = defineMapping({
  name: 'erp_bill_of_materials_line_spreadsheet',
  label: 'Materials of bills of materials from a spreadsheet',
  targetObject: 'erp_bill_of_materials_line',
  mode: 'insert',
  fieldMapping: [
    ...same(['Bill of Materials', 'bill'], ['Item', 'item'], ['Quantity', 'quantity']),
    unit('Unit', 'unit'),
    ...same(['Waste', 'waste_percent'], ['How It Is Taken', 'how_taken'], ['Operation', 'operation']),
  ],
});
