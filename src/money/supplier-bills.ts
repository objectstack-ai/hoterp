import { PURCHASE_BILL } from '../posting/drafts.js';
import { PRICING } from '../posting/pricing.js';
import { creditedOnLine, creditLineAmounts, type CreditTexts } from './crediting.js';
import { billNamesLine, goodsOfLine, outsideOfLine, pricesOfPlain, ratesOfOtherParty, WITHOUT_GOODS } from './goods-on-line.js';
import { TAX_ROWS } from './tax-rows.js';

/**
 * What only suppliers' bills and credits need as they are saved: rules 69 and 72 of docs/stages/03/design.md. **Card 6 owns this file.** The hooks have the texts already in their place
 * (src/hooks/purchase-bill.hook.ts), and so have the actions of a purchase order that ask what is billed. ⛔ Never copy them by hand.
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

/**
 * Rule 72: at most what is *billed, not here* on the goods line, also of what is still to come, and on any date, for the paper may be there before the goods go back. The paper is checked as that of
 * a bill is. A credit is reversed whatever was billed meanwhile: the goods show as *billed, not here* then (rule 59).
 */
export const SUPPLIER_CREDITS: CreditTexts = {
  goodsGivenBack: `
    const onlyPrice = () => false;
    const goodsGivenBack = ({ lines, goods, items }) => ['order_line', 'movement_line'].flatMap((field) => [...billedBy(lines)[field]].flatMap(([named, quantity]) => {
      const row = goods[field].get(named);
      const { not_here_quantity } = field === 'order_line' ? toBillOn(row) : plainToBill(row, goods.movements.get(row.stock_movement));
      const rest = whole(not_here_quantity);
      if (quantity <= rest) return [];
      const own = lines.filter((line) => line[field] === named && !line.price_only);
      const item = items.get(own[0].item);
      const inWords = (count) => inDecimals(count, Number(item.decimals));
      return [{ reason: field === 'order_line' ? 'still_here' : 'bought_and_here', params: { line: own.map(({ line_number }) => line_number).join(', '), goods: item.code, quantity: inWords(quantity), rest: inWords(rest) } }];
    }));
`,
  onPaper: `
    refuse(await paperWrong(bill, taxes.totals.total));
    const typed = notAccepted(bill, typedOver(bill, lines, { amounts, taxes }, items));
    if (typed.length) refuseAll('DIFFERENCE_NOT_ACCEPTED', typed, { document }, null);`,
};

/** For the hook of a purchase order's line. */
export const PURCHASE_BILL_NAMES_LINE = billNamesLine('purchase');
/**
 * For Confirm of a purchase order, for each line after `LESS_THAN_DELIVERED`: a line is not lowered to less than is billed of it (rule 31). `line`, `ordered_quantity`, `item` and `params`. A bill for
 * more than was ordered, which was accepted, holds up no Confirm that lowers nothing.
 */
export const BILLED_AT_CONFIRM = `
    const billed = whole(line.billed_quantity ?? 0);
    if (whole(ordered_quantity) < whole(line.ordered_quantity) && whole(ordered_quantity) < billed) {
      const inWords = (count) => inDecimals(count, Number(item.decimals));
      throw { code: 'LESS_THAN_DELIVERED', reason: 'billed', params: { ...params, quantity: inWords(whole(ordered_quantity)), billed: inWords(billed) } };
    }`;
/** For Cancel of a purchase order, after `ORDER_HAS_MOVED`: not while a line has something billed (rule 32). `id` and `document`. */
export const BILLED_AT_CANCEL = `
  const [billed] = await Line.find({ where: { purchase_order: id, billed_quantity: { $gt: 0 } }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 1 });
  if (billed) {
    const item = (await byId('erp_item', [billed.item])).get(billed.item);
    throw { code: 'ORDER_HAS_MOVED', reason: 'billed', params: { document, line: String(billed.line_number), item: item.code, billed: inDecimals(whole(billed.billed_quantity), Number(item.decimals)) } };
  }`;
