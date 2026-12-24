/** The whole model: the stock rules and, on top of them, buying and selling, and what they are worth in money. */
import { createBills } from './bills';
import { createOwed } from './money';
import { createMoneyData } from './money-data';
import { createStock, type ModelOptions as StockOptions } from './stock';
import { createTrade } from './trade';
import { createUndo } from './undo';

export * from './stock';
export type { Bill, BillLine } from './bills';
export type { Payment, PaymentLine, Side, WriteOffReason } from './money';
export type { Category, ExchangeRate, MoneyAccount, TaxRate, Terms } from './money-data';
export type { DocumentLine, LineRef, Order, OrderLine, Partner, Return, ReturnLine, SalesPrice, SupplierItem, TradeDocument } from './trade';

export interface ModelOptions extends StockOptions {
  /** The organization's currency, for orders whose customer or supplier has none. */
  currency?: string;
  /** Whether parts 3A and 3B are installed. Without them the earlier stages answer as they did before. */
  billing?: boolean;
}
export type Model = ReturnType<typeof createModel>;

export function createModel({ currency = 'USD', billing = false, ...options }: ModelOptions = {}) {
  const stock = createStock(options);
  const trade = createTrade(stock.inside, currency);
  const data = createMoneyData(stock.inside, currency);
  const undo = createUndo(stock.inside.answer);
  const owed = createOwed(stock.inside, trade.inside, data.inside, undo, currency);
  const bills = createBills(stock.inside, trade.inside, data.inside, owed.inside, undo, currency);
  stock.inside.billing.installed = billing;
  return {
    ...stock.calls,
    ...trade.calls,
    money: {
      ...data.calls, ...owed.calls, ...bills.calls,
      /** Parts 3A and 3B come to a company that has worked with the earlier stages. */
      install: () => void (stock.inside.billing.installed = true),
    },
  };
}
