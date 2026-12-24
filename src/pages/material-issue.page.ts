import { definePage } from '@objectstack/spec/ui';
import { linesToRead } from './lines.js';

/** The page of an issue or return is the platform's, except that Edit opens a form over it: see `linesToRead`. */
export const MaterialIssuePage = definePage({
  name: 'erp_issue_or_return',
  label: 'Issue or Return',
  type: 'record',
  object: 'erp_material_issue',
  kind: 'slotted',
  isDefault: true,
  slots: {
    details: [
      { type: 'record:details', properties: { sections: [{ group: 'issue' }] } },
      linesToRead({
        objectName: 'erp_material_issue_line',
        relationshipField: 'material_issue',
        columns: ['line_number', 'item', 'batch', 'quantity', 'base_quantity', 'material'],
      }),
    ],
  },
});
