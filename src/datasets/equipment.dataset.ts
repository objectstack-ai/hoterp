import { defineDataset } from '@objectstack/spec/ui';

export const EquipmentDataset = defineDataset({
  name: 'erp_equipment',
  label: 'Equipment',
  object: 'erp_equipment',
  dimensions: [
    { name: 'equipment_group', field: 'equipment_group', type: 'lookup', label: 'Group', description: 'The group of the machine.', synonyms: ['category'] },
    { name: 'responsible', field: 'responsible', type: 'lookup', label: 'Maintained By', description: 'Who gets its fault reports.', synonyms: ['person responsible'] },
    { name: 'active', field: 'active', type: 'boolean', label: 'Active', description: 'Whether the machine is still used.', synonyms: ['in use'] },
  ],
  measures: [
    // Counted by the moment, which only these have: the list that the number opens shows it beside the name of the machine.
    {
      name: 'meters', aggregate: 'count', field: 'meter_unit', label: 'Meters', description: 'How many machines have a meter.', synonyms: ['readings'],
    },
    {
      name: 'standing_still', aggregate: 'count', field: 'standing_still_since', label: 'Machines Standing Still', description: 'How many machines cannot be used now.', synonyms: ['machines down'],
    },
  ],
});
