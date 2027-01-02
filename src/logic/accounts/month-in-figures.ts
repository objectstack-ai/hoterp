import type { Side } from '../../objects/money.js';
import { fromCoins, inCoins, sum } from '../amounts.js';
import { rowsOf, type Ctx } from '../context.js';
import { billedLines, FOR_GOODS_SENT_BACK } from '../costs/billed.js';
import { billedNotHere, outsideWorkNotBilled, outsideWorkNotReceived, receivedNotBilledInAll } from '../costs/on-a-day.js';
import { decimalsOf } from '../currencies.js';
import { allOf, byId, compare, pagesOf } from '../records.js';
import { converted, deliveredNotBilled, type OnDay } from './not-billed.js';

/**
 * The month in figures: rule 89 of docs/stages/03/design.md. It reads what the ledgers and the documents say through a day and writes nothing, so it is the same for a closing and for the time since the last one.
 *
 * Amounts are texts in the decimals of their currency, '1060.00', so that they stay as they were when a closing keeps them.
 */

/** By what the value of the stock changed, in the order of the design's table, and the reasons of the stock ledger that count under it. What was added to the cost of goods counts by its kind, whatever the reason. */
const CAUSES = {
  bought: ['purchase'],
  sent_back: ['returned_to_supplier'],
  sold: ['sale', 'returned_by_customer'],
  own_use: ['own_use'],
  samples: ['sample'],
  scrap: ['scrap'],
  opening_stock: ['opening_stock'],
  brought_back: ['brought_back'],
  counts: ['count', 'found'],
  production: ['made', 'used_in_making'],
  // Rule 371 of docs/stages/07/design.md: nothing but reversals, cents and what was converted in a circle until nothing was left.
  conversions: ['converted'],
} as const;
export type Cause = keyof typeof CAUSES | 'added_cost' | 'other';
type WriteOffs = { currency: string } & Partial<Record<string, string>>;

export interface Traded {
  /** Without tax and less credits. */
  billed: string;
  /** Of that the credits, above zero. */
  credited: string;
  taxes: { tax_rate: string; name: string; amount: string }[];
  /** What was owed on the day of the change-over. */
  opening: string;
  /** For each currency what was written off, by reason. */
  written_off: WriteOffs[];
  /** At the end, in each currency. Deposits are not in what is owed, and above zero. */
  open: { currency: string; owed: string; deposits: string }[];
}
export interface MonthInFigures {
  currency: string;
  /** Null when they begin with the first document. */
  from: string | null;
  through: string;
  stock: {
    start: string;
    /** Only what is not zero. */
    changes: Partial<Record<Cause, string>>;
    end: string;
    /** What the closing before had at its end, when that is not the start. */
    ended_before?: string;
  };
  received_not_billed: string;
  billed_not_here: string;
  /** Rule 293 of docs/stages/05/design.md. Closings from before outside work had a cost do not say these two. */
  outside_work_not_billed?: string;
  outside_work_not_received?: string;
  /** What came back and is still billed is above zero. Closings from before that was worked out do not say it. */
  delivered_not_billed: { at_cost: string; came_back?: string; at_price: string };
  customers: Traded;
  suppliers: Traded & { credited_for_goods: string; settled_outside: string };
  /** In the currency of the account. */
  money: { money_account: string; name: string; currency: string; received: string; paid: string }[];
}

const BOOKS = {
  sales: { bill: 'erp_sales_bill', field: 'sales_bill', item: 'receivable', entry: 'erp_receivable_entry' },
  purchase: { bill: 'erp_purchase_bill', field: 'purchase_bill', item: 'payable', entry: 'erp_payable_entry' },
} as const;
/** 45,500,000.00: a cell of a dialog shows what it is given, and does not group the digits itself. */
export const legible = (amount: string) => amount.replace(/^-?\d+/, (whole) => whole.replace(/\B(?=(\d{3})+$)/g, ','));
const inText = (coins: bigint, currency: string) => fromCoins(coins, currency).toFixed(decimalsOf(currency));

const worth = async (ctx: Ctx, { currency, organization }: OnDay, where: object) => {
  const [row] = await ctx.api.object('erp_value_ledger').aggregate({ where: { ...(organization ? { organization_id: organization } : {}), ...where } as never, aggregations: [{ function: 'sum', field: 'amount', alias: 'total' }] });
  return inCoins(row?.total ?? 0, currency);
};
type Days = { $gte?: string; $lte: string };
/** By how much the value of the stock changed on these days, in coins, and by what. */
export const changesOfStock = async (ctx: Ctx, on: OnDay, during: Days) => {
  const all = await worth(ctx, on, { value_date: during });
  const changes = {} as Record<Cause, bigint>;
  for (const [cause, reasons] of Object.entries(CAUSES)) changes[cause as Cause] = await worth(ctx, on, { value_date: during, kind: { $ne: 'added' }, stock_ledger: { reason: { $in: reasons } } });
  // What came back from a work order has the reason of what stock movements brought back, and lowers what was used in making.
  const fromWorkOrders = await worth(ctx, on, { value_date: during, kind: { $ne: 'added' }, stock_ledger: { reason: 'brought_back', source_object: 'erp_material_issue' } });
  changes.brought_back -= fromWorkOrders;
  changes.production += fromWorkOrders;
  changes.added_cost = await worth(ctx, on, { value_date: during, kind: 'added' });
  // Whatever has no place of its own is here, so start and changes always come to the end.
  changes.other = all - sum(Object.values(changes));
  return { all, changes };
};
/** The lines of suppliers' bills that are for goods, and those for outside work. */
const FOR_GOODS = { item: { kind: { $ne: 'service' } } };
const FOR_OUTSIDE_WORK = { order_line: { work_order_operation: { $ne: null } } };
/** What goods or outside work cost that were billed before HotERP came, or given away, in coins. What was reversed counts as minus on the day of its reversal. `of` answers which of these lines count. */
export const settledOutside = async (ctx: Ctx, { currency, organization }: OnDay, during: Days, of: (lines: { id: string; movement_line?: string | null }[]) => Promise<{ id: string }[]> = async (lines) => lines, which: object = FOR_GOODS) => {
  const bills = await allOf(ctx, 'erp_purchase_bill', { ...(organization ? { organization_id: organization } : {}), status: { $ne: 'draft' }, kind: 'settled_outside', bill_date: during }, ['reverses']);
  const costOf = async (ids: string[]) => {
    const lines = (await Promise.all([...new Set(ids)].map((id) => allOf(ctx, 'erp_purchase_bill_line', { purchase_bill: id, ...which }, ['movement_line'])))).flat();
    return sum([...(await billedLines(ctx, 'id', (await of(lines)).map(({ id }) => id), currency)).values()].flat().flatMap(({ parts }) => parts));
  };
  return (await costOf(bills.filter(({ reverses }) => !reverses).map(({ id }) => id))) - (await costOf(bills.flatMap(({ reverses }) => (reverses ? [reverses] : []))));
};

export const outsideWorkSettledOutside = (ctx: Ctx, on: OnDay, during: Days) => settledOutside(ctx, on, during, undefined, FOR_OUTSIDE_WORK);

export const monthInFigures = async (ctx: Ctx, from: string | null, on: OnDay): Promise<MonthInFigures> => {
  const { currency, day: through, organization } = on;
  const own = organization ? { organization_id: organization } : {};
  const during = { ...(from && { $gte: from }), $lte: through };
  const say = (coins: bigint) => inText(coins, currency);
  /** What the rows of an object add up to, in the company's currency. */
  const total = async (object: string, field: string, where: object) => {
    const [row] = await rowsOf(ctx, object).aggregate({ where: { ...own, ...where }, aggregations: [{ function: 'sum', field, alias: 'total' }] });
    return inCoins(row?.total ?? 0, currency);
  };

  // ---- Stock ----
  const start = from ? await worth(ctx, on, { value_date: { $lt: from } }) : 0n;
  const { all, changes } = await changesOfStock(ctx, on, during);

  // ---- Bills ----
  const billsOf = async (side: Side): Promise<Traded> => {
    const { bill, field, item, entry } = BOOKS[side];
    const documents = (kind: string, more = {}) => ({ [field]: { status: { $ne: 'draft' }, kind, bill_date: during, ...more } });
    // The amounts of a credit are above zero, and those of a reversal the opposite of its original.
    const lines = (kind: string) => total(`${bill}_line`, 'company_amount', documents(kind));

    const taxes = new Map<string, bigint>();
    const addTax = (rate: string, coins: bigint) => taxes.set(rate, (taxes.get(rate) ?? 0n) + coins);
    for (const [kind, sign] of [['bill', 1n], ['credit', -1n]] as const) {
      // The database does not add up amounts whose currency stands on another record, so this reads one row for each rate of a bill, and keeps none.
      const rows = (which: object) => pagesOf(ctx, `${bill}_tax` as 'erp_sales_bill_tax', { ...own, ...documents(kind, which) }, [field as 'sales_bill', 'tax_rate', 'tax']);
      for await (const page of rows({ currency })) for (const { tax_rate, tax } of page) addTax(tax_rate, sign * inCoins(tax ?? 0, currency));
      // In another currency the tax of each bill is converted by itself.
      for await (const page of rows({ currency: { $ne: currency } })) {
        const bills = await byId(ctx, bill, page.map((row) => row[field as 'sales_bill']), ['currency', 'exchange_rate']);
        for (const row of page) {
          const { currency: theirs, exchange_rate } = bills.get(row[field as 'sales_bill'])!;
          addTax(row.tax_rate, sign * converted(Number(row.tax ?? 0), theirs!, exchange_rate, currency));
        }
      }
    }
    const rates = await byId(ctx, 'erp_tax_rate', [...taxes.keys()], ['name']);

    const Entries = rowsOf(ctx, entry);
    const entered = async (where: object, groupBy: string[]) => Entries.aggregate({ where: { ...own, ...where }, groupBy, aggregations: [{ function: 'sum', field: 'amount', alias: 'total' }] });
    const written_off = new Map<string, WriteOffs>();
    for (const row of await entered({ kind: 'written_off', entry_date: during }, ['reason', 'currency'])) {
      if (!written_off.has(row.currency)) written_off.set(row.currency, { currency: row.currency });
      // It lowers what is owed, and is shown above zero.
      const coins = -inCoins(row.total ?? 0, row.currency);
      if (coins) written_off.get(row.currency)![row.reason] = inText(coins, row.currency);
    }
    const until = { entry_date: { $lte: through } };
    const everything = await entered(until, ['currency']);
    const deposits = new Map((await entered({ ...until, [item]: { kind: 'deposit' } }, ['currency'])).map((row) => [row.currency, inCoins(row.total ?? 0, row.currency)]));
    const byCurrency = <T extends { currency: string }>(rows: T[]) => rows.sort((a, b) => compare(a.currency, b.currency));
    const credited = await lines('credit');
    return {
      billed: say((await lines('bill')) - credited),
      credited: say(credited),
      taxes: [...taxes].filter(([, coins]) => coins).map(([tax_rate, coins]) => ({ tax_rate, name: rates.get(tax_rate)?.name ?? '', amount: say(coins) })).sort((a, b) => compare(a.name, b.name)),
      opening: say(await total(bill, 'company_amount', { status: { $ne: 'draft' }, kind: 'opening', bill_date: during })),
      written_off: byCurrency([...written_off.values()].filter((row) => Object.keys(row).length > 1)),
      open: byCurrency(everything.map(({ currency: theirs, total: coins }) => {
        const paid = deposits.get(theirs) ?? 0n;
        return { currency: theirs as string, owed: inText(inCoins(coins ?? 0, theirs) - paid, theirs), deposits: inText(-paid, theirs) };
      })),
    };
  };

  /** Of what suppliers credited, what was for goods. */
  const creditedForGoods = async () => {
    const of = (more: object) => total('erp_purchase_bill_line', 'company_amount', { purchase_bill: { status: { $ne: 'draft' }, kind: 'credit', bill_date: during }, ...more });
    return (await of({ credited_line: { $ne: null }, price_only: { $ne: true }, item: { kind: { $ne: 'service' } } })) + (await of(FOR_GOODS_SENT_BACK));
  };
  // ---- Money ----
  // The currency of an account can be changed after it was used: then it has a row for each.
  const accounts = new Map<string, { money_account: string; currency: string; received: bigint; paid: bigint }>();
  for (const [object, came] of [['erp_customer_payment', 'received'], ['erp_supplier_payment', 'received_back']] as const)
    for (const row of await rowsOf(ctx, object).aggregate({
      where: { ...own, status: { $ne: 'draft' }, payment_date: during }, groupBy: ['money_account', 'kind', 'status', 'currency', 'account_currency'],
      aggregations: [{ function: 'sum', field: 'amount', alias: 'amount' }, { function: 'sum', field: 'account_amount', alias: 'account_amount' }],
    })) {
      // Rule 63: what the bank shows, when the account has another currency than the payment.
      const inOther = row.account_currency && row.account_currency !== row.currency;
      const theirs: string = inOther ? row.account_currency : row.currency;
      const key = `${row.money_account} ${theirs}`;
      const account = accounts.get(key) ?? { money_account: row.money_account, currency: theirs, received: 0n, paid: 0n };
      // A reversal has the amount of its original, and lowers what that raised (rule 68).
      account[row.kind === came ? 'received' : 'paid'] += (row.status === 'reversal' ? -1n : 1n) * inCoins((inOther ? row.account_amount : row.amount) ?? 0, theirs);
      accounts.set(key, account);
    }
  const names = await byId(ctx, 'erp_money_account', [...accounts.values()].map(({ money_account }) => money_account), ['name']);

  const delivered = await deliveredNotBilled(ctx, on);
  return {
    currency, from, through,
    stock: { start: say(start), changes: Object.fromEntries(Object.entries(changes).filter(([, coins]) => coins).map(([cause, coins]) => [cause, say(coins)])), end: say(start + all) },
    received_not_billed: say(await receivedNotBilledInAll(ctx, through, organization)),
    billed_not_here: say(sum((await billedNotHere(ctx, through, organization)).map(({ amount }) => amount))),
    outside_work_not_billed: say(await outsideWorkNotBilled(ctx, through, organization)),
    outside_work_not_received: say(sum((await outsideWorkNotReceived(ctx, through, organization)).map(({ amount }) => amount))),
    delivered_not_billed: { at_cost: say(delivered.at_cost), came_back: say(delivered.came_back), at_price: say(delivered.at_price) },
    customers: await billsOf('sales'),
    suppliers: { ...(await billsOf('purchase')), credited_for_goods: say(await creditedForGoods()), settled_outside: say((await settledOutside(ctx, on, during)) + (await outsideWorkSettledOutside(ctx, on, during))) },
    money: [...accounts.values()].map(({ money_account, currency: theirs, received, paid }) => (
      { money_account, name: names.get(money_account)?.name ?? '', currency: theirs, received: inText(received, theirs), paid: inText(paid, theirs) }
    )).sort((a, b) => compare(a.name, b.name) || compare(a.currency, b.currency)),
  };
};
