import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import { add, cameAt, comesIn, goesOut, goingBack, inForceOn, none, usuallyBack, valueTogether, type Joining, type Row } from './average-days.js';
import { CONVERSION, ownOf, readItem } from './average.js';
import { isOfAnEmptyRing } from './empty-rings.js';
import { byConversion, conversionsOf } from './lines-of-conversions.js';
import { rowsBy } from './reading.js';

/**
 * What of these receipts had no cost on a day, and at how much it came in: rule 89 of docs/stages/03/design.md has it under *received, not billed*. By the row of the stock ledger. The item is worked out by itself, and
 * what conversions brought and took stays as it is written: with the items of a ring all of them would have to be, and with those all that conversions join.
 */
export const withoutCostOn = async (ctx: Ctx, item: string, from: string, through: string, force: { currency: string; open: string }) => {
  const read = await readItem(ctx, item, from, force, through);
  const lines = byConversion([...read.ledger.values()], read.first!);
  const conversions = await conversionsOf(ctx, lines);
  const of_rings = new Set<string>();
  /** The days on which it was in an empty ring, which leave no last known cost. */
  const empty = new Set<string>();
  for (const day of new Set(conversions.map((some) => some.day))) {
    const own = new Set(await linesOfRing(ctx, item, day, through));
    for (const line of own) of_rings.add(line);
    const came = conversions.flatMap((some) => some.in).filter(({ row }) => own.has(row));
    // Only when the ring brought nothing is it worth looking.
    if (!came.length || read.written.some(({ row, amount, kind }) => kind === 'converted' && amount && came.some((one) => one.row === row))) continue;
    if (await isOfAnEmptyRing(ctx, read.ledger.get(came[0].row)!.source_record, day, [item], force, through)) empty.add(day);
  }
  const valued = valueTogether({ items: new Map([[item, ownOf(read)]]), conversions, first: read.first!, from, open: force.open }, asWritten(of_rings, empty));
  return new Map(valued.get(item)!.missing.map((some) => [some.row, some]));
};

/** The lines of the conversions that are of the ring of this item on that day, without those that were reversed by then: rule 365 of docs/stages/07/design.md. */
const linesOfRing = async (ctx: Ctx, item: string, day: string, through: string): Promise<string[]> => {
  const items = new Set([item]);
  const lines: Parameters<typeof byConversion>[0] = [];
  const item_of = new Map<string, string>();
  const seen = new Set<string>();
  for (let fresh = [item]; fresh.length;) {
    const found = await rowsBy(ctx, 'erp_stock_ledger', 'item', fresh, ['source_record'], { source_object: CONVERSION, reverses: null, ledger_date: day });
    const ids = [...new Set(found.map(({ source_record }) => source_record))].filter((id) => !seen.has(id));
    for (const id of ids) seen.add(id);
    const gone = new Set((await rowsBy(ctx, CONVERSION, 'reverses', ids, ['reverses'], { conversion_date: { $lte: through } })).map(({ reverses }) => reverses));
    const force = ids.filter((id) => !gone.has(id));
    for (const row of await rowsBy(ctx, 'erp_stock_ledger', 'source_record', force, ['item', 'ledger_date', 'posted_at', 'quantity', 'reverses', 'source_object', 'source_record', 'source_line', 'source_line_number', 'source_document_number'], { source_object: CONVERSION })) {
      lines.push(row);
      item_of.set(row.id, row.item);
    }
    fresh = [...new Set(item_of.values())].filter((other) => !items.has(other));
    for (const other of fresh) items.add(other);
  }
  const convs = (await conversionsOf(ctx, byConversion(lines, day))).map((some) => ({
    lines: some.lines, out: some.out.map((id) => item_of.get(id)!), in: some.in.flatMap(({ row, weight }) => (weight > 0n ? [item_of.get(row)!] : [])),
  }));
  /** The items that become this one, or that it becomes, over any number of conversions. */
  const reached = (from: 'out' | 'in', to: 'out' | 'in') => {
    const has = new Set([item]);
    for (let size = 0; size !== has.size;) {
      size = has.size;
      for (const conv of convs) if (conv[from].some((one) => has.has(one))) for (const one of conv[to]) has.add(one);
    }
    return has;
  };
  const [after, before] = [reached('out', 'in'), reached('in', 'out')];
  const goesRound = (one: string) => after.has(one) && before.has(one);
  return convs.filter((conv) => conv.out.some(goesRound) && conv.in.some(goesRound)).flatMap(({ lines }) => lines);
};

/** Takes what conversions brought and took, and what waited for the average of a ring, as it is written. */
const asWritten = (of_rings: Set<string>, empty: Set<string>): Joining => ({
  planOf: (days, convs, on) => days.map((day) => ({ days: [day], ring: convs.filter((conv) => inForceOn(conv, on)) })),
  workOutRing({ days: [day], ring }, on, all) {
    for (const conv of ring) conv.shares = conv.in.map(({ row }) => row.conv_there.amount);
    const its = new Set(ring.filter((conv) => conv.lines.some(({ id }) => of_rings.has(id))));
    const own = comesIn(day, on, all, its.size ? its : undefined);
    for (const part of own.late) {
      const { row, quantity } = part;
      const there = own.worth.get(row)!;
      const some = { quantity, amount: row.there.amount - there.amount };
      add(there, some);
      add(own.whole, some);
      cameAt(part, some);
    }
    const back = its.size ? goingBack(day, on, all) : usuallyBack(day, on, all, own.whole);
    // Whether what goes back from an item of a ring stayed in it says the value ledger.
    const earlier = goingBack(day, on, all, true);
    if (its.size && [...earlier].some(([row, amount]) => row.there.amount !== -amount)) for (const row of earlier.keys()) back.delete(row);
    const taken = new Map<Row, bigint>();
    for (const row of day.rows) {
      if (!row.conv || !its.has(row.conv)) continue;
      if (row.quantity < 0n) taken.set(row, -row.there.amount);
      else {
        Object.assign(row, { converted: { ...row.conv_there }, missing: none() });
        add(own.whole, row.converted);
        own.whole.amount += row.added;
      }
    }
    const changed = goesOut(day, on, own, back, taken);
    if (empty.has(day.day)) day.whole = none();
    return changed;
  },
});
