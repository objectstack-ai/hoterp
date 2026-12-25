import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import type { GoodsLine } from '../goods/documents.js';
import type { moveOrderLines } from '../goods/moving.js';
import type { OrderLine } from '../goods/orders.js';

/** What the buttons of stages 1 and 2 ask of bills to customers. **Card 3 owns this file.** What the hooks of bills and orders need is in src/money/sales-bills.ts. */

/**
 * For Reverse of a delivery or a return of one, when its orders are held and before anything is written: rule 40 as stage 3 has it. `named` are the order lines, by id, as they are now, and `moved`
 * what they will be. Refuses with `GOODS_ARE_BILLED`.
 */
export const billedAtReversal = async (_ctx: Ctx, _given: {
  lines: GoodsLine[]; named: Map<string, OrderLine>; moved: ReturnType<typeof moveOrderLines>; items: Map<string, AppRecord<'erp_item'>>;
  date: string; today: string; document: string; isReturn: boolean;
}) => {};
/**
 * For Reverse of a stock movement, when it is held and before anything is written: one with a billed line is not reversed before the bill is, on either side. Refuses with `GOODS_ARE_BILLED`.
 */
export const billedOnMovement = async (_ctx: Ctx, _movement: string, _document: string) => {};
