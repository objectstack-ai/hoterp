import { PurchaseRequest } from '../objects/purchase-request.object.js';
import { documentPage } from './trade-documents.page.js';

export const PurchaseRequestPage = documentPage({
  name: 'erp_purchase_request',
  label: 'Purchase Request',
  object: 'erp_purchase_request',
  first: 'request',
  ownFieldsOf: PurchaseRequest,
  lines: {
    objectName: 'erp_purchase_request_line',
    relationshipField: 'purchase_request',
    columns: ['line_number', 'item', 'description', 'quantity', 'unit', 'warehouse', 'needed_by', 'ordered_quantity', 'open_quantity'],
  },
});
