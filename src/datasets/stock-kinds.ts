import { ISSUE_REASONS, LEDGER_ONLY_REASONS, OTHER_REASON, RECEIPT_REASONS } from '../objects/stock-reasons.js';

/**
 * Rule 302 of docs/stages/07/design.md: under which kind a row of the stock ledger counts. A reversal has the reason of its original, and what says that it takes something
 * back counts under what it takes back, so both lower a kind and never raise the other side.
 */
const BOUGHT = ['purchase', 'returned_to_supplier'];
const MADE = ['made'];
const SOLD = ['sale', 'returned_by_customer'];
const TRANSFER = 'transfer';
const BROUGHT_BACK = 'brought_back';
/** What a return of a work order brings back. A stock movement that brings something back does not say what it had been issued for. */
const FROM_A_WORK_ORDER = 'erp_material_issue';
const CAME = ['opening_stock', 'found'];
const WENT = ['own_use', 'sample', 'scrap'];

const NAMED = [...BOUGHT, ...MADE, ...SOLD, 'used_in_making', BROUGHT_BACK, ...CAME, ...WENT, TRANSFER];
/** *Other*, a count, and every reason that is added later until its part names its kind: only their sign says whether goods came or went. */
const BY_SIGN = [...RECEIPT_REASONS, ...ISSUE_REASONS, OTHER_REASON, ...LEDGER_ONLY_REASONS].map(({ value }) => value).filter((reason) => !NAMED.includes(reason));

type Condition = Record<string, unknown>;
/** Goods that came in by one of these reasons, and the reversals of such rows, which take goods out. */
const came = (reasons: string[]): Condition[] => [
  { reason: { $in: reasons }, reverses: null, quantity: { $gt: 0 } },
  { reason: { $in: reasons }, reverses: { $ne: null }, quantity: { $lt: 0 } },
];
const went = (reasons: string[]): Condition[] => [
  { reason: { $in: reasons }, reverses: null, quantity: { $lt: 0 } },
  { reason: { $in: reasons }, reverses: { $ne: null }, quantity: { $gt: 0 } },
];

/** Each kind as the conditions of which a row of the stock ledger meets one. */
export const KINDS = {
  bought: [{ reason: { $in: BOUGHT } }],
  made: [{ reason: { $in: MADE } }],
  other_in: [{ reason: { $in: CAME } }, { reason: BROUGHT_BACK, source_object: { $ne: FROM_A_WORK_ORDER } }, ...came(BY_SIGN)],
  sold: [{ reason: { $in: SOLD } }],
  used_in_making: [{ reason: 'used_in_making' }, { reason: BROUGHT_BACK, source_object: FROM_A_WORK_ORDER }],
  other_out: [{ reason: { $in: WENT } }, ...went(BY_SIGN)],
  moved_in: came([TRANSFER]),
  moved_out: went([TRANSFER]),
} satisfies Record<string, Condition[]>;

/** Rule 304: a transfer is neither. */
export const IN: Condition[] = [...KINDS.bought, ...KINDS.made, ...KINDS.other_in];
export const OUT: Condition[] = [...KINDS.sold, ...KINDS.used_in_making, ...KINDS.other_out];

export const anyOf = (conditions: Condition[]): Condition => (conditions.length === 1 ? conditions[0] : { $or: conditions });
