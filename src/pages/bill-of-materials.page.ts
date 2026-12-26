import { definePage } from '@objectstack/spec/ui';
import { linesToRead } from './lines.js';
import { OWN_FIELDS } from './own-fields.js';

/** The page of a bill of materials is the platform's, except that Edit opens a form over it: see `linesToRead`. */
export const BillOfMaterialsPage = definePage({
  name: 'erp_bill_of_materials',
  label: 'Bill of Materials',
  type: 'record',
  object: 'erp_bill_of_materials',
  kind: 'slotted',
  isDefault: true,
  slots: {
    details: [
      { type: 'record:details', properties: { sections: [{ group: 'bill' }, OWN_FIELDS] } },
      linesToRead({
        objectName: 'erp_bill_of_materials_operation',
        relationshipField: 'bill',
        columns: ['operation_number', 'name', 'work_center', 'setup_minutes', 'minutes', 'reported', 'service'],
        title: { en: 'Operations', 'zh-Hans': '工序' },
        sortBy: 'operation_number',
      }),
      linesToRead({
        objectName: 'erp_bill_of_materials_line',
        relationshipField: 'bill',
        columns: ['line_number', 'item', 'quantity', 'waste_percent', 'how_taken', 'operation'],
        title: { en: 'Materials', 'zh-Hans': '用料' },
      }),
    ],
  },
});
