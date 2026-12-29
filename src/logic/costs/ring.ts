/** The averages of items that were converted into each other on one day: rule 365 of docs/stages/07/design.md, solved exactly in whole numbers. */

export interface Fraction { over: bigint; under: bigint }
/** A line that brings goods of a ring in: which part of what each item of the ring gave comes to it. `gave`: by item, the quantity. `fixed`: what lines of items outside the ring brought. */
export interface RingConversion {
  gave: { item: number; quantity: bigint }[];
  fixed: bigint;
  /** By item of the ring, the sum of the weights of its lines; `weights` of all lines that come in. */
  gets: { item: number; weight: bigint }[];
  weights: bigint;
}
const gcd = (a: bigint, b: bigint): bigint => { while (b) [a, b] = [b, a % b]; return a; };

/** `had`: of each item, the quantity of its day, what came of the ring included, and the value without that. Null where the equations have not one answer. */
export const averagesOf = (had: { quantity: bigint; amount: bigint }[], conversions: RingConversion[]): Fraction[] | null => {
  const n = had.length;
  // The same fraction is worked out once, and all are brought to one denominator.
  const parts = conversions.flatMap(({ gets, weights, ...rest }) => gets.filter(({ weight }) => weight > 0n).map(({ item, weight }) => {
    const by = gcd(weight, weights);
    return { ...rest, item, over: weight / by, under: weights / by };
  }));
  let all = 1n;
  for (const under of new Set(parts.map((part) => part.under))) all *= under / gcd(under, all % under);
  const m = had.map(({ quantity, amount }, i) => [...had.map((_, j) => (i === j ? all * quantity : 0n)), all * amount]);
  for (const { item, over, under, gave, fixed } of parts) {
    const times = (all / under) * over;
    for (const { item: from, quantity } of gave) m[item][from] -= times * quantity;
    m[item][n] += times * fixed;
  }
  let before = 1n;
  for (let k = 0; k < n; k++) {
    const pivot = m[k][k];
    if (pivot <= 0n) return null;
    for (let i = 0; i < n; i++) {
      if (i === k) continue;
      const by = m[i][k];
      for (let j = 0; j <= n; j++) m[i][j] = (m[i][j] * pivot - by * m[k][j]) / before;
    }
    before = pivot;
  }
  return m.map((row, i) => ({ over: row[n], under: row[i] }));
};
