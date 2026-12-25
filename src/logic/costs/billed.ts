import type { Ctx } from '../context.js';

/** What suppliers billed for goods, laid on what came in: the part of rules 74 and 75 of docs/stages/03/design.md about bills. Card 6 of stage 3 owns this file. */

/** A line of a posted bill of a supplier for one order line, or for one line of a movement, with its credits. Card 6 says what is in it. */
export interface BilledGoods {
  /** The dates from which something about it counts: of the bill, of its credits, of their reversals. */
  days: string[];
}
/** For each receipt line, in the order they were posted: how much of what it keeps is billed, and what that part costs. */
export interface Laid {
  quantities: bigint[];
  amounts: bigint[];
}

/** By the id of the order line, or of the line of a movement. */
export const billedGoods = async (_ctx: Ctx, _lines: 'erp_purchase_order_line' | 'erp_stock_movement_line', _ids: string[]): Promise<Map<string, BilledGoods[]>> => new Map();

/** What is billed on that day, on what the receipt lines keep then. `kept` is counted in hundred-thousandths, and the amounts are in coins of the company's currency. */
export const layBills = (_bills: BilledGoods[], kept: bigint[], _day: string): Laid => ({ quantities: kept.map(() => 0n), amounts: kept.map(() => 0n) });
