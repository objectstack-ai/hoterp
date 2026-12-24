/** The whole model: the stock rules and, on top of them, buying and selling, and making. */
import { createMaking } from './making';
import { createStock, type ModelOptions as StockOptions } from './stock';
import { createTrade } from './trade';

export * from './stock';
export type { Bill, BillLine, MaterialIssue, Material, Operation, Report, WorkCenter, WorkOrder } from './making';
export type { DocumentLine, LineRef, Order, OrderLine, Partner, Return, ReturnLine, SalesPrice, SupplierItem, TradeDocument } from './trade';

export interface ModelOptions extends StockOptions {
  /** The organization's currency, for orders whose customer or supplier has none. */
  currency?: string;
}
export type Model = ReturnType<typeof createModel>;

export function createModel({ currency = 'USD', ...options }: ModelOptions = {}) {
  const { calls, inside } = createStock(options);
  return { ...calls, ...createTrade(inside, currency), making: createMaking(inside) };
}
