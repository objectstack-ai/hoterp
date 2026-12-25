import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx, LineHook } from '../context.js';
import type { GoodsLine } from '../goods/documents.js';
import type { moveOrderLines } from '../goods/moving.js';
import type { OrderLine } from '../goods/orders.js';
import type { BillNamesLine } from '../orders/confirmed-before.js';
import type { LineOnBill } from './bills-as-saved.js';

/**
 * What only bills to customers need: rules 51 to 53 and 60 of docs/stages/03/design.md, and what the hooks and buttons of stages 1 and 2 ask of them. **Card 3 owns this file** and writes the
 * functions. They are already called where they belong.
 */

/**
 * For the hook of a line, before its amounts, and nothing where `bill` is null. Item, unit, base quantity, description, price, discount and tax rate come from the order line that is named, and price
 * and tax rate of a *plain line* are looked up as on an order. What it writes goes to `line` and to `ctx.input`.
 */
export const goodsOnSalesLine = async (_ctx: LineHook, _taken: LineOnBill) => {};
/** For the hook of a sales order's line, as it is deleted by a person or an action. */
export const salesBillNamesLine: BillNamesLine = async () => {};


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
