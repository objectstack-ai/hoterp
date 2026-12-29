import { inCoins } from '../amounts.js';
import { callerMay, rowsOf, type Ctx, type Row } from '../context.js';
import { dayText } from '../days.js';
import { rowsById } from '../records.js';

/**
 * What is open on a day: rule 83 of docs/stages/03/design.md. An open item says what is left of it now, and its entries say when that changed. So what was open on a day is what is open now, less what
 * was entered for later days.
 */
export type MoneySide = 'sales' | 'purchase';
export const OPEN_ITEMS = {
  sales: { party: 'customer', item: 'erp_receivable', link: 'receivable', entry: 'erp_receivable_entry' },
  purchase: { party: 'supplier', item: 'erp_payable', link: 'payable', entry: 'erp_payable_entry' },
} as const;

/** Who may ask for ageing and statements: whoever sees what customers owe, and Accounts alone for suppliers. Purchasing reads payables, but neither of these. An action has the system's rights, so it asks for the caller. */
export const MAY_ASK = { sales: 'erp_see_credit', purchase: 'erp_enter_money' } as const;
export const refuseReader = (ctx: Pick<Ctx, 'user'>, side: MoneySide) => {
  if (!ctx.user) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!callerMay(ctx, MAY_ASK[side])) throw { code: 'NOT_ALLOWED' };
};

/** One item with what was open on it. */
export interface Open {
  item: Row;
  coins: bigint;
}

/**
 * Reads until nothing was posted meanwhile. Items and entries are read one after the other, so somebody who posts in between would be in one of them only. `where` is that of the entries it is about.
 * After five times it answers what it read last: then it is a moment old, as every list is.
 */
export const steady = async <T>(ctx: Ctx, side: MoneySide, where: Record<string, unknown>, read: () => Promise<T>): Promise<T> => {
  const posted = () => rowsOf(ctx, OPEN_ITEMS[side].entry).count({ where });
  let before = await posted();
  for (let tries = 1; ; tries++) {
    const found = await read();
    const after = await posted();
    if (after === before || tries === 5) return found;
    before = after;
  }
};

/** What is read of an open item here. A list of thousands is twice as fast as with all fields. */
const FIELDS = ['currency', 'kind', 'item_date', 'due_date', 'amount', 'open_amount', 'source_object', 'source_record', 'source_document_number', 'reference'];

/** Calls `each` with every item on which something was open at the end of a day, some at a time. `whose` narrows it: a party, a currency. */
export const openOn = async (ctx: Ctx, side: MoneySide, day: string, whose: Record<string, unknown>, each: (some: Open[]) => void) => {
  const { party, item: object, link, entry } = OPEN_ITEMS[side];
  const fields = [party, ...FIELDS];
  // An item is posted on its date, so nothing was open before on a later one.
  const until = { ...whose, item_date: { $lte: day } };
  const later = new Map<string, number>();
  for (const { [link]: id, amount } of await rowsOf(ctx, entry).aggregate({
    where: { [link]: until, entry_date: { $gt: day } }, groupBy: [link, 'currency'], aggregations: [{ function: 'sum', field: 'amount', alias: 'amount' }],
  })) later.set(id, Number(amount));
  const then = (rows: Row[]) => rows.map((item) => {
    const coins = inCoins(item.open_amount, item.currency) - inCoins(later.get(item.id) ?? 0, item.currency);
    later.delete(item.id);
    return { item, coins };
  }).filter(({ coins }) => coins !== 0n);
  for (let last = ''; ; ) {
    const page = await rowsOf(ctx, object).find({ where: { ...until, open_amount: { $ne: 0 }, id: { $gt: last } }, fields: ['id', ...fields], orderBy: [{ field: 'id', order: 'asc' }], limit: 2000 }) as Row[];
    each(then(page));
    if (page.length < 2000) break;
    last = page[page.length - 1].id;
  }
  // Nothing is open on these any more.
  each(then([...(await rowsById(ctx, object, [...later.keys()], fields)).values()]));
};

const DAY = 86_400_000;
/** How many days something is overdue: 1 on the day after it was due, 0 and less before. */
export const daysOverdue = (due: string, day: string) => Math.round((Date.parse(day) - Date.parse(due)) / DAY);

/** The columns of *Ageing* before its sum. */
export const COLUMNS = ['not_due', 'to_30', 'to_60', 'to_90', 'more', 'not_used'] as const;
export const columnOf = ({ due_date, item_date }: Row, coins: bigint, day: string): (typeof COLUMNS)[number] => {
  if (!due_date && coins < 0n) return 'not_used';
  // Money that was paid back or came back has no due date: it is owed from its own date on.
  const days = daysOverdue(dayText(due_date || item_date), day);
  return days <= 0 ? 'not_due' : days <= 30 ? 'to_30' : days <= 60 ? 'to_60' : days <= 90 ? 'to_90' : 'more';
};
