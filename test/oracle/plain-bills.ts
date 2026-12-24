/**
 * Bills and credits as plain figures, for the costs alone: whoever gives one says what each line comes to. Only what the costs rest on is
 * checked, that a credit fits on every day (rule 57) and that no bill is reversed under a credit or a cost entry (rules 59 and 76).
 */
import { formatDecimal, parseDecimal } from './decimal';
import type { MoneyData } from './money-data';
import { refuse, type Day, type Decimal, type Goods, type Stock } from './stock';
import { goodsKey, type BillFigures } from './valuation';

export interface PlainBillLine {
  /** What a bill bills. A credit's is that of the line it names. */
  goods?: Goods;
  credits?: { bill: string; line: number };
  /** In the base unit. Left out on a line without goods, and on a credit that is *price only*. */
  quantity?: Decimal;
  amount: Decimal;
  /** Only when it counts as cost. */
  tax?: Decimal;
  category?: string;
  forGoodsSentBack?: boolean;
}
export interface PlainBill {
  id: string;
  side: BillFigures['side'];
  kind: BillFigures['kind'];
  partner: string;
  currency: string;
  date: Day;
  lines: PlainBillLine[];
}

export function createPlainBills({ billing, costs, answer, known, dayOf, now, accountsClosedThrough }: Stock['inside'], data: MoneyData['inside']) {
  const bills: BillFigures[] = [];
  const billOf = (id: string) => known(bills.find((one) => one.id === id), `bill ${id}`);
  const lineOf = ({ bill, line }: { bill: string; line: number }) => known(billOf(bill).lines.find((one) => one.line === line), `line ${line} of ${bill}`);
  const isPosted = ({ reverses, reversedBy }: BillFigures) => reverses === undefined && reversedBy === undefined;

  const checkDate = (date: Day) => {
    if (date > dayOf(now()) || date <= accountsClosedThrough()) refuse(86, `${date} is later than today or closed`);
  };
  /** Rule 57: what the credits dated through a day have left of a bill line. */
  const leftOf = (ref: { bill: string; line: number }, day: Day) => {
    const { quantity, amount } = lineOf(ref);
    const left = { quantity, amount };
    for (const credit of bills) {
      if (credit.kind !== 'credit' || credit.date > day) continue;
      const sign = credit.reverses === undefined ? 1n : -1n;
      for (const line of credit.lines) {
        if (line.credits?.bill !== ref.bill || line.credits.line !== ref.line) continue;
        left.quantity -= sign * line.quantity;
        left.amount -= sign * line.amount;
      }
    }
    return left;
  };
  const checkLeft = (refs: { bill: string; line: number }[], from: Day) => {
    const days = [...new Set([from, ...bills.map(({ date }) => date).filter((date) => date > from)])];
    for (const ref of refs) for (const day of days) {
      const { quantity, amount } = leftOf(ref, day);
      if (quantity < 0n || amount < 0n) refuse(57, `Line ${ref.line} of ${ref.bill} has not enough left on ${day}`);
    }
  };

  billing.billed = (goods) => bills.filter(isPosted).flatMap(({ kind, lines }) => lines.map((line) => ({ line, sign: kind === 'credit' ? -1n : 1n })))
    .reduce((sum, { line, sign }) => (line.goods && goodsKey(line.goods) === goodsKey(goods) ? sum + sign * line.quantity : sum), 0n);
  billing.names = (goods) => bills.some(({ lines }) => lines.some((line) => line.goods && goodsKey(line.goods) === goodsKey(goods)));

  return {
    figures: () => bills,
    post: ({ currency, ...bill }: PlainBill) => answer(() => {
      checkDate(bill.date);
      const rate = data.exchangeOn(currency, bill.date) ?? refuse(55, `No rate for ${currency} on ${bill.date}`);
      const lines = bill.lines.map(({ quantity = 0, amount, tax, ...line }, index) => {
        const { goods } = line.credits ? lineOf(line.credits) : line;
        return { ...line, goods, line: index + 1, quantity: parseDecimal(quantity)!, amount: parseDecimal(amount)!, tax: parseDecimal(tax ?? 0)!, taxIsCost: tax !== undefined };
      });
      const credits = lines.flatMap((line) => line.credits ?? []);
      for (const ref of credits) {
        if (!isPosted(billOf(ref.bill)) || bill.date < billOf(ref.bill).date) refuse(57, `${ref.bill} is reversed or later`);
        if (costs.names(ref.bill, ref.line)) refuse(76, `A cost entry names line ${ref.line} of ${ref.bill}`);
      }
      bills.push({ ...bill, rate, lines });
      try {
        checkLeft(credits, bill.date);
      } catch (error) {
        bills.pop();
        throw error;
      }
    }),
    reverse: (id: string, as: string, date: Day) => answer(() => {
      const bill = billOf(id);
      if (!isPosted(bill)) refuse(8, `${id} is reversed`);
      if (date < bill.date) refuse(59, `${date} is before ${id}`);
      checkDate(date);
      if (bills.some((one) => isPosted(one) && one.kind === 'credit' && one.lines.some(({ credits }) => credits?.bill === id))) refuse(59, `${id} has a credit`);
      if (bill.lines.some(({ line }) => costs.names(id, line))) refuse(76, `A cost entry names ${id}`);
      bill.reversedBy = as;
      bills.push({ ...bill, id: as, date, reversedBy: undefined, reverses: id });
    }),
    /** What is left of a bill line on every day from this one on. */
    left: (ref: { bill: string; line: number }, from: Day) => {
      const days = [from, ...bills.map(({ date }) => date).filter((date) => date > from)].map((day) => leftOf(ref, day));
      const least = (of: 'quantity' | 'amount') => days.map((one) => one[of]).reduce((a, b) => (a < b ? a : b));
      return { quantity: formatDecimal(least('quantity')), amount: formatDecimal(least('amount')) };
    },
  };
}
