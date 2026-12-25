import { defineMapping } from '@objectstack/spec/data';
import { UNIT_CODES } from './units.js';

// Groups, machines and the calendar a company keeps today. The columns belong into the manual (src/docs/erp_maintenance_start.md). Keep the two the same.

const same = (...columns: [source: string, target: string][]) => columns.map(([source, target]) => ({ source, target }));

export const EquipmentGroupMapping = defineMapping({
  name: 'erp_equipment_group_spreadsheet',
  label: 'Equipment groups from a spreadsheet',
  targetObject: 'erp_equipment_group',
  mode: 'upsert',
  upsertKey: ['name'],
  fieldMapping: same(['Name', 'name']),
});

export const EquipmentMapping = defineMapping({
  name: 'erp_equipment_spreadsheet',
  label: 'Equipment from a spreadsheet',
  targetObject: 'erp_equipment',
  mode: 'upsert',
  upsertKey: ['code'],
  fieldMapping: [
    ...same(
      ['Code', 'code'], ['Name', 'name'], ['Group', 'equipment_group'], ['Place', 'place'], ['Maintained By', 'responsible'], ['Maker', 'maker'], ['Model', 'model'],
      ['Serial Number', 'serial_number'], ['Bought On', 'bought_on'], ['Supplier', 'supplier'], ['Under Warranty Until', 'warranty_until'], ['Note', 'note'], ['Active', 'active'],
    ),
    { source: 'Unit of the Meter', target: 'meter_unit', transform: 'map', params: { valueMap: UNIT_CODES } },
  ],
});

export const MaintenancePlanMapping = defineMapping({
  name: 'erp_maintenance_plan_spreadsheet',
  label: 'Maintenance plans from a spreadsheet',
  targetObject: 'erp_maintenance_plan',
  mode: 'upsert',
  upsertKey: ['equipment', 'name'],
  fieldMapping: same(
    ['Machine', 'equipment'], ['Name', 'name'], ['Every', 'every'], ['Unit of Time', 'every_unit'], ['Counted From', 'counted_from'], ['First Due On', 'first_due_on'],
    ['Make the Job Days Before', 'days_before'], ['Technician', 'technician'], ['Certificate Required', 'certificate_required'], ['Or Every Run Of', 'every_run'], ['First Due at the Run', 'first_due_run'],
    ['Make the Job at Less Run', 'run_before'], ['Instructions', 'instructions'], ['Active', 'active'],
  ),
});

export const MaintenancePlanStepMapping = defineMapping({
  name: 'erp_maintenance_plan_step_spreadsheet',
  label: 'Steps of maintenance plans from a spreadsheet',
  targetObject: 'erp_maintenance_plan_step',
  mode: 'insert',
  fieldMapping: same(['Plan', 'maintenance_plan'], ['What to Do or Check', 'what']),
});

export const MaintenancePlanPartMapping = defineMapping({
  name: 'erp_maintenance_plan_part_spreadsheet',
  label: 'Parts of maintenance plans from a spreadsheet',
  targetObject: 'erp_maintenance_plan_part',
  mode: 'insert',
  fieldMapping: [
    ...same(['Plan', 'maintenance_plan'], ['Item', 'item'], ['Quantity', 'quantity']),
    { source: 'Unit', target: 'unit', transform: 'map', params: { valueMap: UNIT_CODES } },
  ],
});
