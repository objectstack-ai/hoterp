import { MORE } from './order-refusals.js';

/** The ways on when a hold has more left than its receipt line: rule 213. */
const INSTEAD = 'If those were other goods, reverse that return and enter what really went. Otherwise decide Use as Is with a note, or Scrap.';

/**
 * Every refusal of stage 6, part 6Q-1, by rule of docs/stages/06-quality/design.md: the one place where their sentences are written. `refusals.ts` puts them
 * together with those of the other stages, which hold here too: a closed period (rule 13), what is reserved (rule 42). Its head says what a body passes, and that
 * several findings are thrown with `refuseAll`. That too much waits or is held for a posting is a reason of its `NOT_ENOUGH_STOCK` (rule 204). Besides that:
 *
 * - `inspection` and `hold`: a number, as in 'IN-000012' and 'HG-000003'; `inspections`, `holds`, `drafts`: several, separated by commas; `plan`: its name;
 * - `checks`: several rows of an inspection as one text, as in 'Surface, Thickness 2', where the 2 is the piece;
 * - quantities as texts with the decimals of the item, `item` as the code of one;
 * - `why`: what a person wrote; `ask`: names of people.
 *
 * Rules 202, 203, 211 and 218 decide what happens and refuse nothing of this part. What an operation adds is in `workshop-refusals.ts`. The limits of a check are on its
 * fields and in the `validations` of src/objects/quality-fields.ts.
 */
export const QUALITY_REFUSALS = {
  // 201: plans
  INSPECTION_PLAN_FULL: {
    message: '{{plan}} already has 50 checks, and a plan has no more than that.',
    status: 409,
    params: ['plan', 'what', 'rows'],
    reasons: { rows: { message: 'With "{{what}}", an inspection by {{plan}} would have {{rows}} rows to fill in. It has 200 at most: one for each yes or no, and one for each piece that is measured.' } },
  },
  INSPECTION_PLAN_IN_USE: {
    message: '{{plan}} stays active, because these items are inspected by it: {{items}}. Take it off them first.',
    status: 409,
    params: ['plan', 'items'],
    reasons: { delete: { message: '{{plan}} is not deleted, because these items are inspected by it: {{items}}. Take it off them first.' } },
  },
  INSPECTION_PLAN_KEPT: { message: '{{plan}} has inspections, so it is not deleted. Make it inactive instead.', status: 409, params: ['plan'] },
  INSPECTION_PLAN_INACTIVE: { message: 'The inspection plan {{plan}} is inactive. Choose another one, or make it active first.', status: 409, params: ['plan'] },

  // Every quantity that an action of this part asks for, and the rejected one, which may be zero
  QUANTITY_NOT_POSSIBLE: {
    message: 'Enter a quantity above zero.',
    status: 400,
    params: ['quantity', 'item', 'decimals', 'most', 'document'],
    reasons: {
      below_zero: { message: 'What is rejected is zero or more.' },
      decimals: { message: '{{quantity}} has more decimals than the {{decimals}} of {{item}}.' },
      whole: { message: '{{item}} is counted in whole numbers, so {{quantity}} is not possible.' },
      // 207: rejected
      rejected: { message: '{{quantity}} {{item}} cannot be rejected, because {{document}} is about {{most}}.' },
      // 208
      split: { message: 'Enter less than {{most}} {{item}}: that is all of {{document}}, and a part is to stay on it.' },
    },
  },

  // 205 to 208: the states of an inspection, and who comes too late
  INSPECTION_STARTED: {
    message: '{{inspection}} is already in progress. {{inspector}} started it.',
    status: 409,
    params: ['inspection', 'inspector'],
    reasons: {
      split: { message: '{{inspection}} is already in progress, so it is not split any more.' },
      // Who started it has left the company.
      nobody: { message: '{{inspection}} is already in progress.' },
    },
  },
  INSPECTION_CLOSED: {
    message: '{{inspection}} is already done.',
    status: 409,
    params: ['inspection'],
    reasons: { cancelled: { message: '{{inspection}} is cancelled, because the document its goods came with was reversed.' } },
  },

  // 206: a row of an inspection
  CHECK_NOT_OPEN: {
    message: 'Start {{inspection}} first. Then its checks can be filled in.',
    status: 409,
    params: ['inspection'],
    reasons: { closed: { message: '{{inspection}} has just been finished or cancelled, so your change was not saved.' } },
  },
  RESULT_NOT_POSSIBLE: {
    message: 'Whether "{{what}}" is OK follows from its value. Enter the value.',
    status: 400,
    params: ['what'],
    reasons: { value: { message: '"{{what}}" is not measured, so it has no value. Enter the result.' } },
  },
  DEVICE_NOT_USABLE: {
    message: '"{{what}}" needs a calibrated device. Choose the one you measure with.',
    status: 409,
    params: ['what', 'device', 'plan', 'due_on', 'due_run'],
    reasons: {
      inactive: { message: '{{device}} is inactive, so nothing is measured with it.' },
      no_certificate: { message: '{{device}} has no active maintenance plan that asks for a certificate, so nobody can say that it is calibrated.' },
      overdue: { message: '{{device}} is to be calibrated first: {{plan}} was due on {{due_on}}.' },
      overdue_run: { message: '{{device}} is to be calibrated first: {{plan}} was due at a run of {{due_run}}.' },
    },
  },

  // 207: Finish. Thrown with every reason that holds, so that the answer names everything that is missing.
  INSPECTION_INCOMPLETE: {
    message: '{{inspection}} is not finished yet.',
    status: 409,
    params: ['inspection', 'checks'],
    reasons: {
      result: { message: 'Enter a result for {{checks}}.' },
      note: { message: 'Write a note on {{checks}}: what is not OK.' },
      reason: { message: 'Choose the reason why goods are rejected.' },
      nothing_rejected: { message: 'Enter how much is rejected, because {{checks}} is not OK. To use the goods all the same, reject them: a quality manager can decide Use as Is.' },
      quantity: { message: 'Enter how much is rejected, or leave out the reason, what is wrong and the pictures.' },
    },
  },
  // Finish and Hold Goods
  HOLD_REASON_NOT_POSSIBLE: { message: 'Choose one of the reasons in the list.', status: 400 },
  // Accept: when none of the ticked ones is accepted
  NOTHING_ACCEPTED: {
    message: 'Nothing was accepted.',
    status: 409,
    params: ['inspections', 'count'],
    reasons: {
      has_checks: { message: 'These have checks to fill in, so they are finished one by one: {{inspections}}.' },
      started: { message: 'These are in progress already, so they are finished one by one: {{inspections}}.' },
      closed: { message: 'These are done or cancelled already: {{inspections}}.' },
      more: MORE,
    },
  },

  // 212, 213: decisions about held goods
  HOLD_CLOSED: {
    message: 'Nothing is left on {{hold}}. Everything on it has been decided.',
    status: 409,
    params: ['hold'],
    reasons: { cancelled: { message: '{{hold}} is cancelled, because the document its goods came with was reversed.' } },
  },
  HOLD_HAS_LESS: {
    message: 'Only {{left}} {{item}} are left on {{hold}}.',
    status: 409,
    params: ['hold', 'left', 'item', 'drafted', 'drafts'],
    reasons: { drafts: { message: '{{left}} {{item}} are left on {{hold}}, and {{drafted}} are on these drafts already: {{drafts}}.' } },
  },
  // The goods that came with a receipt line and have not gone back are fewer than those on its hold, as after the reversal of a Scrap.
  RECEIPT_LINE_HAS_LESS: {
    message: `Nothing on {{hold}} can go back: line {{receipt_line}} of {{original}} has nothing left, because {{returned}} {{item}} of it went back with {{returns}}. ${INSTEAD}`,
    status: 409,
    params: ['hold', 'line', 'item', 'left', 'returned', 'receipt_line', 'original', 'returns', 'drafted', 'drafts'],
    reasons: {
      less: { message: `Only {{left}} {{item}} on {{hold}} can go back: line {{receipt_line}} of {{original}} has no more left, because {{returned}} of it went back with {{returns}}. ${INSTEAD}` },
      drafts: {
        message: `Only {{left}} {{item}} on {{hold}} can go back, and {{drafted}} are on these drafts already: {{drafts}}. Line {{receipt_line}} of {{original}} has no more left, because {{returned}} of it went back with {{returns}}. ${INSTEAD}`,
      },
      // Post
      post: { message: `Line {{line}}: line {{receipt_line}} of {{original}} has nothing left to go back, because {{returned}} {{item}} of it went back with {{returns}}. ${INSTEAD}` },
      post_less: { message: `Line {{line}}: only {{left}} {{item}} of line {{receipt_line}} of {{original}} can go back, because {{returned}} of it went back with {{returns}}. ${INSTEAD}` },
    },
  },
  // Post of a return, for lines that name no hold
  GOES_BACK_FROM_HOLD: {
    message: 'Nothing was posted.',
    status: 409,
    params: ['line', 'item', 'quantity', 'original', 'left', 'waiting', 'held', 'inspections', 'holds', 'ask'],
    reasons: {
      waiting: { message: 'Line {{line}}: {{quantity}} {{item}} are too many. {{left}} of {{original}} have not gone back, but {{waiting}} wait for inspection ({{inspections}}, ask {{ask}}). What is not OK goes back from its hold.' },
      held: { message: 'Line {{line}}: {{quantity}} {{item}} are too many. {{left}} of {{original}} have not gone back, but {{held}} are held ({{holds}}, ask {{ask}}). They go back only with Return to Supplier on the hold.' },
      waiting_and_held: {
        message: 'Line {{line}}: {{quantity}} {{item}} are too many. {{left}} of {{original}} have not gone back, but {{waiting}} wait for inspection ({{inspections}}) and {{held}} are held ({{holds}}). Ask {{ask}}. What is not OK goes back only from its hold.',
      },
    },
  },
  INSPECTION_PLAN_MISSING: { message: '{{hold}} was made by hand. Choose the plan its goods are inspected by.', status: 400, params: ['hold'] },
  SUPPLIER_MISSING: { message: 'Choose the supplier who gets the goods back, because {{hold}} names none.', status: 400, params: ['hold'] },
  REPLACEMENT_NOT_POSSIBLE: {
    message: 'The goods on {{hold}} did not come with a receipt for an order, so no replacement can be asked for.',
    status: 409,
    params: ['hold'],
  },

  // 214: a line that names a hold, and its document
  HELD_LINE_STAYS: {
    message: 'Line {{line}} takes its goods from {{hold}}, so its item, batch and document stay. Delete it if it is wrong.',
    status: 409,
    params: ['line', 'hold', 'quantity', 'item'],
    reasons: {
      // An issue of materials that Rework made
      issue: { message: 'Line {{line}} takes its goods from {{hold}}, so the work order and the warehouse of the document stay.' },
      raised_rework: { message: 'Line {{line}} takes {{quantity}} {{item}} from {{hold}}, so it can only be less. For more, delete the line and press Rework on {{hold}} again.' },
      raised: { message: 'Line {{line}} takes {{quantity}} {{item}} from {{hold}}, so it can only be less. For more, delete the line and press Return to Supplier on {{hold}} again.' },
      document: { message: 'Line {{line}} takes its goods from {{hold}}, so the type, the reason and the warehouse of the document stay.' },
      supplier: { message: 'Line {{line}} returns goods from {{hold}} to a supplier. Choose another one, but not none.' },
      // A return of materials that brings back what Rework gave out
      back: { message: 'Line {{line}} brings goods back to {{hold}}, so its item, batch and document stay. Delete it if it is wrong.' },
      back_document: { message: 'Line {{line}} brings goods back to {{hold}}, so the type, the work order and the warehouse of the document stay.' },
      raised_return: { message: 'Line {{line}} brings {{quantity}} {{item}} back to {{hold}}, so it can only be less. For more, delete the line and press Return on the work order again.' },
    },
  },
  HELD_GOODS_GONE: {
    message: 'Nothing was posted.',
    status: 409,
    params: ['line', 'hold', 'left', 'item', 'count', 'document', 'quantity'],
    reasons: {
      less: { message: 'Line {{line}}: only {{left}} {{item}} are left on {{hold}}.' },
      decided: { message: 'Line {{line}}: nothing is left on {{hold}}. Everything on it has been decided.' },
      cancelled: { message: 'Line {{line}}: {{hold}} is cancelled, because the document its goods came with was reversed. Delete the line.' },
      // Reverse of a return of materials
      reversing: { message: '{{document}} brought {{quantity}} {{item}} back to {{hold}}, and nothing is left on it, so it cannot be reversed.' },
      reversing_less: { message: '{{document}} brought {{quantity}} {{item}} back to {{hold}}, and only {{left}} are left on it, so it cannot be reversed.' },
      more: MORE,
    },
  },
  // What Rework gave out to a work order and has not come back. `out` is how much of it, `most` what can come back without a hold
  OUT_FROM_HOLD: {
    message: 'Line {{line}}: {{quantity}} {{item}} are too many. {{order}} has used {{used}}, and {{out}} of them came from {{holds}} and are held again when they come back. Lower the line to {{most}}, and press Return on {{order}}: it makes the line for the held goods.',
    status: 409,
    params: ['line', 'item', 'quantity', 'order', 'used', 'out', 'holds', 'most', 'document', 'returns'],
    reasons: {
      none: {
        message: 'Line {{line}}: {{quantity}} {{item}} are too many. {{order}} has used {{used}}, and {{out}} came from {{holds}} and are held again when they come back. Delete the line, and press Return on {{order}}: it makes the line for the held goods.',
      },
      back: { message: 'Line {{line}}: {{quantity}} {{item}} cannot come back to {{holds}}, because {{order}} has {{out}} of it. Lower the line, or delete it.' },
      reversing: { message: '{{document}} cannot be reversed: {{order}} would have used {{used}} {{item}}, and {{out}} from {{holds}} are still out with it. Bring those back first, with Return on {{order}}.' },
      returned: { message: '{{document}} cannot be reversed, because {{returns}} brought some of its goods back. Reverse {{returns}} first.' },
    },
  },

  // 215: blocked batches
  BATCH_BLOCKED: {
    message: 'Line {{line}}: batch {{batch}} of {{item}} is blocked: {{why}}. Until {{ask}} unblocks it, it can only be scrapped or returned to the supplier.',
    status: 409,
    params: ['line', 'item', 'batch', 'why', 'ask'],
    // Who blocked it has left the company.
    reasons: { nobody: { message: 'Line {{line}}: batch {{batch}} of {{item}} is blocked: {{why}}. Until a quality manager unblocks it, it can only be scrapped or returned to the supplier.' } },
  },
  BLOCKING_NEEDS_REASON: {
    message: 'Write why the batch is blocked. Whoever is refused goods of it reads it.',
    status: 400,
    reasons: { too_long: { message: 'Write why the batch is blocked in at most 1000 characters.' } },
  },
  BATCH_ALREADY_BLOCKED: { message: 'Batch {{batch}} of {{item}} is blocked already: {{why}}.', status: 409, params: ['batch', 'item', 'why'] },
  BATCH_NOT_BLOCKED: { message: 'Batch {{batch}} of {{item}} is not blocked.', status: 409, params: ['batch', 'item'] },

  // 216: reversing the document goods came with
  HELD_GOODS_TAKEN: {
    message: '{{document}} cannot be reversed yet.',
    status: 409,
    params: ['document', 'hold', 'other', 'count'],
    reasons: {
      taken: { message: '{{other}} has taken goods from {{hold}}. Reverse it first.' },
      // The goods of a rework came back and were decided since: 214.
      decided_receipt: {
        message: '{{document}} can no longer be reversed: goods that {{other}} took from {{hold}} came back, and somebody has decided about them since. To send the goods back to the supplier, press Return on {{document}}.',
      },
      decided_movement: {
        message: '{{document}} can no longer be reversed: goods that {{other}} took from {{hold}} came back, and somebody has decided about them since. To send the goods back to the supplier, issue them with the reason Returned to Supplier.',
      },
      decided_customer: {
        message: '{{document}} can no longer be reversed: goods that {{other}} took from {{hold}} came back, and somebody has decided about them since. It stays. To send the goods to the customer again, deliver them for the order: where no replacement was wanted, Sales first raises the line of the order by as much.',
      },
      decided_customer_movement: {
        message: '{{document}} can no longer be reversed: goods that {{other}} took from {{hold}} came back, and somebody has decided about them since. It stays. To send the goods to the customer again, issue them with the reason Sale.',
      },
      more: MORE,
    },
  },

  // 217: a count that leaves less than waits and is held
  COUNT_BELOW_HELD: {
    message: 'Finish these inspections with the missing goods rejected, and scrap them from the held goods. Then count again.',
    status: 409,
    params: ['item', 'batch', 'left', 'waiting', 'held', 'inspections', 'holds', 'count'],
    reasons: {
      waiting: { message: 'The count would leave {{left}} {{item}}, but {{waiting}} wait for inspection ({{inspections}}).' },
      waiting_batch: { message: 'The count would leave {{left}} {{item}} of batch {{batch}}, but {{waiting}} wait for inspection ({{inspections}}).' },
      held: { message: 'The count would leave {{left}} {{item}}, but {{held}} are held ({{holds}}).' },
      held_batch: { message: 'The count would leave {{left}} {{item}} of batch {{batch}}, but {{held}} are held ({{holds}}).' },
      waiting_and_held: { message: 'The count would leave {{left}} {{item}}, but {{waiting}} wait for inspection ({{inspections}}) and {{held}} are held ({{holds}}).' },
      waiting_and_held_batch: {
        message: 'The count would leave {{left}} {{item}} of batch {{batch}}, but {{waiting}} wait for inspection ({{inspections}}) and {{held}} are held ({{holds}}).',
      },
      more: MORE,
    },
  },
} satisfies Record<string, { message: string; status: number; params?: string[]; reasons?: Record<string, { message: string }> }>;
