import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import { byId, inChunks } from '../records.js';
import type { CheckedLine } from '../stock/lines.js';

/**
 * Rule 366 of docs/stages/07/design.md: the batches that goods come into.
 *
 * ```ts
 * const wanted = wantedOf(lines, { document, earliest });     // refuses what a line says about its batch, before anything is written
 * const batches = await findBatches(ctx, wanted);             // and before the transaction makeBatches for those that are not there
 * await holdBatches(ctx, [...batches.values()]);              // in the transaction, after the status and before the balances
 * const replaced = await dateBatches(ctx, wanted, batches);   // dates those that are new, and refuses those that live longer than what goes into them
 * ```
 */
type Line = AppRecord<'erp_conversion_line'>;
type Batch = AppRecord<'erp_batch'>;
/** One batch that lines bring goods into: the one that they name, or that of the number. */
export interface Wanted {
  key: string;
  line: Pick<Line, 'line_number'>;
  item: Pick<AppRecord<'erp_item'>, 'id' | 'code'>;
  id: string | null;
  number: string | null;
  made_on: string;
  /** The day on which it expires, or null when nothing says so. */
  expires_on: string | null;
  /** Whether somebody typed that day. */
  typed: boolean;
}
const keyOf = (line: Pick<Line, 'batch' | 'item'>, number: string | null) => line.batch || `${line.item} ${number}`;
const numberOf = (line: Pick<Line, 'batch' | 'new_batch'>, document: string) => (line.batch ? null : (line.new_batch ?? '').trim() || document);
export const batchKey = (line: Pick<Line, 'batch' | 'item' | 'new_batch'>, document: string) => keyOf(line, numberOf(line, document));

/** The earliest day on which one of the batches that go out expires, or null. */
export const earliestExpiry = (out: Pick<CheckedLine, 'batch'>[]) => out.flatMap(({ batch }) => (batch?.expires_on ? [dayText(batch.expires_on)] : [])).sort()[0] ?? null;

export const wantedOf = (came: { line: Line; item: AppRecord<'erp_item'> }[], { document, date, earliest }: { document: string; date: string; earliest: string | null }): Map<string, Wanted> => {
  const wanted = new Map<string, Wanted>();
  for (const { line, item } of came) {
    const params = { line: String(line.line_number), item: item.code };
    const typed = line.expires_on ? dayText(line.expires_on) : null;
    const number = (line.new_batch ?? '').trim();
    if (!item.batch_tracked) {
      if (number || typed) throw { code: 'NEW_BATCH_NOT_USED', params };
      continue;
    }
    if (number && line.batch) throw { code: 'NEW_BATCH_NOT_USED', reason: 'two', params };
    if (typed && earliest && typed > earliest) throw { code: 'EXPIRES_AFTER_WHAT_GOES_IN', reason: 'typed', params: { ...params, expires_on: typed, earliest } };
    const key = batchKey(line, document);
    const expires_on = typed ?? earliest;
    const there = wanted.get(key);
    if (!there) wanted.set(key, { key, line, item, id: line.batch, number: numberOf(line, document), made_on: date, expires_on, typed: Boolean(typed) });
    // Several lines into one batch: the earliest day that one of them says.
    else Object.assign(there, { typed: there.typed || Boolean(typed), expires_on: [there.expires_on, expires_on].filter(Boolean).sort()[0] ?? null });
  }
  return wanted;
};

/** Those that are there, by their key. */
export const findBatches = async (ctx: Ctx, wanted: Map<string, Wanted>): Promise<Map<string, Batch>> => {
  const named = await byId(ctx, 'erp_batch', [...wanted.values()].map(({ id }) => id));
  const found = new Map([...wanted.values()].flatMap(({ key, id }) => (id && named.has(id) ? [[key, named.get(id)!] as const] : [])));
  for (const some of inChunks([...wanted.values()].filter(({ id }) => !id), 100)) {
    const there = await ctx.api.object('erp_batch').find({ where: { item: { $in: [...new Set(some.map(({ item }) => item.id))] }, batch_number: { $in: [...new Set(some.map(({ number }) => number!))] } }, limit: 10_000 });
    const of = new Map(there.map((batch) => [`${batch.item} ${batch.batch_number}`, batch]));
    for (const { key } of some) if (of.has(key)) found.set(key, of.get(key)!);
  }
  return found;
};

/** Makes those that are not there. Before the transaction, because in it PostgreSQL would not go on once somebody else's batch was faster. */
export const makeBatches = async (ctx: Ctx, wanted: Map<string, Wanted>): Promise<Map<string, Batch>> => {
  const found = await findBatches(ctx, wanted);
  for (const one of wanted.values()) {
    if (found.has(one.key) || one.id) continue;
    try {
      found.set(one.key, await ctx.api.object('erp_batch').insert({ item: one.item.id, batch_number: one.number!, made_on: one.made_on, expires_on: one.expires_on }));
    } catch (error) {
      // Somebody else's first conversion into it was faster, which is as good.
      const made = await findBatches(ctx, new Map([[one.key, one]])).catch(() => null);
      if (!made?.has(one.key)) throw error;
      found.set(one.key, made.get(one.key)!);
    }
  }
  return found;
};

/** What is told about a batch whose expiry was replaced, because nothing was in it. */
export interface Replaced { batch: string; was: string; expires_on: string }

/**
 * Of the batches that are held now: one of which nothing is in the ledger, or nothing that was not reversed (rule 118 of docs/stages/04/design.md), is dated as a new one. Any other is taken as it is, unless it
 * expires later than what goes into it. Answers the first expiry that was replaced.
 */
export const dateBatches = async (ctx: Ctx, wanted: Map<string, Wanted>, batches: Map<string, Batch>): Promise<Replaced | undefined> => {
  const Batches = ctx.api.object('erp_batch');
  const Ledger = ctx.api.object('erp_stock_ledger');
  let replaced: Replaced | undefined;
  for (const { key, line, item, made_on, expires_on, typed } of wanted.values()) {
    const { id, batch_number } = batches.get(key)!;
    const now = (await Batches.findOne({ where: { id } }))!;
    const was = now.expires_on ? dayText(now.expires_on) : null;
    const where = { item: item.id, batch: id };
    const rows = await Ledger.count({ where });
    const used = (rows && rows !== 2 * (await Ledger.count({ where: { ...where, reverses: { $ne: null } } })))
      // Pieces of a report that wait to be inspected, or were rejected.
      || (await ctx.api.object('erp_production_report').count({ where: { batch: id, status: 'posted' } }));
    const params = { line: String(line.line_number), item: item.code, batch: batch_number };
    if (used) {
      if (typed) throw { code: 'EXPIRY_OF_BATCH_STAYS', params };
      if (expires_on && !was) throw { code: 'EXPIRES_AFTER_WHAT_GOES_IN', reason: 'never', params: { ...params, earliest: expires_on } };
      if (expires_on && was! > expires_on) throw { code: 'EXPIRES_AFTER_WHAT_GOES_IN', params: { ...params, expires_on: was, earliest: expires_on } };
      continue;
    }
    const is = expires_on ?? was;
    if (!now.made_on || dayText(now.made_on) !== made_on || is !== was) await Batches.update({ id, made_on, expires_on: is });
    if (was && is && was !== is) replaced ??= { batch: batch_number, was, expires_on: is };
  }
  return replaced;
};
