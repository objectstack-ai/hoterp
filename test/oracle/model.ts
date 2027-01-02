/** The whole model: the stock rules and, on top of them, buying and selling, purchase requests, blanket orders, what they are worth in money, making, and inspecting. */
import { createApprovals } from './approvals';
import { createBalances } from './balances';
import { createBills } from './bills';
import { createBlankets } from './blanket';
import { createConverting } from './converting';
import { createConvertingCosts } from './converting-cost';
import { createCorrecting } from './correcting';
import { createCosts } from './cost';
import { createDocumentApprovals } from './document-approvals';
import { createExports } from './export';
import { createMaking } from './making';
import { createOutside } from './outside';
import { createMakingCosts } from './making-cost';
import { createOutsideCosts } from './outside-cost';
import { createPlanner } from './planner';
import { createOwed } from './money';
import { createMoneyData } from './money-data';
import { createMonth } from './month';
import { createQuality } from './quality';
import { createRequests } from './requests';
import { createMissing } from './missing';
import type { PermissionSet } from './roles';
import { createShelves, type LooseRow } from './shelves';
import { createSummary } from './summary';
import { createStock, type Day, type ModelOptions as StockOptions } from './stock';
import { createTrade } from './trade';

export * from './stock';
export type { AddedCost, CostLine, Journal, Margin, MonthInFigures, SetCost, ValueRow } from './cost';
export type { Payment, PaymentLine, Side, WriteOffReason } from './money';
export type { Category, ExchangeRate, MoneyAccount, TaxRate, Terms } from './money-data';
export type { ApprovalKind, ApprovalRule, ApprovalSettings, Colleague } from './document-approvals';
export type { Conversion, ConversionLine } from './converting';
export type { Shelf } from './shelves';
export type { Check, CheckNotice, Closing, Difference, KeptNumber, KeptOn, SaidOfLine } from './balances';
export type { BlanketLine, BlanketOrder } from './blanket';
export type { Bill, BillLine, MaterialIssue, Material, Operation, Report, WorkCenter, WorkOrder } from './making';
export type { BatchLine, Period, SummaryAtCost, SummaryLine, WarehouseLine } from './summary';
export type { Person, PurchaseRequest, RequestLine } from './requests';
export type { Decision, Deciding, GoodsHere, InspectionPlan, ItemPlans, PlanCheck, QualityPerson, RowResult } from './quality';
export type { DocumentLine, Order, OrderLine, Partner, Return, ReturnLine, SalesPrice, SupplierItem, TradeDocument } from './trade';

export interface ModelOptions extends StockOptions {
  /** The organization's currency, for orders whose customer or supplier has none. */
  currency?: string;
  /** Whether parts 3A and 3B are installed. Without them the earlier stages answer as they did before. */
  billing?: boolean;
  /** Whether part 3C is installed too, from the beginning. `costs.install()` does it later. */
  costs?: boolean;
  /** Whether part 4B is installed, from the beginning. `making.install()` does it later. */
  workOrderReservations?: boolean;
  /** Whether part 4C is installed from the beginning. `costs.making.install()` does it later. Until then what is made is a receipt without a cost. */
  workOrderCosts?: boolean;
  /** Whether part 5C is installed too, from the beginning. `costs.outside.install()` does it later. Until then work done outside costs a work order nothing. */
  outsideWorkCosts?: boolean;
  /** Whether part 7C is installed from the beginning, as it is when left out. `approval.install()` does it later. Without a row it asks nobody. */
  documentApprovals?: boolean;
  /** Whether part 7F is installed, from the beginning. `keeping.install()` does it later. Without it a closing asks for no check. */
  checksBalances?: boolean;
}
export type Model = ReturnType<typeof createModel>;

export function createModel({ currency = 'USD', costs: withCosts = false, billing = withCosts, workOrderReservations = false, outsideWorkCosts = false, workOrderCosts = outsideWorkCosts, documentApprovals = true, checksBalances = false, ...options }: ModelOptions = {}) {
  const stock = createStock(options);
  /** One for all: a receipt of work done outside changes a purchase order and a work order. */
  const { undo } = stock.inside;
  const shelves = createShelves(stock.inside);
  const trade = createTrade(stock.inside, currency);
  const requests = createRequests(stock.inside, trade.inside);
  const making = createMaking(stock.inside, workOrderReservations);
  const converting = createConverting(stock.inside, making.inside.isKnownBatch);
  const missing = createMissing(stock.inside, trade.inside, requests.inside, making.inside);
  const data = createMoneyData(stock.inside, trade.inside, currency);
  const approvals = createApprovals(stock.inside, data.inside, undo, currency);
  const owed = createOwed(stock.inside, trade.inside, data.inside, approvals.inside, undo, currency);
  const bills = createBills(stock.inside, trade.inside, data.inside, owed.inside, approvals.inside, undo, currency);
  const month = createMonth(stock.inside, trade.inside, data.inside, owed.inside, bills.inside, currency);
  stock.inside.billing.installed = billing;
  const approval = createDocumentApprovals(stock.inside, trade.inside, data.inside, bills.inside.totalOf, documentApprovals);
  const costs = createCosts(stock.inside, trade.inside, data.inside, currency, bills.inside.billFigures, () => exports.journalDays(),
    (document) => (making.inside.issues.get(document) ?? making.inside.reports.get(document))?.order, converting.inside.linesOf);
  const summary = createSummary(stock.inside, (day) => costs.inside.through(day), (document) => (making.inside.issues.get(document) ?? making.inside.reports.get(document))?.order);
  const exports: ReturnType<typeof createExports> = createExports(stock.inside, data.inside, owed.inside, bills.inside, costs.inside.journals, undo);
  if (withCosts) costs.install();
  const correcting = createCorrecting({ stock, trade, bills, owed, making, converting, costs: costs.inside, approvals: approvals.inside, isExported: exports.holds });
  const balances = createBalances({
    stock: stock.inside, trade: trade.inside, owed: owed.inside, making: making.inside, converting: converting.inside, costs: costs.inside, corrections: correcting.waitingFor, timeZone: options.timeZone ?? 'UTC',
  }, checksBalances);
  const outsideCosts = createOutsideCosts(stock.inside, trade.inside, making.inside, data.inside, costs.inside, currency);
  if (outsideWorkCosts) outsideCosts.install();
  const makingCosts = createMakingCosts(stock.inside, making.inside, costs.inside, outsideCosts.inside, currency);
  if (workOrderCosts) makingCosts.install();
  const { inside: valuations, run, ...costCalls } = costs;
  return {
    ...stock.calls,
    ...trade.calls,
    ...requests.calls,
    requestMissing: missing.requestMissing,
    making: { ...making.calls, makeLow: missing.makeLow, makeMissing: missing.makeMissing },
    outside: createOutside(stock.inside, trade.inside, making.inside, undo),
    blanket: createBlankets(stock.inside, trade.inside, currency),
    /** Approval of orders, requests and movements. That of payments and bills, rule 95, is under `money`. */
    approval,
    /** Part 7A. */
    summary,
    /** Part 7F: checks, differences, *Rebuild from the Ledger*, and the reminder to close. */
    keeping: balances,
    /** Part 7F: *Correct* on a posted document of any kind. */
    correcting: correcting.calls,
    /** Conversions (part 7D). What they cost is `costs.conversions`. */
    converting: converting.calls,
    /** Shelves in a warehouse (part 7E). */
    shelves: {
      ...shelves,
      putAway: (rows: LooseRow[], as: string, by?: PermissionSet[]) => shelves.putAway(rows, as, (movement) => void stock.calls.save(movement), by),
    },
    planning: createPlanner(stock.inside, trade, making),
    /** Its machines are those of `createWorkshop`: here there is none to measure with. */
    quality: createQuality(stock.inside, trade.inside, making.inside, (device) => `There is no equipment ${device}`),
    money: {
      ...data.calls, ...owed.calls, ...bills.calls, ...exports.calls, ...month,
      /** Parts 3A and 3B come to a company that has worked with the earlier stages. */
      install: () => void (stock.inside.billing.installed = true),
    },
    costs: {
      ...costCalls,
      /** One run of the costing job, over all items and then over the work orders. */
      run: () => {
        run();
        makingCosts.run();
        balances.valued();
      },
      /** What a product costs (part 4C). */
      making: { ...makingCosts.calls, install: makingCosts.install },
      /** What work done outside costs (part 5C). */
      outside: { ...outsideCosts.calls, install: outsideCosts.install },
      conversions: createConvertingCosts(stock.inside, converting.inside, valuations.through, valuations.isValued),
      /** Makes an export as `money.makeExport` does, and shows its journals. */
      export: (by?: PermissionSet[], last: Day = stock.inside.dayOf(stock.inside.now()), id = `export ${exports.calls.exports().length + 1}`) => {
        const made = exports.calls.makeExport(id, last, by);
        return made.ok ? exports.calls.exported(id).journals : made;
      },
      /** The newest one. */
      takeBackExport: (by?: PermissionSet[]) => exports.calls.takeBackExport(null, by),
    },
  };
}
