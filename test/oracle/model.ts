/** The whole model: the stock rules and, on top of them, buying and selling, purchase requests, what they are worth in money, and making. */
import { createBills } from './bills';
import { createCosts } from './cost';
import { createExports } from './export';
import { createMaking } from './making';
import { createOwed } from './money';
import { createMoneyData } from './money-data';
import { createMonth } from './month';
import { createRequests } from './requests';
import { createStock, type ModelOptions as StockOptions } from './stock';
import { createTrade } from './trade';
import { createUndo } from './undo';

export * from './stock';
export type { AddedCost, CostLine, Journal, Margin, MonthInFigures, SetCost, ValueRow } from './cost';
export type { Payment, PaymentLine, Side, WriteOffReason } from './money';
export type { Category, ExchangeRate, MoneyAccount, TaxRate, Terms } from './money-data';
export type { Bill, BillLine, MaterialIssue, Material, Operation, Report, WorkCenter, WorkOrder } from './making';
export type { Person, PurchaseRequest, RequestLine } from './requests';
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
  const requests = createRequests(stock.inside, trade.inside);
  const data = createMoneyData(stock.inside, currency);
  const undo = createUndo(stock.inside.answer);
  const owed = createOwed(stock.inside, trade.inside, data.inside, undo, currency);
  const bills = createBills(stock.inside, trade.inside, data.inside, owed.inside, undo, currency);
  const exports = createExports(stock.inside, data.inside, owed.inside, bills.inside, undo);
  const month = createMonth(stock.inside, trade.inside, data.inside, owed.inside, bills.inside, currency);
  stock.inside.billing.installed = billing;
  const costs = createCosts(stock.inside, trade.inside, data.inside, currency, bills.inside.billFigures);
  if (withCosts) costs.install();
  return {
    ...stock.calls,
    ...trade.calls,
    ...requests,
    making: createMaking(stock.inside),
    money: {
      ...data.calls, ...owed.calls, ...bills.calls, ...exports.calls, ...month,
      /** Parts 3A and 3B come to a company that has worked with the earlier stages. */
      install: () => void (stock.inside.billing.installed = true),
    },
    costs,
  };
}
