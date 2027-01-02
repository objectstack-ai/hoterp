import { definePage } from '@objectstack/spec/ui';
import { linesWithShelves } from './lines.js';
import { OWN_FIELDS } from './own-fields.js';

/** The page of an issue or return is the platform's, except that Edit opens a form over it: see `linesToRead` in lines.ts. */
export const MaterialIssuePage = definePage({
  name: 'erp_material_issue',
  label: 'Issue or Return',
  type: 'record',
  object: 'erp_material_issue',
  kind: 'slotted',
  isDefault: true,
  slots: {
    details: [
      { type: 'record:details', properties: { sections: [{ group: 'issue' }, OWN_FIELDS] } },
      ...linesWithShelves({
        objectName: 'erp_material_issue_line',
        relationshipField: 'material_issue',
        columns: ['line_number', 'item', 'batch', 'shelf', 'quantity', 'base_quantity', 'material'],
      }),
    ],
  },
});
