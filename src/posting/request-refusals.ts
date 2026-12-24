/**
 * Every refusal of stage 2, part 2B, by rule of docs/stages/02/design.md: the one place where their sentences are written. `refusals.ts` puts them
 * together with those of stage 1 and part 2A, which hold here too: units and decimals, inactive items and warehouses, services. Its head says what a body
 * passes. Besides that `request` is the number of the request behind a line, where `document` is the purchase order itself.
 */
export const REQUEST_REFUSALS = {
  // The states of a request: who comes too late, and what goes with which state
  REQUEST_JUST_CHANGED: {
    message: '{{document}} has just been submitted, so your change was not saved. To change it, withdraw it first.',
    status: 409,
    params: ['document'],
  },
  REQUEST_IS_DRAFT: { message: '{{document}} is a draft, and nobody has asked for it yet.', status: 409, params: ['document'] },
  REQUEST_IS_SUBMITTED: {
    message: '{{document}} is submitted already.',
    status: 409,
    params: ['document'],
    reasons: {
      change: { message: '{{document}} is submitted. Withdraw it first, then change or delete it.' },
    },
  },
  REQUEST_IS_REJECTED: { message: '{{document}} was rejected, and that is for good. Write a new request.', status: 409, params: ['document'] },
  REQUEST_IS_CLOSED: { message: '{{document}} is closed, and that is for good. Write a new request.', status: 409, params: ['document'] },
  NOT_YOUR_REQUEST: {
    message: '{{document}} is the request of somebody else. Only they submit, withdraw, change or delete it.',
    status: 403,
    params: ['document'],
  },
} satisfies Record<string, { message: string; status: number; params?: string[]; reasons?: Record<string, { message: string }> }>;
