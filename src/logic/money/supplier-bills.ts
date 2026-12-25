import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import type { OrderLine } from '../goods/orders.js';

/** What the buttons of a purchase order ask of suppliers' bills: rule 72 of docs/stages/03/design.md. **Card 6 owns this file.** What the hooks of bills and orders need is in src/money/supplier-bills.ts. */

/** For Confirm, for each line after `LESS_THAN_DELIVERED`: not below what is billed. Refuses with `LESS_THAN_DELIVERED`, reason `billed`. */
export const refuseBelowBilled = (_line: OrderLine, _ordered_quantity: number, _item: AppRecord<'erp_item'>, _params: { line: string; item: string }) => {};
/** For Cancel, after `ORDER_HAS_MOVED`: not while a line has something billed. Refuses with `ORDER_HAS_MOVED`, reason `billed`. */
export const billedAtCancel = async (_ctx: Ctx, _order: string, _document: string) => {};
