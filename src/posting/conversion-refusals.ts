/**
 * What converting items adds to the refusals, by rule of docs/stages/07/design.md (part 7D). `refusals.ts` puts them together with those of the stages before. What this part adds to a code of theirs is a reason there:
 * `conversion` of IS_A_REVERSAL, LINE_STAYS and LINE_WITHOUT_DOCUMENT.
 */
export const CONVERSION_REFUSALS = {
  // 361
  CONVERSION_ONE_SIDED: {
    message: '{{document}} says what goes out and not what comes in.',
    status: 400,
    params: ['document'],
    reasons: {
      no_in: { message: 'Nothing comes in with {{document}}. Add a line with the side In for what the goods became.' },
      no_out: { message: 'Nothing goes out with {{document}}. Add a line with the side Out for what was converted.' },
    },
  },
  ITEM_ON_BOTH_SIDES: { message: 'Line {{line}}: {{item}} goes out and comes in. An item stands on one side only.', status: 400, params: ['line', 'item'] },
  NOTHING_TO_CONVERT: { message: 'Nothing of {{item}} can be used here: it waits for inspection, is held or is gone.', status: 409, params: ['item'] },

  // 363
  SHARE_BY_MISSING: {
    message: 'More than one item comes in with {{document}}. Under Share Cost By, choose how they share the cost.',
    status: 400,
    params: ['document', 'items'],
    reasons: { units: { message: 'The items that come in with {{document}} have different base units, so they cannot share the cost by quantity: {{items}}. Choose Typed Shares, and enter a share on each line.' } },
  },
  SHARE_MISSING: {
    message: 'Line {{line}}: enter the share of {{item}} in the cost, or 0 if it costs nothing.',
    status: 400,
    params: ['line', 'item', 'document'],
    reasons: { all_zero: { message: 'All shares of {{document}} are 0, so nothing would take the cost. Enter one above 0.' } },
  },

  // 366
  NEW_BATCH_NOT_USED: {
    message: 'Line {{line}}: {{item}} is not kept in batches. Remove the new batch and its expiry.',
    status: 400,
    params: ['line', 'item'],
    reasons: { two: { message: 'Line {{line}}: {{item}} has a batch and a new batch. Leave one of the two.' } },
  },
  EXPIRES_AFTER_WHAT_GOES_IN: {
    message: 'Line {{line}}: batch {{batch}} of {{item}} expires on {{expires_on}}, and what goes into it on {{earliest}}. Enter another number under New Batch.',
    status: 409,
    params: ['line', 'item', 'batch', 'expires_on', 'earliest'],
    reasons: {
      never: { message: 'Line {{line}}: batch {{batch}} of {{item}} does not expire, and what goes into it expires on {{earliest}}. Enter another number under New Batch.' },
      typed: { message: 'Line {{line}}: {{item}} cannot expire on {{expires_on}}, because what goes into it expires on {{earliest}}. Enter that day or an earlier one.' },
    },
  },
  EXPIRY_OF_BATCH_STAYS: { message: 'Line {{line}}: batch {{batch}} of {{item}} is in use, so its expiry is not changed here. Remove the day, or enter another number under New Batch.', status: 409, params: ['line', 'item', 'batch'] },
  EXPIRY_IS_LOST: {
    message: '{{document}} is not posted: what goes out expires on {{expires_on}}, and these are not kept in batches, so nobody would know it any more: {{items}}. Only a stock manager posts it.',
    status: 403,
    params: ['document', 'items', 'expires_on'],
  },
  // 368: what a cost is added to
  CONVERSION_NOT_IN_FORCE: { message: '{{document}} is not posted, or has been reversed, so no cost is added to it.', status: 409, params: ['document'] },
};
