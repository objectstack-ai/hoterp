import type { JobContext } from '@objectstack/spec/system';
import { rowsOf, type Ctx } from '../context.js';
import { dayText, later } from '../days.js';
import { organizationOf, type Organization } from '../exchange-rates.js';
import { newestClosing } from '../newest-closing.js';
import { takeTurn } from './taking-turns.js';

/** Rule 411 of docs/stages/07/design.md, a reminder to close: since when stock and accounts are open. */
const KINDS = [
  { open: 'erp_stock_open', closing: 'erp_stock_closing', after: 'remind_stock_after', dates: [['erp_stock_ledger', 'ledger_date']] },
  {
    open: 'erp_accounts_open', closing: 'erp_accounts_closing', after: 'remind_accounts_after',
    dates: [['erp_stock_ledger', 'ledger_date'], ['erp_value_ledger', 'value_date'], ['erp_receivable_entry', 'entry_date'], ['erp_payable_entry', 'entry_date']],
  },
] as const;
const FIRST_DAYS = 45;

const earliest = async (ctx: Ctx, dates: (typeof KINDS)[number]['dates'], own: Record<string, unknown>) => {
  const days: string[] = [];
  for (const [object, date] of dates) {
    const [first] = await rowsOf(ctx, object).find({ where: own, orderBy: [{ field: date, order: 'asc' }], fields: [date], limit: 1 });
    if (first) days.push(dayText(first[date]));
  }
  return days.sort()[0];
};

const settingsOf = (ctx: Ctx, own: Record<string, unknown>) => ctx.api.object('erp_settings').findOne({ where: { ...own, key: 'settings' }, fields: ['id', 'remind_stock_after', 'remind_accounts_after'] });
/**
 * An installation that is older than the reminder: its Settings were never asked. ⛔ Only as long as there is no row, for afterwards empty means that somebody emptied it. And both at once, because the hook of Settings
 * makes the rows with it, also where nothing was posted yet.
 */
const fillDays = async (ctx: Ctx, organization: Organization) => {
  const own = organization ? { organization_id: organization } : {};
  const settings = await settingsOf(ctx, own);
  const days: Record<string, number> = {};
  for (const { open, after } of KINDS)
    if (settings && settings[after] == null && !(await ctx.api.object(open as 'erp_stock_open').findOne({ where: { ...own, key: 'open' } }))) days[after] = FIRST_DAYS;
  if (Object.keys(days).length) await ctx.api.object('erp_settings').update({ id: settings!.id, ...days });
};

/** Inside a transaction that has the turn of the company. */
const remember = async (ctx: Ctx, organization: Organization) => {
  const own = organization ? { organization_id: organization } : {};
  const settings = await settingsOf(ctx, own);
  for (const { open, closing, after, dates } of KINDS) {
    const newest = await newestClosing(ctx, closing, organization);
    const closed_through = newest ? dayText(newest.closed_through) : null;
    const open_since = closed_through ? later(closed_through, 1) : ((await earliest(ctx, dates, own)) ?? null); // null: nothing was ever posted
    const Open = ctx.api.object(open as 'erp_stock_open');
    const there = await Open.findOne({ where: { ...own, key: 'open' } });
    const days = settings?.[after] ?? null;
    // More than so many days back: closed through the 1st with 45 days, it is the 46th day after it.
    const remind_from = days === null || !open_since ? null : later(closed_through ?? open_since, Number(days) + 1);
    const row = { open_since, closed_through, remind_from };
    if (!there) await Open.insert({ key: 'open', ...row, ...(organization && { organization_id: organization }) });
    else if (Object.entries(row).some(([field, value]) => (there[field as keyof typeof row] ? dayText(there[field as keyof typeof row]) : null) !== value)) await Open.update({ id: there.id, ...row });
  }
};

/** After a closing, which has the turn already, or a change of the days in Settings, which takes it here. */
export const openSinceAnew = async (ctx: Ctx & { result?: { organization_id?: string } }) => {
  const organization = ctx.result?.organization_id ?? organizationOf(ctx as Parameters<typeof organizationOf>[0]);
  await takeTurn(ctx, organization);
  await remember(ctx, organization);
};

/** Every hour, for where nothing was ever closed: a document may be posted with an earlier day than all before it. */
export const lookHowLongOpen = async (ctx: JobContext) => {
  const all = (await rowsOf(ctx, 'sys_organization').find({ fields: ['id'], orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 })).map(({ id }) => id as string);
  for (const organization of all.length ? all : [null])
    await ctx.api.transaction(async () => {
      // ⛔ Settings before the turn, as when somebody changes them: the other way round the two would wait for each other.
      await fillDays(ctx, organization);
      await takeTurn(ctx, organization);
      await remember(ctx, organization);
    });
};
