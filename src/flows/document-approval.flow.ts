import { P } from '@objectstack/spec';
import { defineFlow } from '@objectstack/spec/automation';

/**
 * Asks for the approval of a document that an asking button has made *pending* (docs/stages/07/design.md, part 7C). The first answer of those in `asked_of` counts. ⛔ What was approved is what
 * the flow started with, and not the field as it stands then.
 */
const approvalOf = (object: string, label: string) =>
  defineFlow({
    name: `${object}_approval`,
    label: `Approval of a ${label}`,
    description: `Asks the approvers of a ${label.toLowerCase()} and writes down what they answer.`,
    type: 'record_change',
    status: 'active',
    runAs: 'system',
    nodes: [
      {
        id: 'start',
        type: 'start',
        label: 'Somebody is asked',
        config: { objectName: object, triggerType: 'record-after-update', condition: P`record.approval == 'pending' && record.asked_at != previous.asked_at` },
      },
      {
        id: 'decide',
        type: 'approval',
        label: 'Approve',
        config: {
          approvers: [{ type: 'field', value: 'asked_of' }],
          behavior: 'first_response',
          excludeSubmitter: true,
          // Rule 344: whoever asked can be away. From 19.1.0 on the platform tells them also when an administrator recalls: two sentences of *Ask for an Approval* in erp_setup_approvals, in both languages, go with that version.
          recallBy: 'record_editors',
          lockRecord: true,
          approvalStatusField: 'approval',
          restorePriorValues: false,
          onEmptyApprovers: 'admin_rescue',
        },
      },
      {
        id: 'answer',
        type: 'get_record',
        label: 'Who approved it',
        config: { objectName: 'sys_approval_action', filter: { request_id: P`decide.requestId`, action: 'approve' }, outputVariable: 'approval' },
      },
      {
        id: 'keep',
        type: 'update_record',
        label: 'Keep what was approved',
        config: {
          objectName: object,
          filter: { id: P`record.id` },
          fields: { approved_version: P`record.asked_version`, approved_by: P`approval.actor_id`, approved_at: P`approval.created_at`, to_go_on: true },
        },
      },
      { id: 'end', type: 'end', label: 'End' },
    ],
    edges: [
      { id: 'start_decide', source: 'start', target: 'decide', type: 'default' },
      { id: 'approved', source: 'decide', target: 'answer', type: 'default', label: 'approve' },
      { id: 'answer_keep', source: 'answer', target: 'keep', type: 'default' },
      { id: 'refused', source: 'decide', target: 'end', type: 'default', label: 'reject' },
      { id: 'keep_end', source: 'keep', target: 'end', type: 'default' },
    ],
  });

export const SalesOrderApproval = approvalOf('erp_sales_order', 'Sales Order');
export const PurchaseOrderApproval = approvalOf('erp_purchase_order', 'Purchase Order');
export const PurchaseRequestApproval = approvalOf('erp_purchase_request', 'Purchase Request');
export const StockMovementApproval = approvalOf('erp_stock_movement', 'Stock Movement');
