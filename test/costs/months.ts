import type { MonthInFigures } from '../../src/logic/accounts/month-in-figures';
import type { Model } from '../oracle/model';

/** The month in figures of the app and of the second calculation in the same words, to compare them. Amounts as numbers: one writes 1060.00 and the other 1060. */

const CAUSES = {
  bought: 'bought', sent_back: 'sent back to suppliers', sold: 'sold', own_use: 'own use', samples: 'samples', scrap: 'scrap', opening_stock: 'opening stock', brought_back: 'brought back', counts: 'counts',
  production: 'production', added_cost: 'added cost', conversions: 'conversions', other: 'other',
} as const;
const numbers = (amounts: Record<string, string | undefined>, name = (key: string) => key) =>
  Object.fromEntries(Object.entries(amounts).filter(([, amount]) => Number(amount)).map(([key, amount]) => [name(key), Number(amount)]).sort(([a], [b]) => (a < b ? -1 : 1)));

/** `accounts` answers how the second calculation names a money account or a tax rate of the app. */
export const inApp = (month: MonthInFigures, name = (id: string) => id) => {
  const side = ({ billed, taxes, opening, written_off, open }: MonthInFigures['customers']) => ({
    billed: Number(billed), opening: Number(opening), taxes: numbers(Object.fromEntries(taxes.map(({ tax_rate, amount }) => [name(tax_rate), amount]))),
    writtenOff: numbers(Object.fromEntries(written_off.flatMap(({ currency, ...by }) => Object.entries(by).map(([reason, amount]) => [`${reason.replaceAll('_', ' ')} ${currency}`, amount])))),
    open: numbers(Object.fromEntries(open.map(({ currency, owed }) => [currency, owed]))), deposits: numbers(Object.fromEntries(open.map(({ currency, deposits }) => [currency, deposits]))),
  });
  return {
    from: month.from, through: month.through, start: Number(month.stock.start), changes: numbers(month.stock.changes, (cause) => CAUSES[cause as keyof typeof CAUSES]), end: Number(month.stock.end),
    receivedNotBilled: Number(month.received_not_billed), billedNotHere: Number(month.billed_not_here),
    outsideNotBilled: Number(month.outside_work_not_billed), outsideNotReceived: Number(month.outside_work_not_received),
    deliveredNotBilled: { atCost: Number(month.delivered_not_billed.at_cost), cameBack: Number(month.delivered_not_billed.came_back), atPrice: Number(month.delivered_not_billed.at_price) },
    settledOutside: Number(month.suppliers.settled_outside), creditedForGoods: Number(month.suppliers.credited_for_goods),
    received: numbers(Object.fromEntries(month.money.map(({ money_account, received }) => [name(money_account), received]))),
    paid: numbers(Object.fromEntries(month.money.map(({ money_account, paid }) => [name(money_account), paid]))),
    sales: side(month.customers), purchase: side(month.suppliers),
  };
};
type Compared = ReturnType<typeof inApp>;

/** The same of the second calculation, worked out now. */
export const inModel = (model: Model, from: string | null, through: string, stock = model.costs.figures(from, through)): Compared => {
  const money = model.money.monthOfMoney(from ?? '2000-01-01', through);
  const side = (name: 'sales' | 'purchase') => ({
    billed: Number(money[name].billed), opening: Number(money[name].opening), taxes: numbers(money[name].taxes), writtenOff: numbers(money.writtenOff[name]),
    open: numbers(money.atEnd[name].open), deposits: numbers(money.atEnd[name].deposits),
  });
  return {
    from: stock.from, through: stock.through, start: Number(stock.start), changes: numbers(stock.changes), end: Number(stock.end),
    receivedNotBilled: Number(stock.receivedNotBilled), billedNotHere: Number(stock.billedNotHere),
    outsideNotBilled: Number(stock.outsideWorkNotBilled ?? 0), outsideNotReceived: Number(stock.outsideWorkNotReceived ?? 0),
    deliveredNotBilled: { atCost: Number(stock.deliveredNotBilledAtCost), cameBack: Number(stock.cameBackStillBilledAtCost), atPrice: Number(money.deliveredNotBilled) },
    settledOutside: Number(stock.settledOutside), creditedForGoods: Number(money.purchase.creditedForGoods),
    received: numbers(money.received), paid: numbers(money.paid), sales: side('sales'), purchase: side('purchase'),
  };
};
