import type { Ctx } from '../context.js';

/** What cost entries say that goods cost: *Set cost* of rule 75 of docs/stages/03/design.md. Card 12 of stage 3 owns this file. */
export interface SetCost {
  /** The dates from which it counts and, once it is reversed, counts no more. */
  days: string[];
}

/** By the id of the receipt line or the line of a movement that they name. */
export const setCosts = async (_ctx: Ctx, _lines: 'erp_purchase_receipt_line' | 'erp_stock_movement_line', _ids: string[]): Promise<Map<string, SetCost[]>> => new Map();

/** What a line that keeps `kept` costs on that day, in coins of the company's currency, or null when no cost is set then. */
export const costSet = (_costs: SetCost[], _kept: bigint, _day: string): bigint | null => null;
