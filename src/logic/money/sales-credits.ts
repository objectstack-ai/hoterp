import type { Ctx, Row } from '../context.js';
import { dayText } from '../days.js';
import type { documentOf, GoodsLine } from '../goods/documents.js';
import { inDecimals, whole } from '../quantities.js';
import { byId, compare, rowsById } from '../records.js';
import type { Finding } from '../refusals.js';
import type { CheckedLine } from '../stock/lines.js';
import { goodsOfOrders, lineNumbers, type CreditRules } from './crediting.js';
import { daysFrom, goodsByDay, goodsKey, lastDayOn, rowsNaming } from './goods-days.js';
import { billsNaming } from './sales-bills.js';
import { toBillOn } from './to-bill.js';

/**
 * What only credits to customers need: rule 58 of docs/stages/03/design.md, and its part of rule 59; and returns counted by days, for customers and suppliers alike. What both sides have is in
 * crediting.ts and credits-as-saved.ts. **Card 4 owns this file.**
 */

/**
 * Rule 58: at most what is *to credit* on the goods line, and on every day from the credit's date on, *billed* stays at or above *net delivered*. Rule 59: once a credit is reversed, no more is
 * billed than was delivered, whatever came back, today or on any day from the reversal's date on.
 */
export const SALES_CREDITS: CreditRules = {
  onlyPrice: (line, item) => !line.order_line || item.kind === 'service',
  async goodsGivenBack(ctx, { lines, goods, items, date, today }) {
    const given = goodsOfOrders(lines);
    const days = given.size ? await goodsByDay(ctx, 'sales', { orderLines: [...given.keys()], movementLines: [] }) : new Map();
    return [...given].flatMap(([order_line, { quantity, own }]): Finding[] => {
      const { code, decimals } = items.get(own[0].item)!;
      const params = { line: lineNumbers(own), goods: code! };
      const rest = whole(toBillOn(goods.order_line.get(order_line)!).to_credit_quantity);
      const inWords = (count: number) => inDecimals(count, Number(decimals));
      if (quantity > rest) return [{ reason: 'not_to_credit', params: { ...params, quantity: inWords(quantity), rest: inWords(rest) } }];
      const until = lastDayOn(daysFrom(days.get(goodsKey({ order_line })!), date), ({ billed, moved }) => billed < moved, today);
      return until ? [{ reason: 'not_back_then', params: { ...params, date: until } }] : [];
    });
  },
  async goodsBilledAgain(ctx, { lines, goods, date, today }) {
    const again = goodsOfOrders(lines);
    if (!again.size) return [];
    const days = await goodsByDay(ctx, 'sales', { orderLines: [...again.keys()], movementLines: [] });
    const items = await byId(ctx, 'erp_item', lines.map((line) => line.item), ['code']);
    const bills = await billsNaming(ctx, 'sales', 'order_line', [...again.keys()], [...goods.bills.keys()]);
    return [...again].flatMap(([order_line, { quantity, own }]): Finding[] => {
      const until = lastDayOn(daysFrom(days.get(goodsKey({ order_line })!), date, { billed: quantity }), ({ billed, gone }) => billed > gone, today);
      if (!until) return [];
      const params = { line: lineNumbers(own), goods: items.get(own[0].item)!.code! };
      return [until === today ? { reason: 'billed_again', params: { ...params, bills: bills.get(order_line)! } } : { reason: 'billed_then', params: { ...params, date: until } }];
    });
  },
};

/**
 * Rules 38 and 40 of stage 2, counted by days as rule 58 of docs/stages/03/design.md has it. A return brings back at most what its line has left on the return's date and on every later day, with the
 * returns and reversals dated through that day. These are for receipts and deliveries alike: `DOC` says which. What Return offers needs no change: its draft is dated today, and nothing is dated later.
 */
type Doc = ReturnType<typeof documentOf>['DOC'];
/** What came back of these lines, and what did not after all because the return was reversed, by line and earliest first. */
const returnsByDay = async (ctx: Ctx, DOC: Doc, lineIds: string[]) => {
  const returning = await rowsNaming(ctx, `${DOC.object}_line`, 'returned_line', lineIds, ['returned_line', DOC.field, 'base_quantity']);
  const documents = await rowsById(ctx, DOC.object, returning.map((line) => line[DOC.field]), ['status', DOC.date]);
  const days = new Map(lineIds.map((id) => [id, [] as { document: string; date: string; quantity: number }[]]));
  for (const line of returning) {
    const { status, [DOC.date]: date } = documents.get(line[DOC.field])!;
    if (status !== 'draft') days.get(line.returned_line)!.push({ document: line[DOC.field], date: dayText(date), quantity: whole(line.base_quantity) * (status === 'reversal' ? -1 : 1) });
  }
  for (const some of days.values()) some.sort((a, b) => compare(a.date, b.date));
  return days;
};

/** For Post of the return `id`, after what has come back altogether is checked. `sent` are the lines that are returned, by id. Refuses with `MORE_THAN_MOVED`, reason `then`. */
export const returnByDay = async (
  ctx: Ctx, DOC: Doc, { id, moved, sent, originals, date }: { id: string; moved: CheckedLine<GoodsLine>[]; sent: Map<string, Row>; originals: Map<string, Row>; date: string },
) => {
  const byDay = await returnsByDay(ctx, DOC, [...sent.keys()]);
  for (const [sentId, one] of sent) {
    const lines = moved.filter(({ line }) => line.returned_line === sentId);
    const states = [{ date, back: lines.reduce((sum, { base_quantity }) => sum + whole(base_quantity), 0) }];
    for (const { document, date: day, quantity } of byDay.get(sentId)!) {
      if (document === id) continue;
      const last = states[states.length - 1];
      // A day counts as it ends: what came back on it and what did not after all are in no order.
      if (day > last.date) states.push({ date: day, back: last.back + quantity });
      else last.back += quantity;
    }
    const until = lastDayOn(states, ({ back }) => back > whole(one.base_quantity), date);
    if (until) throw { code: 'MORE_THAN_MOVED', reason: 'then', params: {
      line: lineNumbers(lines.map(({ line }) => line)), item: lines[0].item.code, date: until, original: originals.get(one[DOC.field])![DOC.number],
    } };
  }
};
/**
 * For Reverse of a receipt or a delivery, after `HAS_RETURN`: not as of a day before the date on which one of its returns was reversed. Refuses with `REVERSED_TOO_EARLY`, reason `return`, which names the
 * first day that is possible.
 */
export const returnedAfterReversal = async (ctx: Ctx, DOC: Doc, { lines, date, document_date, document }: { lines: GoodsLine[]; date: string; document_date: string; document: string }) => {
  const undone = [...(await returnsByDay(ctx, DOC, lines.map((line) => line.id))).values()].flat().filter(({ quantity }) => quantity < 0).map((one) => one.date).sort();
  const first_date = undone[undone.length - 1];
  if (first_date > date) throw { code: 'REVERSED_TOO_EARLY', reason: 'return', params: { document, document_date, first_date } };
};
