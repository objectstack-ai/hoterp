import { rowsOf, type Ctx } from '../context.js';
import { dayText } from '../days.js';
import type { Organization } from '../exchange-rates.js';
import { compare, inChunks } from '../records.js';
import type { Finding } from '../refusals.js';
import { askForCheck, lastDone, LATE, own, type Check } from './asking.js';

/**
 * Rule 403 of docs/stages/07/design.md: what a closing asks of the check. It goes on when a check was done in the last 24 hours and found nothing that is still open, and no correction waits to be posted, and otherwise only with *Close anyway*, which keeps what
 * was passed over.
 *
 * PLATFORM-GAP objectstack-ai/objectstack#47087: a hook that refuses a save leaves no write behind. So the closing of stock cannot ask for the check itself, and says that *Check Now* has to be pressed.
 */
const FRESH = 24 * 60 * 60_000;
/** What a closing keeps. */
export interface PassedOver {
  closed_anyway: boolean;
  not_checked: boolean;
  open_differences: number;
  open_corrections: number;
}
type Standing = 'fresh' | 'none' | 'waits' | 'failed' | 'late';

/** Whether a check was done in time, and where not, how the newest one stands: there is none to wait for, one waits or runs, or nobody can count on one. */
export const standingOf = async (ctx: Ctx, organization: Organization): Promise<Standing> => {
  if (await lastDone(ctx, organization, { ended_at: { $gt: new Date(Date.now() - FRESH).toISOString() } })) return 'fresh';
  const [newest] = (await ctx.api.object('erp_check').find({ where: own(organization), orderBy: [{ field: 'asked_at', order: 'desc' }], limit: 1 })) as Check[];
  if (!newest) return 'none';
  if (newest.status === 'failed') return 'failed';
  if (newest.status === 'done') return 'none';
  return Date.now() - new Date(newest.asked_at!).getTime() >= LATE ? 'late' : 'waits';
};

/** For *Close Accounts*, before its transaction, which would take the check back with the refusal: asks for one where one is missing. */
export const askBeforeClosing = async (ctx: Ctx, organization: Organization) => {
  if ((await standingOf(ctx, organization)) === 'none') await askForCheck(ctx, { organization, why: 'closing', by: ctx.user?.id ?? null });
};

/** The documents that *Correct* makes a draft of (rule 408), with the field of their day. Those of goods bear on both closings, and those of money on that of the accounts. */
const GOODS = [['erp_stock_movement', 'movement'], ['erp_purchase_receipt', 'receipt'], ['erp_delivery', 'delivery'], ['erp_material_issue', 'issue']] as const;
const MONEY = [['erp_sales_bill', 'bill'], ['erp_purchase_bill', 'bill'], ['erp_customer_payment', 'payment'], ['erp_supplier_payment', 'payment']] as const;
const MOST_NAMED = 10;
/** The numbers of the corrections that are not posted and whose reversal is dated through that day: until they are, their goods or their money are missing in what is closed. ⛔ Not by the day of the draft, which anybody can change. */
const correctionsThrough = async (ctx: Ctx, organization: Organization, of: 'stock' | 'accounts', through: string) => {
  const numbers: string[] = [];
  for (const [object, its] of [...GOODS, ...(of === 'accounts' ? MONEY : [])]) {
    const [number, date] = [`${its}_number`, `${its}_date`];
    const drafts = new Map<string, string>();
    for (let last: string | undefined, more = true; more;) {
      const page = await rowsOf(ctx, object).find({
        where: { ...own(organization), status: 'draft', corrects: { $ne: null }, ...(last && { id: { $gt: last } }) }, fields: ['id', number, 'corrects'], orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
      });
      for (const draft of page) drafts.set(draft.corrects, draft[number]);
      last = page.at(-1)?.id;
      more = page.length === 1000;
    }
    for (const some of inChunks([...drafts.keys()], 100))
      for (const reversal of await rowsOf(ctx, object).find({ where: { ...own(organization), reverses: { $in: some }, status: 'reversal' }, fields: ['id', 'reverses', date], limit: 1000 }))
        if (dayText(reversal[date]) <= through) numbers.push(drafts.get(reversal.reverses)!);
  }
  return numbers.sort(compare);
};

/** Answers what the closing keeps, or gives `refuse` every reason why it is not made. */
export const passedOver = async (ctx: Ctx, organization: Organization, { of, through, anyway }: { of: 'stock' | 'accounts'; through: string; anyway: boolean }, refuse: (found: Finding[]) => never): Promise<PassedOver> => {
  const standing = await standingOf(ctx, organization);
  // Nobody closes anyway over a check that is about to be done.
  if (standing === 'none' || standing === 'waits') refuse([{ reason: standing === 'none' ? 'check_first' : 'check_waits' }]);
  const not_checked = standing !== 'fresh';
  const open_differences = await ctx.api.object('erp_difference').count({ where: { ...own(organization), status: 'open', ...(of === 'stock' && { whose: 'stock' as const }) } });
  const corrections = await correctionsThrough(ctx, organization, of, through);
  const found: Finding[] = [
    ...(not_checked ? [{ reason: standing === 'failed' ? 'check_failed' : 'check_late' }] : []), ...(open_differences ? [{ reason: 'differences', params: { count: String(open_differences) } }] : []),
    ...(corrections.length ? [{ reason: 'corrections', params: { documents: corrections.slice(0, MOST_NAMED).join(', ') } }] : []),
    ...(corrections.length > MOST_NAMED ? [{ reason: 'more', params: { count: String(corrections.length - MOST_NAMED) } }] : []),
  ];
  if (found.length && !anyway) refuse(found);
  return { closed_anyway: found.length > 0, not_checked, open_differences, open_corrections: corrections.length };
};
