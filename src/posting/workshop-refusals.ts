import { MORE } from './order-refusals.js';

/**
 * What the pieces at an operation add to the refusals of stage 6, part 6Q-2, by rule of docs/stages/06-quality/design.md. `refusals.ts` puts them together with those of the other
 * stages. What this part adds to a code of an earlier stage is a reason there: `plan_inactive` of BILL_NOT_ACTIVATED and WORK_ORDER_NOT_READY, `plan` of OPERATION_STAYS,
 * `not_passed_on` of MORE_THAN_GIVEN, `pieces` of REVERSED_TOO_EARLY, `issue` and `raised_rework` of HELD_LINE_STAYS.
 */
export const WORKSHOP_REFUSALS = {
  // 201: a plan that operations name
  INSPECTION_PLAN_OF_OPERATIONS: {
    message: '{{plan}} stays as it is.',
    status: 409,
    params: ['plan', 'bills', 'orders', 'count'],
    reasons: {
      // bills: 'DESK · 2, TOP · 1'
      bills: { message: '{{plan}} stays active, because operations of these bills of materials are inspected by it: {{bills}}. Take it off the drafts, and activate a new version without it for the others.' },
      orders: { message: '{{plan}} stays active, because operations of these work orders are inspected by it: {{orders}}. Finish them first, or reopen them and take it off.' },
      delete_bills: { message: '{{plan}} is not deleted, because operations of these bills of materials name it: {{bills}}. Take it off the drafts. A version that was activated keeps it, so make the plan inactive instead.' },
      delete_orders: { message: '{{plan}} is not deleted, because operations of these work orders name it: {{orders}}. Make it inactive instead.' },
      more: MORE,
    },
  },

  // 211: Finish of a work order
  PIECES_NOT_PASSED_ON: {
    message: '{{document}} is not finished.',
    status: 409,
    params: ['document', 'operation', 'quantity', 'inspections', 'holds', 'count'],
    reasons: {
      to_inspect: { message: '{{operation}}: {{quantity}} wait to be inspected ({{inspections}}). Finish the inspections first.' },
      held: { message: '{{operation}}: {{quantity}} are held ({{holds}}). A quality manager decides about them first.' },
      more: MORE,
    },
  },

  // 213: what is not decided about pieces, and Take Back
  DECISION_NOT_FOR_PIECES: {
    message: '{{hold}} is about pieces at an operation. They are in no stock, so they are not returned to a supplier.',
    status: 409,
    params: ['hold'],
    reasons: { rework: { message: '{{hold}} is about pieces at an operation. Repair them there, and press Inspect Again when that is done.' } },
  },
  DECISION_STAYS: {
    message: 'Only a decision to scrap pieces at an operation is taken back. What was decided otherwise stays.',
    status: 409,
    params: ['document'],
    reasons: {
      document: { message: 'This decision was carried out with {{document}}. Reverse that instead.' },
      taken_back: { message: 'This decision has been taken back already.' },
    },
  },
} satisfies Record<string, { message: string; status: number; params?: string[]; reasons?: Record<string, { message: string }> }>;
