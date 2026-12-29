/** Fractions of whole numbers, and equations solved with them exactly: for the rings of rule 365 of docs/stages/07/design.md. */
export interface Fraction { value: bigint; by: bigint }

const size = (value: bigint) => (value < 0n ? -value : value);
const common = (a: bigint, b: bigint): bigint => (b === 0n ? size(a) : common(b, a % b));
/** In its lowest terms, with `by` above zero. */
export const fraction = (value: bigint, by = 1n): Fraction => {
  if (by === 0n) throw new Error('A fraction by zero');
  const parts = (by < 0n ? -1n : 1n) * (common(value, by) || 1n);
  return { value: value / parts, by: by / parts };
};
export const plus = (a: Fraction, b: Fraction) => fraction(a.value * b.by + b.value * a.by, a.by * b.by);
export const times = (a: Fraction, b: Fraction) => fraction(a.value * b.value, a.by * b.by);
export const minus = (a: Fraction, b: Fraction) => plus(a, { value: -b.value, by: b.by });

/** The one answer of as many equations as unknowns: `rows[i]` × answer = `right[i]`. Throws where there is not one. */
export function solve(rows: Fraction[][], right: Fraction[]): Fraction[] {
  const table = rows.map((row, at) => [...row, right[at]]);
  for (let at = 0; at < table.length; at++) {
    const found = table.findIndex((row, index) => index >= at && row[at].value !== 0n);
    if (found < 0) throw new Error('These equations have not one answer');
    [table[at], table[found]] = [table[found], table[at]];
    const { value, by } = table[at][at];
    const pivot = table[at].map((one) => times(one, fraction(by, value)));
    table[at] = pivot;
    table.forEach((row, index) => {
      if (index !== at && row[at].value !== 0n) table[index] = row.map((one, column) => minus(one, times(row[at], pivot[column])));
    });
  }
  return table.map((row) => row.at(-1)!);
}

/**
 * The knots of a graph, each after those it is reached from. Points that can be reached from each other are one knot, and the points of a
 * knot, like knots that wait for nothing, stay in the order given.
 */
export function knots(points: string[], edges: [from: string, to: string][]): string[][] {
  const next = new Map<string, string[]>();
  for (const [from, to] of edges) next.set(from, [...(next.get(from) ?? []), to]);
  const reach = new Map(points.map((point) => {
    const seen = new Set<string>();
    for (let open = [point]; open.length > 0;) open = open.flatMap((one) => next.get(one) ?? []).filter((one) => !seen.has(one) && seen.add(one));
    return [point, seen] as const;
  }));
  const found = points.flatMap((point, at) => {
    const knot = points.filter((other) => other === point || (reach.get(point)!.has(other) && reach.get(other)!.has(point)));
    return points.indexOf(knot[0]) === at ? [knot] : [];
  });
  const inOrder: string[][] = [];
  while (found.length > 0) {
    const at = found.findIndex((knot) => !found.some((other) => other !== knot && reach.get(other[0])!.has(knot[0])));
    inOrder.push(...found.splice(at, 1));
  }
  return inOrder;
}
