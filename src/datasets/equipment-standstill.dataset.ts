import { defineDataset } from '@objectstack/spec/ui';

/** Rule 171: the rounded hours are added up, and all of them count in the month in which the standstill began, in the organization's time zone. */
export const EquipmentStandstillDataset = defineDataset({
  name: 'erp_equipment_standstill',
  label: 'Standstills',
  object: 'erp_equipment_standstill',
  include: ['equipment'],
  dimensions: [
    { name: 'equipment', field: 'equipment', type: 'lookup', label: 'Machine', description: 'The machine that stood still.', synonyms: ['equipment'] },
    { name: 'equipment_code', field: 'equipment.code', type: 'string', label: 'Code', description: 'The code of the machine.', synonyms: ['machine code'] },
    { name: 'month', field: 'started_at', type: 'date', dateGranularity: 'month', label: 'Month', description: 'The month in which it began.', synonyms: ['period'] },
    { name: 'started_at', field: 'started_at', type: 'date', label: 'From', description: 'The day on which it began.', synonyms: ['began'] },
    { name: 'cause', field: 'cause', type: 'string', label: 'Cause', description: 'Breakdown, maintenance or other.', synonyms: ['reason'] },
  ],
  measures: [
    { name: 'hours', aggregate: 'sum', field: 'hours', format: '0,0.00', label: 'Hours', description: 'The time that passed, nights and weekends included.', synonyms: ['downtime'] },
    { name: 'standstills', aggregate: 'count', label: 'Standstills', description: 'How often it stood still.', synonyms: ['stops'] },
    {
      name: 'breakdowns', aggregate: 'count', filter: { cause: 'breakdown' }, label: 'Breakdowns', description: 'How often a breakdown was the cause.', synonyms: ['failures'],
    },
  ],
});
