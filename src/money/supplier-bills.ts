import { PURCHASE_BILL } from '../posting/drafts.js';
import { PRICING } from '../posting/pricing.js';
import { creditedOnLine, creditLineAmounts } from './crediting.js';
import { billNamesLine, goodsOfLine, outsideOfLine, pricesOfPlain, ratesOfOtherParty, WITHOUT_GOODS } from './goods-on-line.js';
import { TAX_ROWS } from './tax-rows.js';

/**
 * What only suppliers' bills and credits need as they are saved: rules 69 and 72 of docs/stages/03/design.md. **Card 6 owns this file.** The hooks have the texts already in their place
 * (src/hooks/purchase-bill.hook.ts). What the actions ask is in src/logic/money/supplier-bills.ts. ⛔ Never copy them by hand.
 */

/**
 * For the hook of the bill, last: `next`, `before` and `party`. The total on the paper has no more decimals than its currency. That a number is not there twice is checked by Post, which holds the
 * supplier for it. A hook of its own writes the number in capitals (src/hooks/codes.hook.ts).
 */
export const SUPPLIER_BILL_SAVED = `${TAX_ROWS}
      if (next && next.status !== 'reversal') refuseDecimals(next.total_on_paper, next.currency);${ratesOfOtherParty('purchase')}`;

/**
 * For the hook of a line, between `billLineAsSaved` and `billLineAmounts`: `line`, `before`, `byPerson`, and `bill`, null where there is nothing to do. What it writes goes to `line` and to
 * `ctx.input`. The paper decides here and not the order (rule 69): what comes from the order or the movement is there for whoever enters nothing else.
 *
 * - A line that names an **order line** has its item. Description, price, discount and tax rate are those of the order as last confirmed until others are entered, and stay then. In another unit the
 *   price that is on the line is worked out for that one, unless a new one is entered with it.
 * - A **plain line** has the item of the movement, and the price that *Bill* gives it (`pricesOfPlain`) in the same way.
 * - The tax rate of an order line is taken as it is, also an inactive one. No other inactive one is taken anew.
 * - What was *settled outside* keeps the tax rate of its order line (rule 60).
 */
export const GOODS_ON_PURCHASE_LINE = `${outsideOfLine}
      if (bill && ctx.event !== 'beforeDelete' && !line.credited_line) {${PRICING}${pricesOfPlain('purchase')}${goodsOfLine('purchase')}
        if (item) {
          await fillIn();
          const holds = line.base_units_per_unit;
          // A form sends the discount 0 with a new line before anybody enters one.
          const ownDiscount = entered('discount') && (before || Number(line.discount));
          if (goods === 'order_line') {
            const chooses = await choosesRate();
            if (others) {
              put({ ...(ownDiscount ? {} : { discount: Number(named.discount ?? 0) }), ...(entered('description') && line.description ? {} : { description: named.description ?? null }) });
              if (!chooses && !(before ? changed('tax_rate') : line.tax_rate)) put({ tax_rate: named.tax_rate ?? null });
            }
            if (!chooses && bill.kind === 'settled_outside') put({ tax_rate: named.tax_rate ?? null });
            if (chooses) await rateOfParty();
            if (chooses || (line.tax_rate || null) !== (named.tax_rate || null)) await refuseInactiveRate();
            if (others && !(entered('price') && line.price != null))
              put({ price: named.price == null || named.holds == null ? null : priceInUnit(Number(named.price), named.holds, holds) });
          } else {
            if (others && !ownDiscount) put({ discount: 0 });
            await rateOfParty();
            await refuseInactiveRate();
            if (line.price == null || (others && !entered('price'))) {
              const movement = await ctx.api.object('erp_stock_movement').findOne({ where: { id: named.stock_movement } });
              const [price] = await pricesOfPlain(bill, [{ moved: named, movement_date: movement.movement_date, values: line }]);
              put({ price });
            }
          }
          if (!others && changed('unit') && !entered('price') && before.price != null) put({ price: priceInUnit(Number(before.price), Number(before.base_units_per_unit), holds) });
        } else if (!goods) {${WITHOUT_GOODS}
          await refuseInactiveRate();
        }
      }
`;
/** For the hook of a line, after `GOODS_ON_PURCHASE_LINE` and with the same: what a line that names a `credited_line` takes from it. Only what is *price only* can be *for goods sent back* (rule 72). */
export const CREDITED_ON_PURCHASE_LINE = `${creditedOnLine(PURCHASE_BILL)}
      if (bill && ctx.event !== 'beforeDelete' && line.for_goods_sent_back && !(line.credited_line && line.price_only && line.item)) ctx.input.for_goods_sent_back = line.for_goods_sent_back = false;
`;
/** For the hook of a line, last, as `TAX_OF_SALES_CREDIT` in sales-credits.ts. An amount and a tax that were typed over to match the paper stay (rule 69). */
export const TAX_OF_PURCHASE_CREDIT = creditLineAmounts(PURCHASE_BILL);

/** For the hook of a purchase order's line. */
export const PURCHASE_BILL_NAMES_LINE = billNamesLine('purchase');
