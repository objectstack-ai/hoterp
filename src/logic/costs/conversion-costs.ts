import type { ActionContext } from '@objectstack/spec/ui';
import { counted, divided, fromCounted, inCoins } from '../amounts.js';
import type { Ctx } from '../context.js';
import { decimalsOf } from '../currencies.js';
import { dayOf, dayText, later } from '../days.js';
import { organizationOf } from '../exchange-rates.js';
import { mayPress } from '../not-built-yet.js';
import { allOf, byId, compare } from '../records.js';
import type { Pool } from './average-days.js';
import { hidesItsAverage } from './average.js';
import { workedOut } from './joined.js';
import { CONVERSION } from './lines-of-conversions.js';
import { grouped, inParts, inWords, rowsBy } from './reading.js';
import { inForce } from './value-rows.js';

/**
 * The report *Conversion Costs*: rule 372 of docs/stages/07/design.md. What goods came in at from conversions, beside what they were worth at the end of the day before. It is worked out when somebody asks, and
 * nothing of it is stored. An action has the system's rights, so it asks for the right itself.
 */
const SHOWN = 200;
const WITHOUT_TRANSFERS = { reason: { $ne: 'transfer' as const } };
interface Asked { from_date?: string | null; to_date?: string | null; item?: string | null }

/** A line that a conversion brought in, and what one of it was worth before. */
export interface CameInAt { number: string; line: number; at: Pool; before: Pool | null; share_of_zero: boolean }

export const conversionCosts = async ({ from_date, to_date, item }: Asked, ctx: ActionContext<'erp_conversion', Asked>) => {
  mayPress(ctx, ['erp_see_stock_value'], 'list');
  const to = to_date ? dayText(to_date) : dayOf(ctx, new Date());
  const from = from_date ? dayText(from_date) : `${to.slice(0, 7)}-01`;
  if (from > to) throw { code: 'PERIOD_BACKWARDS', params: { from, to } };
  const organization = organizationOf(ctx);
  const own = organization ? { organization_id: organization } : {};
  const force = await inForce(ctx, organization);
  const currency = force?.currency ?? null;

  const conversions = new Map((await allOf(ctx, CONVERSION, { ...own, status: 'posted', conversion_date: { $gte: from, $lte: to } }, ['conversion_number', 'share_by'])).map((one) => [one.id, one]));
  const rows = (await allOf(ctx, 'erp_stock_ledger', { ...own, source_object: CONVERSION, reverses: null, quantity: { $gt: 0 }, ledger_date: { $gte: from, $lte: to }, ...(item && { item }) },
    ['item', 'ledger_date', 'quantity', 'source_record', 'source_line', 'source_line_number'])).filter((row) => conversions.has(row.source_record));
  const worth = await worthOf(ctx, rows.map(({ id }) => id), currency);
  const valued = rows.filter(({ id }) => worth.has(id));
  const typed = [...conversions.values()].filter(({ share_by }) => share_by === 'shares').map(({ id }) => id);
  const nothing = new Set((await rowsBy(ctx, 'erp_conversion_line', 'conversion', typed, [], { side: 'in', share: 0 })).map(({ id }) => id));
  const before = await worthBefore(ctx, valued.map((row) => ({ item: row.item, day: dayText(row.ledger_date) })), from, force);

  const lines = valued.map((row) => ({
    row, number: conversions.get(row.source_record)!.conversion_number!, line: Number(row.source_line_number), at: { quantity: counted(row.quantity), amount: worth.get(row.id)! },
    before: before(row.item, dayText(row.ledger_date)), share_of_zero: nothing.has(row.source_line),
  }));
  const [known, others] = inOrder(lines);
  const [shown, shown_others] = item ? [known, others] : [known.slice(0, SHOWN), others.slice(0, SHOWN)];
  const items = await byId(ctx, 'erp_item', [...shown, ...shown_others].map(({ row }) => row.item), ['code']);
  const about = ({ row, number, line, at }: (typeof lines)[number]) => ({
    conversion: number, line, date: dayText(row.ledger_date), item: items.get(row.item)!.code, quantity: fromCounted(at.quantity), came_in_at: eachOf(at, currency),
  });
  return {
    period: `${from} – ${to}`,
    ...(rows.length > valued.length && { not_valued: rows.length - valued.length }),
    compared: shown.map((line) => ({ ...about(line), worth_before: eachOf(line.before!, currency), times_before: Number(divided(timesOf(line)[0] * 100n, timesOf(line)[1])) / 100 })),
    ...(known.length > shown.length && { more_compared: known.length - shown.length }),
    others: shown_others.map((line) => ({ ...about(line), worth: inWords(line.at.amount, currency) })),
    ...(others.length > shown_others.length && { more_others: others.length - shown_others.length }),
  };
};

/** The cost of one, with 5 decimals. */
const eachOf = ({ quantity, amount }: Pool, currency: string | null) => Number(divided(amount * 10n ** BigInt(10 - decimalsOf(currency)), quantity)) / 1e5;
/** *Times before* as a fraction. */
const timesOf = ({ at, before }: Pick<CameInAt, 'at' | 'before'>): [bigint, bigint] => [at.amount * before!.quantity, at.quantity * before!.amount];

/** The two tables of rule 372, each in its order: those whose item had a cost above zero before, the furthest off first, and the others, what is worth most first. */
export const inOrder = <Line extends CameInAt>(lines: Line[]): [Line[], Line[]] => {
  const byNumber = (a: Line, b: Line) => compare(a.number, b.number) || compare(a.line, b.line);
  /** How far it is off, never below 1, as a fraction. What came in at nothing is further off than all. */
  const off = (line: Line) => { const [over, under] = timesOf(line); return over < under ? [under, over] : [over, under]; };
  const further = (a: Line, b: Line) => {
    const [[over, under], [other_over, other_under]] = [off(a), off(b)];
    if (under === 0n || other_under === 0n) return Number(other_under === 0n) - Number(under === 0n);
    const [left, right] = [over * other_under, other_over * under];
    return left > right ? -1 : left < right ? 1 : 0;
  };
  const known = lines.filter(({ before }) => before && before.amount > 0n);
  const others = lines.filter(({ before }) => !(before && before.amount > 0n));
  return [
    known.sort((a, b) => Number(a.share_of_zero) - Number(b.share_of_zero) || further(a, b) || byNumber(a, b)),
    others.sort((a, b) => (a.at.amount > b.at.amount ? -1 : a.at.amount < b.at.amount ? 1 : byNumber(a, b))),
  ];
};

/** By the row of the stock ledger, all its value rows added up. One that has none of the conversion itself is not valued yet, whatever was added to it. */
const worthOf = async (ctx: Ctx, ledgers: string[], currency: string | null) => {
  const worth = new Map<string, bigint>();
  for (const some of inParts(ledgers, 500)) {
    const sums = await ctx.api.object('erp_value_ledger').aggregate({ where: { stock_ledger: { $in: some } }, groupBy: ['stock_ledger', 'kind'], aggregations: [{ function: 'sum', field: 'amount', alias: 'total' }] });
    const valued = new Set(sums.filter(({ kind }) => kind === 'converted').map(({ stock_ledger }) => stock_ledger as string));
    for (const { stock_ledger, total } of sums) if (valued.has(stock_ledger as string)) worth.set(stock_ledger as string, (worth.get(stock_ledger as string) ?? 0n) + inCoins(total ?? 0, currency));
  }
  return worth;
};

/** What the items were worth at the end of the day before each of these days, by the value rows dated through it: value and quantity, or else those of the last day before on which there was any (rule 78). */
const worthBefore = async (ctx: Ctx, asked: { item: string; day: string }[], from: string, force: Awaited<ReturnType<typeof inForce>>) => {
  // Nothing is valued before the company has chosen its currency.
  if (!force || !asked.length) return () => null;
  const { currency } = force;
  const items = [...new Set(asked.map(({ item }) => item))];
  const last = asked.map(({ day }) => day).sort().at(-1)!;
  const [Stock, Value] = [ctx.api.object('erp_stock_ledger'), ctx.api.object('erp_value_ledger')];
  /** By item: what there was before the period, and what each day of it changed. */
  const opening = new Map<string, Pool>(items.map((item) => [item, { quantity: 0n, amount: 0n }]));
  const changes = new Map<string, Map<string, Pool>>(items.map((item) => [item, new Map()]));
  /** By item, the days on which something moved: the last one before the period, and those in it. */
  const moved = new Map<string, string[]>(items.map((item) => [item, []]));
  const dayOfItem = (item: string, day: string) => {
    const days = changes.get(item)!;
    if (!days.has(day)) days.set(day, { quantity: 0n, amount: 0n });
    return days.get(day)!;
  };
  for (const some of inParts(items, 200)) {
    const where = { item: { $in: some } };
    const total = (field: 'quantity' | 'amount') => [{ function: 'sum' as const, field, alias: 'total' }];
    for (const { item, total: quantity } of await Stock.aggregate({ where: { ...where, ...WITHOUT_TRANSFERS, ledger_date: { $lt: from } }, groupBy: ['item', 'unit'], aggregations: total('quantity') as never })) opening.get(item as string)!.quantity += counted(quantity);
    for (const { item, total: amount } of await Value.aggregate({ where: { ...where, value_date: { $lt: from } }, groupBy: ['item'], aggregations: total('amount') as never })) opening.get(item as string)!.amount += inCoins(amount, currency);
    for (const { item, day } of await Stock.aggregate({ where: { ...where, ...WITHOUT_TRANSFERS, ledger_date: { $lt: from } }, groupBy: ['item'], aggregations: [{ function: 'max', field: 'ledger_date', alias: 'day' }] })) moved.get(item as string)!.push(dayText(day));
    for (const { item, ledger_date, total: quantity } of await Stock.aggregate({ where: { ...where, ...WITHOUT_TRANSFERS, ledger_date: { $gte: from, $lt: last } }, groupBy: ['item', 'unit', 'ledger_date'], aggregations: total('quantity') as never })) {
      dayOfItem(item as string, dayText(ledger_date)).quantity += counted(quantity);
      moved.get(item as string)!.push(dayText(ledger_date));
    }
    for (const { item, value_date, total: amount } of await Value.aggregate({ where: { ...where, value_date: { $gte: from, $lt: last } }, groupBy: ['item', 'value_date'], aggregations: total('amount') as never })) dayOfItem(item as string, dayText(value_date)).amount += inCoins(amount, currency);
  }

  const found = new Map<string, Pool>();
  /** Those of which there was nothing, with the last day on which something moved. */
  const without: { key: string; item: string; day: string; last: string }[] = [];
  for (const [item, own] of grouped(asked, ({ item }) => item)) {
    const [there, days] = [{ ...opening.get(item)! }, [...changes.get(item)!].sort(([a], [b]) => compare(a, b))];
    let next = 0;
    for (const day of [...new Set(own.map((one) => one.day))].sort()) {
      for (; next < days.length && days[next][0] < day; next++) {
        there.quantity += days[next][1].quantity;
        there.amount += days[next][1].amount;
      }
      const key = `${item} ${day}`;
      if (there.quantity > 0n) found.set(key, { ...there });
      else {
        const [before] = moved.get(item)!.filter((one) => one < day).sort().slice(-1);
        if (before) without.push({ key, item, day, last: before });
      }
    }
  }
  if (without.length) {
    // All that there was left on that day, so what left it then is what it was worth, unless only the day itself knows its average.
    const moves = grouped((await rowsBy(ctx, 'erp_stock_ledger', 'item', without.map(({ item }) => item), ['item', 'ledger_date', 'quantity', 'reason', 'reverses', 'source_object'], { ...WITHOUT_TRANSFERS, ledger_date: { $in: [...new Set(without.map((one) => one.last))] } })),
      (row) => `${row.item} ${dayText(row.ledger_date)}`);
    const left = new Map([...moves].map(([key, rows]) => [key, rows.filter((row) => Number(row.quantity) < 0)]));
    const rows = without.flatMap((one) => left.get(`${one.item} ${one.last}`) ?? []);
    const cost = grouped(await rowsBy(ctx, 'erp_value_ledger', 'stock_ledger', rows.map(({ id }) => id), ['stock_ledger', 'value_date', 'amount']), (row) => row.stock_ledger);
    for (const { key, item, day, last: on } of without) {
      if (hidesItsAverage(moves.get(`${item} ${on}`) ?? [])) {
        const known = (await workedOut(ctx, [item], { from: on, force, through: later(day, -1) })).valued.get(item)!.last_known;
        if (known) found.set(key, known);
        continue;
      }
      const pool = { quantity: 0n, amount: 0n };
      for (const row of left.get(`${item} ${on}`) ?? []) {
        pool.quantity -= counted(row.quantity);
        for (const { value_date, amount } of cost.get(row.id) ?? []) if (dayText(value_date) < day) pool.amount -= inCoins(amount, currency);
      }
      if (pool.quantity > 0n) found.set(key, pool);
    }
  }
  return (item: string, day: string) => found.get(`${item} ${day}`) ?? null;
};
