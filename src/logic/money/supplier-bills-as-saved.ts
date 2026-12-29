import type { LineHook, Row } from '../context.js';
import type { BillNamesLine } from '../orders/confirmed-before.js';
import { asNumber, priceInUnit } from './amounts.js';
import type { LineOnBill } from './bills-as-saved.js';
import { billNamesLine, fillInGoods, goodsOfLine, withoutGoods } from './goods-on-line.js';
import { pricesOfPlain } from './plain-prices.js';
import { refuseInactiveRate } from './tax-rates.js';

/**
 * What only suppliers' bills and credits need as they are saved: rules 69 and 72 of docs/stages/03/design.md. **Card 6 owns this file.** The functions are called where they belong (bills-as-saved.ts,
 * and orders/orders-as-saved.ts for the last). What the actions ask is in supplier-bills.ts.
 */

/**
 * For the hook of the bill, after the rest. `next` is undefined when the bill is deleted or an action changes it. Rule 60: a row of an import is refused when an ordinary draft of the supplier has its
 * number. That a number is not there twice is checked by Post, which holds the supplier for it.
 *
 * Rule 69: *Another Paper* was ticked for this number of this supplier. A save that changes one of them takes the tick away, also when it comes with one.
 */
export const supplierBillSaved = async (ctx: LineHook, { before, next, party }: { before?: Row; next: Row | undefined; party?: Row | null }) => {
  if (next?.another_paper && (!before || before.supplier !== next.supplier || asNumber(before.supplier_bill_number) !== asNumber(next.supplier_bill_number))) ctx.input.another_paper = next.another_paper = false;
  if (next?.kind !== 'opening' || !ctx.input.from_spreadsheet) return;
  const number = asNumber(next.supplier_bill_number);
  const others = await ctx.api.object('erp_purchase_bill').find({ where: { supplier: next.supplier, status: 'draft', kind: { $ne: 'opening' } }, fields: ['id', 'supplier_bill_number'], limit: 5000 });
  if (number && others.some((other) => asNumber(other.supplier_bill_number) === number)) throw { code: 'OPENING_NUMBER_ON_DRAFT', params: { party: party?.name, number } };
};

/**
 * For the hook of a line, before its amounts, and nothing where `bill` is null. What it writes goes to `line` and to `ctx.input`. The paper decides here and not the order (rule 69): what comes from
 * the order or the movement is there for whoever enters nothing else.
 *
 * - A line that names an **order line** has its item. Description, price, discount and tax rate are those of the order as last confirmed until others are entered, and stay then. In another unit the
 *   price that is on the line is worked out for that one, unless a new one is entered with it.
 * - A **plain line** has the item of the movement, and the price that *Bill* gives it (`pricesOfPlain`) in the same way.
 * - The tax rate of an order line is taken as it is, also an inactive one. No other inactive one is taken anew.
 * - What was *settled outside* keeps the tax rate of its order line (rule 60).
 */
export const goodsOnPurchaseLine = async (ctx: LineHook, { bill, ...taken }: LineOnBill) => {
  const { line, before } = taken;
  if (!bill || ctx.event === 'beforeDelete' || line.credited_line) return;
  const of = await goodsOfLine(ctx, 'purchase', { ...taken, bill });
  const { put, changed, entered, goods, named, item, others } = of;
  if (item && named) {
    const holds = await fillInGoods(ctx, line, of);
    // A form sends the discount 0 with a new line before anybody enters one.
    const ownDiscount = entered('discount') && (before || Number(line.discount));
    if (goods === 'order_line') {
      const chooses = await of.choosesRate();
      const tax_rate = named.tax_rate ?? null;
      if (others) {
        put({ ...(ownDiscount ? {} : { discount: Number(named.discount ?? 0) }), ...(entered('description') && line.description ? {} : { description: named.description ?? null }) });
        if (!chooses && !(before ? changed('tax_rate') : line.tax_rate)) put({ tax_rate });
      }
      if (chooses) await of.rateOfParty();
      else if (bill.kind === 'settled_outside') put({ tax_rate });
      if (chooses || (line.tax_rate || null) !== (tax_rate || null)) await refuseInactiveRate(ctx, line, before);
      if (others && !(entered('price') && line.price != null))
        put({ price: named.price == null || named.holds == null ? null : priceInUnit(Number(named.price), named.holds, holds) });
    } else {
      if (others && !ownDiscount) put({ discount: 0 });
      await of.rateOfParty();
      await refuseInactiveRate(ctx, line, before);
      if (line.price == null || (others && !entered('price'))) {
        const { movement_date } = (await ctx.api.object('erp_stock_movement').findOne({ where: { id: named.stock_movement } }))!;
        const [price] = await pricesOfPlain(ctx, 'purchase', { party: bill.supplier, currency: bill.currency }, [{ moved: named, movement_date, values: line as any }]);
        put({ price });
      }
    }
    if (!others && changed('unit') && !entered('price') && before.price != null) put({ price: priceInUnit(Number(before.price), Number(before.base_units_per_unit), holds) });
  } else if (!goods) {
    await withoutGoods(of, before);
    await refuseInactiveRate(ctx, line, before);
  }
};

/** For the hook of a line, after its goods: only what is *price only* and names the bill line of a stock item can be *for goods sent back* (rule 72). A service never was in stock. */
export const sentBackOnLine = async (ctx: LineHook, { line, bill }: { line: Row; bill: Row | null }) => {
  if (!bill || ctx.event === 'beforeDelete' || !line.for_goods_sent_back) return;
  const goods = line.credited_line && line.price_only && line.item && (await ctx.api.object('erp_item').findOne({ where: { id: line.item }, fields: ['kind'] }));
  if (!goods || goods.kind === 'service') ctx.input.for_goods_sent_back = line.for_goods_sent_back = false;
};

/** For the hook of a purchase order's line, as it is deleted. */
export const purchaseBillNamesLine: BillNamesLine = (...given) => billNamesLine('purchase')(...given);
