import { SALES_BILL } from '../posting/drafts.js';
import { creditedOnLine, creditLineAmounts, type CreditTexts } from './crediting.js';
import { LAST_DAY, ROWS_NAMING } from './goods-days.js';
import { BILLS_NAMING } from './sales-bills.js';

/**
 * What only credits to customers need: rule 58 of docs/stages/03/design.md, and its part of rule 59. What both sides have is in crediting.ts. **Card 4 owns this file.** The hooks have the texts
 * already in their place (src/hooks/sales-bill.hook.ts), and so have the actions of stage 2 that count returns by days. ⛔ Never copy them by hand.
 */

/** For the hook of a line, after `GOODS_ON_SALES_LINE` and with the same: what a line that names a `credited_line` takes from it. */
export const CREDITED_ON_SALES_LINE = creditedOnLine(SALES_BILL);
/** For the hook of a line, last. The tax of a line that names a `credited_line` comes from that line and not from the sum of its rate, so the tax rows and totals of a credit are written here. */
export const TAX_OF_SALES_CREDIT = creditLineAmounts(SALES_BILL);

/**
 * Rule 58: at most what is *to credit* on the goods line, and on every day from the credit's date on, *billed* stays at or above *net delivered*. Rule 59: once a credit is reversed, no more is
 * billed than was delivered, whatever came back, today or on any day from the reversal's date on.
 */
export const SALES_CREDITS: CreditTexts = {
  goodsGivenBack: `
    const onlyPrice = (line, item) => !line.order_line || item.kind === 'service';
    const goodsGivenBack = async ({ lines, goods, items, date }) => {
      const given = billedBy(lines).order_line;
      const days = given.size ? await goodsByDay({ orderLines: [...given.keys()], movementLines: [] }) : new Map();
      return [...given].flatMap(([order_line, quantity]) => {
        const own = lines.filter((line) => line.order_line === order_line && !line.price_only);
        const item = items.get(own[0].item);
        const params = { line: own.map(({ line_number }) => line_number).join(', '), goods: item.code };
        const rest = whole(toBillOn(goods.order_line.get(order_line)).to_credit_quantity);
        const inWords = (count) => inDecimals(count, Number(item.decimals));
        if (quantity > rest) return [{ reason: 'not_to_credit', params: { ...params, quantity: inWords(quantity), rest: inWords(rest) } }];
        const until = lastDayOn(daysFrom(days.get(goodsKey({ order_line })), date), ({ billed, moved }) => billed < moved, today);
        return until ? [{ reason: 'not_back_then', params: { ...params, date: until } }] : [];
      });
    };
`,
  goodsBilledAgain: `
    const again = billedBy(lines).order_line;
    if (again.size) {${BILLS_NAMING}
      const orderLinesOf = [...again.keys()];
      const days = await goodsByDay({ orderLines: orderLinesOf, movementLines: [] });
      const items = await byId('erp_item', lines.map((line) => line.item), ['code']);
      const bills = await billsNaming('sales', 'order_line', orderLinesOf, [...goods.bills.keys()]);
      for (const [order_line, quantity] of again) {
        const until = lastDayOn(daysFrom(days.get(goodsKey({ order_line })), date, { billed: quantity }), ({ billed, gone }) => billed > gone, today);
        if (!until) continue;
        const own = lines.filter((line) => line.order_line === order_line && !line.price_only);
        const params = { line: own.map(({ line_number }) => line_number).join(', '), goods: items.get(own[0].item).code };
        found.push(until === today ? { reason: 'billed_again', params: { ...params, bills: bills.get(order_line) } } : { reason: 'billed_then', params: { ...params, date: until } });
      }
    }`,
};

/**
 * Rules 38 and 40 of stage 2, counted by days as stage 3 has it: a return brings back at most what its line has left on the return's date and on every later day, with the returns and reversals dated through
 * that day. These three are for receipts and deliveries alike: `DOC` says which. This one stands in front, in Post, Reverse and Return: `returnsByDay(lineIds)` answers what came back of these lines, and
 * what did not after all because the return was reversed, by line and earliest first. What Return offers needs no change: its draft is dated today, and nothing is dated later.
 */
export const GOODS_BY_DAY = `${ROWS_NAMING}${LAST_DAY}
const returnsByDay = async (lineIds) => {
  const returning = await rowsNaming(DOC.object + '_line', 'returned_line', lineIds, ['returned_line', DOC.field, 'base_quantity']);
  const documents = await byId(DOC.object, returning.map((line) => line[DOC.field]), ['status', DOC.date]);
  const days = new Map(lineIds.map((one) => [one, []]));
  for (const { returned_line, [DOC.field]: document, base_quantity } of returning) {
    const { status, [DOC.date]: date } = documents.get(document);
    if (status !== 'draft') days.get(returned_line).push({ document, date: dayOnly(date), quantity: whole(base_quantity) * (status === 'reversal' ? -1 : 1) });
  }
  for (const some of days.values()) some.sort((a, b) => compareDays(a.date, b.date));
  return days;
};
const compareDays = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
`;
/** For Post of a return, after what has come back altogether is checked: `moved`, `sent` (the lines that are returned, by id), `originals` and `date`. Refuses with `MORE_THAN_MOVED`, reason `then`. */
export const RETURN_BY_DAY = `
  const byDay = await returnsByDay([...sent.keys()]);
  for (const [sentId, one] of sent) {
    const lines = moved.filter(({ line }) => line.returned_line === sentId);
    const states = [{ date, back: lines.reduce((sum, { base_quantity }) => sum + whole(base_quantity), 0) }];
    for (const { document, date: day, quantity } of byDay.get(sentId)) {
      if (document === id) continue;
      const last = states[states.length - 1];
      // A day counts as it ends: what came back on it and what did not after all are in no order.
      if (day > last.date) states.push({ date: day, back: last.back + quantity });
      else last.back += quantity;
    }
    const until = lastDayOn(states, ({ back }) => back > whole(one.base_quantity), date);
    if (until) throw { code: 'MORE_THAN_MOVED', reason: 'then', params: {
      line: lines.map(({ line }) => line.line_number).join(', '), item: lines[0].item.code, date: until, original: originals.get(one[DOC.field])[DOC.number],
    } };
  }`;
/**
 * For Reverse of a receipt or a delivery, after `HAS_RETURN`: not as of a day before the date on which one of its returns was reversed. `lines`, `date` and `document`. Refuses with
 * `REVERSED_TOO_EARLY`, reason `return`, which names the first day that is possible.
 */
export const RETURNED_AFTER_REVERSAL = `
  const undone = [...(await returnsByDay(lines.map((line) => line.id))).values()].flat().filter(({ quantity }) => quantity < 0).map((one) => one.date).sort();
  const first_date = undone[undone.length - 1];
  if (first_date > date) throw { code: 'REVERSED_TOO_EARLY', reason: 'return', params: { document, document_date, first_date } };`;
