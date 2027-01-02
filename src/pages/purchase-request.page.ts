import { PurchaseRequest } from '../objects/purchase-request.object.js';
import { linesByState } from './lines.js';
import { documentPage } from './trade-documents.page.js';

export const PurchaseRequestPage = documentPage({
  name: 'erp_purchase_request',
  label: 'Purchase Request',
  object: PurchaseRequest,
  first: 'request',
  // What is ordered and open says nothing before it is submitted.
  lines: linesByState({ objectName: 'erp_purchase_request_line', relationshipField: 'purchase_request' }, [
    { when: "record.status in ['draft', 'rejected']", columns: ['line_number', 'item', 'description', 'quantity', 'unit', 'needed_by', 'warehouse'] },
    { when: "!(record.status in ['draft', 'rejected'])", columns: ['line_number', 'item', 'description', 'quantity', 'unit', 'needed_by', 'ordered_quantity', 'open_quantity', 'warehouse'] },
  ]),
  canWait: true,
});
