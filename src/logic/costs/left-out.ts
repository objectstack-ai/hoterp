import { sum } from '../amounts.js';
import { least, most, type Moved } from './average-days.js';
import { grouped } from './reading.js';

type LeftOut = { day: string; quantity: bigint };

/**
 * Rule 130 of docs/stages/04/design.md: what moved of an item, as if some goods that came in were not there. Where on a day more leaves than there is without them, the rest left of them. It is taken from the line of that day
 * that was posted last, and what was undone on the day is no such line. What goes back takes first, up to what its own line had brought. What comes back of a line is first what is not of them. `rows` in order, `first` and `start` as in `Known`.
 */
export const withoutThese = (rows: Moved[], absent: LeftOut[], first: string, start: bigint): Moved[] => {
  if (!absent.length) return rows;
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
  /** What goes back (rule 77 of docs/stages/03/design.md), by what had brought it. Of goods that are left out themselves there is nothing to be found. */
  const goesBack = (row: Moved) => {
    const came = row.returns ?? row.reverses;
    return row.quantity < 0n && came !== null && (ids.get(came)?.quantity ?? 1n) > 0n;
  };
  const backOf = grouped(rows.filter(goesBack), (row) => (row.returns ?? row.reverses)!);
  /** How much of what had brought this line is left for it: less what went back before. */
  const leftOf = (line: Moved) => {
    const came = ids.get((line.returns ?? line.reverses)!);
    if (!came) return 0n;
    const lines = backOf.get(came.id)!;
    return most(now(came) - sum(lines.slice(0, lines.indexOf(line)).map(still)), 0n);
  };
  let stock = start;
  /** How much of them is there. */
  let there = 0n;
  const days = grouped([...rows.filter((row) => row.day >= first), ...absent], (one) => one.day);
  for (const day of [...days.keys()].sort()) {
    const today = days.get(day)!.filter((one): one is Moved => 'id' in one);
    there += sum(days.get(day)!.filter((one) => !('id' in one)).map(({ quantity }) => quantity));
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
    let beyond = most(least(-(stock + sum(today.map(now))), there), 0n);
    const cut = (line: Moved, up_to: bigint) => {
      const some = least(beyond, up_to);
      quantities.set(line.id, now(line) + some);
      beyond -= some;
      there -= some;
    };
    const own = new Map(today.filter(goesBack).map((line) => [line, 0n]));
    for (const line of own.keys()) own.set(line, least(still(line), leftOf(line)));
    // First what goes back beyond what its line had brought, then the other lines, and only then what goes back of the others.
    for (const line of [...own.keys()].reverse()) cut(line, still(line) - own.get(line)!);
    for (const line of [...today].reverse()) if (line.quantity < 0n && !own.has(line)) cut(line, still(line));
    for (const line of [...own.keys()].reverse()) cut(line, still(line));
    stock += sum(today.map(now));
  }
  return rows.filter((row) => now(row) !== 0n).map((row) => ({ ...row, quantity: now(row) }));
};
