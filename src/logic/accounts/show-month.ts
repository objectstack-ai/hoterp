import type { ActionContext } from '@objectstack/spec/ui';
import type { MONTH_TEXTS } from '../../money/closing.js';
import { mustSeeCosts } from '../context.js';
import { dayOf } from '../days.js';
import { organizationOf } from '../exchange-rates.js';
import { mayPress } from '../not-built-yet.js';
import { compare } from '../records.js';
import { closingBefore, closingsOf, figuresSince } from './closing.js';
import { legible, type MonthInFigures, type Traded } from './month-in-figures.js';

/** The month in figures on the screen: rule 89 of docs/stages/03/design.md. Each table has what it says in words first, then its amounts. */

type Say = (key: keyof typeof MONTH_TEXTS, params?: Record<string, string>) => Promise<string>;
const isZero = (amount: string) => Number(amount) === 0;
const AMOUNTS = ['amount', 'customers', 'suppliers', 'received', 'paid', 'customers_deposits', 'suppliers_deposits'];
const inRow = (row: object) => Object.fromEntries(Object.entries(row).map(([column, said]) => [column, AMOUNTS.includes(column) && said != null ? legible(said) : said]));

const inTables = async (say: Say, { currency, from, through, stock, customers, suppliers, ...figures }: MonthInFigures) => {
  const rows: { what: string; amount: string }[] = [{ what: await say('start'), amount: stock.start }];
  for (const [cause, amount] of Object.entries(stock.changes)) rows.push({ what: await say(cause as keyof typeof MONTH_TEXTS), amount: amount! });
  rows.push({ what: await say('end'), amount: stock.end });

  /** One row for each key of either side: what is written of it for customers, and for suppliers. */
  const beside = <T extends object>(read: (side: Traded) => [string, T][], label: (row: T) => object) => {
    const [ours, theirs] = [new Map(read(customers)), new Map(read(suppliers))];
    return [...new Set([...ours.keys(), ...theirs.keys()])].sort(compare).map((key) => ({ ...label((ours.get(key) ?? theirs.get(key))!), customers: ours.get(key), suppliers: theirs.get(key) }));
  };
  const amountOf = (row: { amount?: string } | undefined) => row?.amount;
  const taxes = beside(({ taxes: of }) => of.map((tax) => [`${tax.name} ${tax.tax_rate}`, tax]), ({ name }) => ({ tax: name })).map((row) => ({ ...row, customers: amountOf(row.customers), suppliers: amountOf(row.suppliers) }));
  const written_off = [];
  const reasons = beside(
    ({ written_off: of }) => of.flatMap(({ currency: theirs, ...by }) => Object.entries(by).map(([reason, amount]) => [`${reason} ${theirs}`, { reason, currency: theirs, amount }] as [string, { reason: string; currency: string; amount?: string }])),
    ({ reason, currency: theirs }) => ({ reason, currency: theirs }),
  ) as { reason: string; currency: string; customers?: { amount?: string }; suppliers?: { amount?: string } }[];
  for (const { reason, currency: theirs, ...row } of reasons) written_off.push({ reason: await say(reason as keyof typeof MONTH_TEXTS), currency: theirs, customers: amountOf(row.customers), suppliers: amountOf(row.suppliers) });
  const open = beside(({ open: of }) => of.map((row) => [row.currency, row]), ({ currency: theirs }) => ({ currency: theirs }))
    .map((row) => ({ ...row, customers: row.customers?.owed, customers_deposits: row.customers?.deposits, suppliers: row.suppliers?.owed, suppliers_deposits: row.suppliers?.deposits }));

  /** A list that has nothing to say is left out. */
  const some = (list: object[]) => (list.length ? list.map(inRow) : undefined);
  return {
    period: from ? await say('period', { from, through, currency }) : await say('from_the_beginning', { through, currency }),
    ...(stock.ended_before != null && { start_differs: await say('start_differs', { start: legible(stock.start), ended_before: legible(stock.ended_before) }) }),
    stock: some(rows),
    goods: some([
      { what: await say('received_not_billed'), amount: figures.received_not_billed },
      { what: await say('billed_not_here'), amount: figures.billed_not_here },
      ...(figures.outside_work_not_billed ? [{ what: await say('outside_work_not_billed'), amount: figures.outside_work_not_billed }] : []),
      ...(figures.outside_work_not_received ? [{ what: await say('outside_work_not_received'), amount: figures.outside_work_not_received }] : []),
      { what: await say('delivered_not_billed_at_cost'), amount: figures.delivered_not_billed.at_cost },
      ...(figures.delivered_not_billed.came_back ? [{ what: await say('came_back_still_billed'), amount: figures.delivered_not_billed.came_back }] : []),
      { what: await say('delivered_not_billed_at_price'), amount: figures.delivered_not_billed.at_price },
    ]),
    billed: some([
      { what: await say('billed'), customers: customers.billed, suppliers: suppliers.billed },
      { what: await say('credited'), customers: customers.credited, suppliers: suppliers.credited },
      { what: await say('credited_for_goods'), suppliers: suppliers.credited_for_goods },
      { what: await say('opening'), customers: customers.opening, suppliers: suppliers.opening },
      { what: await say('settled_outside'), suppliers: suppliers.settled_outside },
    ].filter(({ customers: ours, suppliers: theirs }, i) => i === 0 || !isZero(ours ?? '0') || !isZero(theirs))),
    taxes: some(taxes),
    money: some(figures.money.map(({ name, ...row }) => ({ account: name, currency: row.currency, received: row.received, paid: row.paid }))),
    written_off: some(written_off),
    open: some(open),
  };
};

/** Since the last closing, or since a day before the days that were opened again. Worked out once, whatever is posted meanwhile: it is of this moment and nobody keeps it, and all day long somebody posts something. */
export const showRunningMonth = async (_input: unknown, ctx: ActionContext<undefined>) => {
  mayPress(ctx, ['erp_enter_money'], 'list');
  mustSeeCosts(ctx);
  const organization = organizationOf(ctx as Parameters<typeof organizationOf>[0]);
  const through = dayOf(ctx, Date.now());
  const before = await closingBefore(ctx, organization);
  const figures = await figuresSince(ctx, before, through, organization);
  return { ...(await inTables(ctx.text as Say, figures)), figures };
};

/** As they were when the accounts were closed. */
export const showClosedMonth = async (_input: unknown, ctx: ActionContext<'erp_accounts_closing'>) => {
  mayPress(ctx, ['erp_enter_money']);
  mustSeeCosts(ctx);
  const closing = await ctx.api.object('erp_accounts_closing').findOne({ where: { id: ctx.recordId! }, fields: ['id', 'organization_id', 'figures'] });
  if (!closing) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!closing.figures) throw { code: 'REOPENING_WITHOUT_FIGURES' };
  const figures = closing.figures as unknown as MonthInFigures;
  const opened = (await closingsOf(ctx, closing.organization_id)).find(({ id }) => id === closing.id)?.opened;
  return { ...(await inTables(ctx.text as Say, figures)), ...(opened && { counts_no_more: await (ctx.text as Say)('counts_no_more', { opened }) }), figures };
};
