import { sum } from '../amounts.js';
import { least, most, type Conversion, type Moved } from './average-days.js';
import { grouped } from './reading.js';

export type LeftOut = { day: string; quantity: bigint };

/**
 * Rule 130 of docs/stages/04/design.md: what moved of an item, as if some goods that came in were not there. Where on a day more leaves than there is without them, the rest left of them. It is taken from the line of that day
 * that was posted last, and what was undone on the day is no such line. What goes back takes first. What comes back of a line is first what is not of them. `rows` in order, `first` and `start` as in `Known`.
 */
export const withoutThese = (rows: Moved[], absent: LeftOut[], first: string, start: bigint): Moved[] => {
  if (!absent.length) return rows;
  const now = quantitiesWithout(rows, absent, first, start);
  return rows.filter((row) => now.get(row.id) !== 0n).map((row) => ({ ...row, quantity: now.get(row.id)!, ...(row.each && { each: firstOf(row.each, -now.get(row.id)!) }) }));
};
/**
 * The same for several items that conversions join: where a conversion took any part of what is left out, all that it brought is left out too, and then what took of that. ⛔ First without any, and then once more with those
 * that were found, until there is no further one: conversions can lead back to an item. Answers the rows that came in with them.
 */
export const broughtOfThese = (items: Map<string, { moved: Moved[]; absent: LeftOut[]; opening: { quantity: bigint } }>, conversions: Conversion[], first: string) => {
  const itemOf = new Map([...items].flatMap(([item, { moved }]) => moved.map((row) => [row.id, { item, row }] as const)));
  const absent = new Map([...items].map(([item, own]) => [item, [...own.absent]]));
  const out = new Set<string>();
  let kept = conversions;
  for (let changed = new Set([...items.keys()].filter((item) => absent.get(item)!.length)); changed.size;) {
    const cut = new Set([...changed].flatMap((item) => {
      const rows = items.get(item)!.moved.filter(({ id }) => !out.has(id));
      const now = quantitiesWithout(rows, absent.get(item)!, first, items.get(item)!.opening.quantity);
      return rows.filter(({ id, quantity }) => quantity < 0n && now.get(id) !== quantity).map(({ id }) => id);
    }));
    const found = new Set(kept.filter((conversion) => conversion.out.some((row) => cut.has(row))));
    kept = kept.filter((conversion) => !found.has(conversion));
    changed = new Set();
    for (const conversion of found)
      for (const { row: id } of conversion.in) {
        const { item, row } = itemOf.get(id)!;
        out.add(id);
        absent.get(item)!.push(row);
        changed.add(item);
      }
  }
  return out;
};
/** By the row, how much of it is left. */
const quantitiesWithout = (rows: Moved[], absent: LeftOut[], first: string, start: bigint) => {
  const quantities = new Map(rows.map(({ id, quantity }) => [id, quantity]));
  const now = (row: Moved) => quantities.get(row.id)!;
  const ids = new Map(rows.map((row) => [row.id, row]));
  const forOrder = grouped(rows.filter(({ made_for }) => made_for), ({ made_for }) => made_for!);
  /** The lines that this one brings back. */
  const broughtBack = (row: Moved) => {
    const named = row.returns ?? row.reverses;
    return named ? [ids.get(named)].flatMap((line) => line ?? []) : (forOrder.get(row.made_for ?? '') ?? []).filter(({ quantity, day }) => quantity < 0n && day <= row.day);
  };
  /** How much of a line came back by now: of what it still took, and of what is left out of it. */
  const back = new Map<Moved, { taken: bigint; beyond: bigint }>();
  const of = (line: Moved) => back.get(line) ?? { taken: 0n, beyond: 0n };
  /** What each of them brought back, for its own reversal. */
  const brought = new Map<string, { line: Moved; taken: bigint; beyond: bigint }[]>();
  const count = (some: { line: Moved; taken: bigint; beyond: bigint }[], times: bigint) => {
    for (const { line, taken, beyond } of some) back.set(line, { taken: of(line).taken + times * taken, beyond: of(line).beyond + times * beyond });
    there += times * sum(some.map(({ beyond }) => beyond));
  };
  const still = (line: Moved) => most(-now(line) - of(line).taken, 0n);
  /** Whether something goes back (rule 77 of docs/stages/03/design.md): it is never more than what its own line had brought. */
  const goesBack = (row: Moved) => row.quantity < 0n && (ids.get(row.returns ?? row.reverses ?? '')?.quantity ?? 0n) > 0n;
  let stock = start;
  /** How much of them is there. */
  let there = 0n;
  const days = grouped([...rows.filter((row) => row.day >= first), ...absent], (one) => one.day);
  for (const day of [...days.keys()].sort()) {
    const today = days.get(day)!.filter((one): one is Moved => quantities.has((one as Moved).id));
    there += sum(days.get(day)!.filter((one) => !quantities.has((one as Moved).id)).map(({ quantity }) => quantity));
    for (const row of today) {
      if (row.quantity < 0n) {
        const undone = brought.get(row.reverses ?? '');
        if (!undone) continue;
        count(undone, -1n);
        quantities.set(row.id, -now(ids.get(row.reverses!)!));
        continue;
      }
      let left = row.quantity;
      const some = broughtBack(row).reverse().map((line) => {
        const taken = least(left, still(line));
        left -= taken;
        return { line, taken, beyond: 0n };
      });
      for (const one of some) {
        one.beyond = least(left, now(one.line) - one.line.quantity - of(one.line).beyond);
        left -= one.beyond;
      }
      count(some, 1n);
      brought.set(row.id, some);
      quantities.set(row.id, row.quantity - sum(some.map(({ beyond }) => beyond)));
    }
    const cut = (line: Moved, up_to: bigint) => {
      const some = least(still(line), up_to);
      quantities.set(line.id, now(line) + some);
      there -= some;
      return some;
    };
    // What takes back goods that are left out themselves takes nothing of the others.
    for (const line of today) if (line.quantity < 0n && line.reverses && !ids.has(line.reverses)) cut(line, most(there, 0n));
    let beyond = most(least(-(stock + sum(today.map(now))), there), 0n);
    const lines = today.filter(({ quantity }) => quantity < 0n).reverse();
    for (const line of [...lines.filter((one) => !goesBack(one)), ...lines.filter(goesBack)]) beyond -= cut(line, beyond);
    stock += sum(today.map(now));
  }
  return quantities;
};
/** Of several lines what is left when so much stays of all of them: the last ones lose theirs first. */
const firstOf = (lines: bigint[], stays: bigint) => lines.map((line) => {
  const some = least(line, stays);
  stays -= some;
  return some;
});
