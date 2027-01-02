import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { convertStock, copyConversion } from '../logic/conversions/drafts.js';
import { postConversion } from '../logic/conversions/post.js';
import { reverseConversion } from '../logic/conversions/reverse.js';
import { fillInConversion } from '../logic/stock/fill-in-batches.js';
import { LINE_REFUSALS } from '../posting/lines.js';
import { POSTING_REFUSALS } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';
import { BATCHES, SHELVES } from './fill-in.js';

/** The buttons of a conversion: rules 361 to 370 of docs/stages/07/design.md, and *Screens* there. */
const ofConversion = { objectName: 'erp_conversion', type: 'script' as const, locations: ['record' as const], capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const], timeoutMs: 30_000 };
const POSTED = '{{ record.conversion_number }} is posted.';
const COUNT_AGAIN = 'What it moved may already have been part of a count, so count these again: {{ result.count_again }}.';
const LOST = 'What went out expires on {{ result.expires_on }}, and nobody will know that of these, because they are not kept in batches: {{ result.lost }}.';
const EXPIRY = 'Batch {{ result.batch }} had nothing in it. It now expires on {{ result.now_expires_on }} (before: {{ result.was }}). If that is wrong, correct it on the batch.';

export const PostConversion = defineAction({
  ...ofConversion,
  name: 'erp_post_conversion',
  label: 'Post',
  icon: 'check',
  variant: 'primary',
  order: 1,
  requiredPermissions: ['erp_post_movement'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Post {{ record.conversion_number }}? A posted conversion can no longer be changed, only reversed.',
  successMessage: POSTED,
  // Each says all that is to be known, because the reader gets one of them.
  outcomeMessages: {
    count_again: `${POSTED} ${COUNT_AGAIN}`,
    expiry_lost: `${POSTED} ${LOST}`,
    expiry: `${POSTED} ${EXPIRY}`,
    count_again_and_expiry_lost: `${POSTED} ${COUNT_AGAIN} ${LOST}`,
    count_again_and_expiry: `${POSTED} ${COUNT_AGAIN} ${EXPIRY}`,
    expiry_lost_and_expiry: `${POSTED} ${LOST} ${EXPIRY}`,
    count_again_and_expiry_lost_and_expiry: `${POSTED} ${COUNT_AGAIN} ${LOST} ${EXPIRY}`,
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Posts a draft conversion: takes the items of its out lines from the warehouse and brings those of its in lines into it, all or nothing. What comes in is worth what went out, so nobody enters a cost. A posted conversion cannot be edited, only reversed. When it answers `count_again`, the goods it names have to be counted again. `lost` names items that are not kept in batches and came from goods with an expiry, `expires_on`.',
  },
  refusals: refusals(
    'DOCUMENT_NOT_FOUND', 'ALREADY_POSTED', 'DOCUMENT_BUSY', 'CONVERSION_ONE_SIDED', 'ITEM_ON_BOTH_SIDES', 'SHARE_BY_MISSING', 'SHARE_MISSING',
    'NEW_BATCH_NOT_USED', 'EXPIRES_AFTER_WHAT_GOES_IN', 'EXPIRY_OF_BATCH_STAYS', 'EXPIRY_IS_LOST', ...LINE_REFUSALS, ...POSTING_REFUSALS,
  ),
  handler: postConversion,
});

export const ReverseConversion = defineAction({
  ...ofConversion,
  name: 'erp_reverse_conversion',
  label: 'Reverse',
  icon: 'undo-2',
  requiredPermissions: ['erp_reverse_movement'],
  visible: P`record.status == 'posted'`,
  description: 'Posts a new conversion with the opposite quantities: what came in goes out, and what went out comes back. {{ record.conversion_number }} stays as it is and is marked reversed.',
  submitText: 'Reverse',
  params: [{ name: 'conversion_date', label: 'Date', type: 'date', helpText: 'Leave empty for today. Not earlier than the conversion and not later than today.' }],
  successMessage: '{{ record.conversion_number }} is reversed by {{ result.conversion_number }}.',
  outcomeMessages: { count_again: `{{ record.conversion_number }} is reversed by {{ result.conversion_number }}. ${COUNT_AGAIN}` },
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'ALREADY_REVERSED', 'NOT_POSTED', 'IS_A_REVERSAL', 'REVERSED_TOO_EARLY', ...POSTING_REFUSALS),
  handler: reverseConversion,
});

const FILLING = refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'ALREADY_POSTED', 'TOO_MANY_LINES');
export const FillInConversionBatches = defineAction({
  ...BATCHES,
  name: 'erp_fill_in_conversion_batches',
  objectName: 'erp_conversion',
  requiredPermissions: ['erp_enter_stock'],
  visible: P`record.status == 'draft' && record.on_shelves != true`,
  description: 'Splits each line that goes out without a batch over the batches on hand, the one that expires first coming first. What comes in gets its batch when the conversion is posted.',
  outcomeMessages: { ...BATCHES.outcomeMessages, partly: 'Not every line that goes out has a batch. Lines still without one: {{ result.left }}.' },
  refusals: FILLING,
  handler: fillInConversion,
});

export const FillInConversion = defineAction({
  ...SHELVES,
  name: 'erp_fill_in_conversion',
  objectName: 'erp_conversion',
  requiredPermissions: ['erp_enter_stock'],
  visible: P`record.status == 'draft' && record.on_shelves == true`,
  description: 'Splits each line that goes out without a batch or a shelf over what is there: the batch that expires first, then what is not on a shelf, then in walking order. What comes in gets its batch when the conversion is posted.',
  outcomeMessages: { partly: 'There is not enough for every line that goes out. Lines with too little: {{ result.left }}.', nothing: 'Every line that goes out says where its goods are taken from.' },
  refusals: FILLING,
  handler: fillInConversion,
});

const OPEN = '/apps/app.objectstack.hoterp/erp_conversion/record/${result.id}';
export const CopyConversion = defineAction({
  ...ofConversion,
  name: 'erp_copy_conversion',
  label: 'Copy',
  icon: 'copy',
  order: 10,
  requiredPermissions: ['erp_enter_stock'],
  description: 'Makes a new draft with the same items, quantities and shares, dated today. Batches and shelves are left out.',
  successMessage: '{{ result.conversion_number }} is a new draft with the same lines.',
  onSuccess: { navigate: OPEN },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED'),
  handler: copyConversion,
});

export const ConvertStock = defineAction({
  ...ofConversion,
  objectName: 'erp_stock_balance',
  name: 'erp_convert_stock',
  label: 'Convert',
  icon: 'replace',
  locations: ['record', 'record_row'],
  requiredPermissions: ['erp_enter_stock'],
  description: 'Makes a draft conversion that takes these goods out. Say there what they become.',
  successMessage: '{{ result.conversion_number }} is a new draft. Add what comes in.',
  onSuccess: { navigate: OPEN },
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description: 'Makes a draft conversion with everything that can be used of this item, batch, warehouse and shelf on the side that goes out. The quantity can be changed and the lines for what comes in are added afterwards. Posts nothing.',
  },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NOTHING_TO_CONVERT'),
  handler: convertStock,
});

export const PrintConversion = defineAction({
  name: 'erp_print_conversion',
  label: 'Print Sheet',
  objectName: 'erp_conversion',
  icon: 'printer',
  type: 'url',
  target: '/apps/erp_app/erp_conversion/record/${ctx.recordId}/page/erp_conversion_sheet',
  locations: ['record'],
  description: 'What to take and what to bring in, with places to tick.',
});
