/** Rounding a quotient once, and *Sharing an amount* of docs/stages/03/design.md. */

/** `value` ÷ `by`, to a multiple of `step`, a half away from zero. Nothing is rounded before. */
export function divide(value: bigint, by: bigint, step = 1n): bigint {
  const [size, parts] = [value < 0n ? -value : value, (by < 0n ? -by : by) * step];
  const rounded = ((2n * size + parts) / (2n * parts)) * step;
  return value < 0n !== by < 0n ? -rounded : rounded;
}

/**
 * Divides an amount over quantities, in their order: each part is what is left of the amount × its quantity ÷ the quantity left,
 * rounded to `step`, and is taken off both. Where no quantity is left there is nothing to divide by, and the part is zero.
 */
export function share(amount: bigint, quantities: bigint[], step = 1n): bigint[] {
  let [left, among] = [amount, quantities.reduce((sum, one) => sum + one, 0n)];
  return quantities.map((quantity) => {
    const part = among === 0n ? 0n : divide(left * quantity, among, step);
    left -= part;
    among -= quantity;
    return part;
  });
}
