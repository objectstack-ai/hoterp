import { masterData } from '../master-data.js';
import { ratesAndTerms } from '../money/master-data.js';
import { prices } from './prices.js';

/** Customers, suppliers and items by their code, and rates by their id. */
const HAS = new Map([...masterData, ...prices, ...ratesAndTerms].flatMap(({ records }) => records as Record<string, any>[]).map((record) => [String(record.code ?? record.id), record]));

interface Line {
  item: string;
  amount: number;
}
/** The rate of a line as the line hook finds it: that of the customer or supplier, else that of the item. */
export const rateOf = (party: string, item: string): string | undefined => HAS.get(party)?.tax_rate ?? HAS.get(item)?.tax_rate;

/** What Confirm keeps of a line for its bills. */
export const keptAtConfirm = ({ quantity, unit, price, discount = 0, tax_rate }: { quantity: number; unit: string; price: number; discount?: number; tax_rate?: string }) =>
  ({ confirmed_quantity: quantity, confirmed_unit: unit, confirmed_price: price, confirmed_discount: discount, confirmed_tax_rate: tax_rate });

/** What the hooks write to the order of a customer or supplier for its lines: payment terms, tax, total with tax and deposit. Its amounts have two decimals. */
export const taxedOrder = (party: string, lines: Line[], deposit_percent?: number) => {
  const coins = (amount: number) => Math.round(amount * 100);
  const taxed = new Map<string, number>();
  for (const { item, amount } of lines) {
    const rate = rateOf(party, item);
    if (rate) taxed.set(rate, (taxed.get(rate) ?? 0) + coins(amount));
  }
  const tax = [...taxed].reduce((sum, [rate, on]) => sum + Math.round((on * HAS.get(rate)!.percentage) / 100), 0);
  const withTax = tax + lines.reduce((sum, { amount }) => sum + coins(amount), 0);
  return {
    payment_terms: HAS.get(party)!.payment_terms as string,
    tax: tax / 100,
    total_with_tax: withTax / 100,
    taxed_by_rate: Object.fromEntries([...taxed].map(([rate, on]) => [rate, on / 100])),
    ...(deposit_percent ? { deposit_percent, deposit_amount: Math.round((withTax * deposit_percent) / 100) / 100 } : {}),
  };
};
