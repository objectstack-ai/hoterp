import type { AppRecordWrite } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';

/** An item that something new was posted about. */
export interface ToValue {
  item: string;
  /** The first day on which something is new: every day from there on is worked out again. Null for the first valuation, which begins with the first movement. */
  from: string | null;
  organization_id: string | null | undefined;
}
/** What the item costs in the end, for its row of `erp_item_cost`. The job writes `valued_through` itself. */
export type Figures = Pick<AppRecordWrite<'erp_item_cost'>, 'quantity' | 'unit' | 'value' | 'last_value' | 'last_quantity' | 'cost_missing'>;
export type ValueItem = (ctx: Ctx, item: ToValue) => Promise<Figures>;

/**
 * Brings the value rows of the kind *average* of one item to the state of rules 77 to 79 of docs/stages/03/design.md. It runs inside the transaction of that item, which holds its row of `erp_item_cost`.
 * Card 12 of stage 3 owns this file and writes it. ⛔ While it is null the costing job does nothing: *Valued Through* says that an item is valued, and closing the accounts trusts it (rule 88).
 */
export const valueItem: ValueItem | null = null;
