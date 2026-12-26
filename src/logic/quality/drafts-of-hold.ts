import type { AppRecord } from '@objectstack/spec/data';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { baseQuantity, fromWhole, inDecimals, whole } from '../quantities.js';
import { rowsById } from '../records.js';
import type { Hold } from './held.js';

/** The drafts that *Return to Supplier* and *Rework* make: the documents, the field of their lines that names them, and their number. */
const DRAFTS = [
  ['erp_purchase_receipt', 'purchase_receipt', 'receipt_number'],
  ['erp_stock_movement', 'stock_movement', 'movement_number'],
  ['erp_material_issue', 'material_issue', 'issue_number'],
] as const;

/** What some drafts have of a hold together, as a whole number, and their numbers for a refusal. */
interface Drafted {
  sum: number;
  numbers: string;
}
/** What drafts have of a hold: `all` of them, and of those the `returns` of a receipt. */
interface DraftsOfHold {
  all: Drafted;
  returns: Drafted;
}

/** A person may have changed the quantity of a line since. Take the hold first, so that two who press at once see each other's drafts. */
export const draftsOfHold = async (ctx: Ctx, hold: Hold, item: AppRecord<'erp_item'>): Promise<DraftsOfHold> => {
  const drafted: { object: string; number: string; quantity: number }[] = [];
  for (const [object, field, number] of DRAFTS) {
    const lines = await rowsOf(ctx, `${object}_line`).find({ where: { hold: hold.id }, limit: 5000 });
    const drafts = await rowsById(ctx, object, lines.map((line) => line[field]), [number, 'status', ...(object === 'erp_material_issue' ? ['kind'] : [])]);
    // A return of materials takes nothing from the hold: it brings back what a rework gave out (rule 214).
    const takes = ({ status, kind }: Row) => status === 'draft' && !(object === 'erp_material_issue' && kind === 'return');
    for (const line of lines.filter((one) => takes(drafts.get(one[field])!))) {
      const unit = line.unit === item.base_unit ? undefined : await ctx.api.object('erp_item_unit').findOne({ where: { item: item.id, unit: line.unit } });
      const { base_quantity } = baseQuantity(line as { line_number: number; quantity: number; unit: string }, item, unit);
      drafted.push({ object, number: drafts.get(line[field])![number], quantity: whole(base_quantity || 0) });
    }
  }
  const together = (some: typeof drafted): Drafted => ({ sum: some.reduce((all, { quantity }) => all + quantity, 0), numbers: some.map(({ number }) => number).join(', ') });
  return { all: together(drafted), returns: together(drafted.filter(({ object }) => object === 'erp_purchase_receipt')) };
};

/**
 * Rule 213, for the two decisions that make a draft: how much goes on it. That is what was `asked`, or else what is `left` on the hold less what earlier drafts for it still have on
 * them. More than that is refused. A draft holds nothing, and Post checks it again. `asked` and `left` are whole numbers, and the answer is a quantity.
 */
export const notOnDrafts = ({ all: { sum, numbers } }: DraftsOfHold, { hold, item, left, asked }: { hold: Hold; item: AppRecord<'erp_item'>; left: number; asked: number | null }): number => {
  const offered = Math.max(0, left - sum);
  const inWords = (count: number) => inDecimals(count, Number(item.decimals));
  if (sum && (!offered || (asked !== null && asked > offered))) throw { code: 'HOLD_HAS_LESS', reason: 'drafts', params: {
    hold: hold.hold_number, left: inWords(left), item: item.code, drafted: inWords(sum), drafts: numbers,
  } };
  return fromWhole(asked ?? offered);
};
