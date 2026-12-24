/** The whole model: the stock rules and, on top of them, buying and selling, and what they are worth in money. */
import { createCosts } from './cost';
import { createMoneyData } from './money-data';
import { createPlainBills } from './plain-bills';
import { createStock, type ModelOptions as StockOptions } from './stock';
import { createTrade } from './trade';

export * from './stock';
export type { AddedCost, CostLine, Journal, Margin, MonthInFigures, SetCost, ValueRow } from './cost';
export type { Category, ExchangeRate, MoneyAccount, TaxRate, Terms } from './money-data';
export type { PlainBill, PlainBillLine } from './plain-bills';
export type { DocumentLine, LineRef, Order, OrderLine, Partner, Return, ReturnLine, SalesPrice, SupplierItem, TradeDocument } from './trade';

export interface ModelOptions extends StockOptions {
  /** The organization's currency, for orders whose customer or supplier has none. */
  currency?: string;
  /** Whether parts 3A and 3B are installed. Without them the earlier stages answer as they did before. */
  billing?: boolean;
  /** Whether part 3C is installed too, from the beginning. `costs.install()` does it later. */
  costs?: boolean;
}
export type Model = ReturnType<typeof createModel>;

export function createModel({ currency = 'USD', costs: withCosts = false, billing = withCosts, ...options }: ModelOptions = {}) {
  const stock = createStock(options);
  const trade = createTrade(stock.inside, currency);
  const data = createMoneyData(stock.inside, currency);
  stock.inside.billing.installed = billing;
  const plainBills = createPlainBills(stock.inside, data.inside);
  const costs = createCosts(stock.inside, trade.inside, data.inside, currency, plainBills.figures);
  if (withCosts) costs.install();
  return { ...stock.calls, ...trade.calls, money: { ...data.calls }, costs, plainBills };
}
