import { SALES_BILL } from '../posting/drafts.js';
import { creditedOnLine, creditLineAmounts } from './crediting.js';

/**
 * What only credits to customers need as they are saved: rules 57 and 58 of docs/stages/03/design.md. **Card 4 owns this file.** The hooks have the texts already in their place
 * (src/hooks/sales-bill.hook.ts). What the actions ask is in src/logic/money/sales-credits.ts. ⛔ Never copy them by hand.
 */

/** For the hook of a line, after `GOODS_ON_SALES_LINE` and with the same: what a line that names a `credited_line` takes from it. */
export const CREDITED_ON_SALES_LINE = creditedOnLine(SALES_BILL);
/** For the hook of a line, last. The tax of a line that names a `credited_line` comes from that line and not from the sum of its rate, so the tax rows and totals of a credit are written here. */
export const TAX_OF_SALES_CREDIT = creditLineAmounts(SALES_BILL);
