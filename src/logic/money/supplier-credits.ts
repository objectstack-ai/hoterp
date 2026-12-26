import { inDecimals, whole } from '../quantities.js';
import { refuseAll, type Finding } from '../refusals.js';
import { lineNumbers, type CreditRules } from './crediting.js';
import { notAccepted, typedOver } from './differences.js';
import { paperWrong } from './posting-bills.js';
import { plainToBill, toBillOn } from './to-bill.js';

/**
 * What only the credit of a supplier needs, beside what both sides have in crediting.ts: rule 72 of docs/stages/03/design.md. Card 6 of stage 3 owns this file.
 *
 * At most what is *billed, not here* on the goods line, also of what is still to come, and on any date, for the paper may be there before the goods go back. The paper is checked as that of a bill is.
 * A credit is reversed whatever was billed meanwhile: the goods show as *billed, not here* then (rule 59).
 */
export const SUPPLIER_CREDITS: CreditRules = {
  onlyPrice: () => false,
  async goodsGivenBack(_ctx, { lines, goods, items }) {
    const ofGoods = lines.filter(({ price_only }) => !price_only);
    return (['order_line', 'movement_line'] as const).flatMap((field) => [...new Set<string>(ofGoods.map((line) => line[field]).filter(Boolean))].flatMap((named): Finding[] => {
      const own = ofGoods.filter((line) => line[field] === named);
      const quantity = own.reduce((sum, line) => sum + whole(line.base_quantity), 0);
      const row = goods[field].get(named)!;
      const { not_here_quantity } = field === 'order_line' ? toBillOn(row) : plainToBill(row, goods.movements.get(row.stock_movement)!);
      const rest = whole(not_here_quantity ?? 0);
      if (quantity <= rest) return [];
      const { code, decimals } = items.get(own[0].item)!;
      const inWords = (count: number) => inDecimals(count, Number(decimals));
      return [{ reason: field === 'order_line' ? 'still_here' : 'bought_and_here', params: { line: lineNumbers(own), goods: code!, quantity: inWords(quantity), rest: inWords(rest) } }];
    }));
  },
  async onPaper(ctx, bill, { lines, amounts, taxes, items }) {
    const wrong = await paperWrong(ctx, bill, taxes.totals.total);
    if (wrong.length) refuseAll('BILL_NOT_POSTED', wrong, { document: bill.bill_number });
    const typed = notAccepted(bill, typedOver(bill, lines, { amounts, taxes }, items));
    if (typed.length) refuseAll('DIFFERENCE_NOT_ACCEPTED', typed, { document: bill.bill_number }, null);
  },
};
