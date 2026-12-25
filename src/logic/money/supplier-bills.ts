import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx, LineHook, Row } from '../context.js';
import type { OrderLine } from '../goods/orders.js';
import type { BillNamesLine } from '../orders/confirmed-before.js';
import type { LineOnBill } from './bills-as-saved.js';

/** What only suppliers' bills and credits need: rules 69 and 72 of docs/stages/03/design.md. **Card 6 owns this file** and writes the functions. They are already called where they belong. */

/** For the hook of the bill, last. `next` is undefined when the bill is deleted or an action changes it. That a number is not there twice is checked by Post, which holds the supplier for it. */
export const supplierBillSaved = async (_ctx: LineHook, _given: { before: Row | undefined; next: Row | undefined }) => {};
/** For the hook of a line, before its amounts, as `goodsOnSalesLine` in sales-bills.ts, and what a line that names a `credited_line` takes from it. */
export const goodsOnPurchaseLine = async (_ctx: LineHook, _taken: LineOnBill) => {};
/** For the hook of a line, last, as `creditLineAmounts` in credits-as-saved.ts. */
export const taxOfPurchaseCredit = async (_ctx: LineHook, _taken: LineOnBill) => {};
/** For the hook of a purchase order's line, as `salesBillNamesLine` in sales-bills.ts. */
export const purchaseBillNamesLine: BillNamesLine = async () => {};


/** For Confirm, for each line after `LESS_THAN_DELIVERED`: not below what is billed. Refuses with `LESS_THAN_DELIVERED`, reason `billed`. */
export const refuseBelowBilled = (_line: OrderLine, _ordered_quantity: number, _item: AppRecord<'erp_item'>, _params: { line: string; item: string }) => {};
/** For Cancel, after `ORDER_HAS_MOVED`: not while a line has something billed. Refuses with `ORDER_HAS_MOVED`, reason `billed`. */
export const billedAtCancel = async (_ctx: Ctx, _order: string, _document: string) => {};
