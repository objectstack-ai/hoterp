/**
 * Rules 1 and 2 of docs/stages/01/design.md: the base quantity of a line.
 *
 * Quantities are counted in whole hundred-thousandths, the smallest quantity any item has. Those are exact in a JavaScript number up to
 * 15 digits, which is all a quantity field holds. Only the product of two of them needs more, so it is a BigInt.
 *
 * The same as the text `QUANTITIES` of src/posting/quantities.ts, which the calculation of a plan still needs. test/shared-code.test.ts holds the two together.
 *
 * PLATFORM-CANDIDATE: conversion between units at write is asked of the platform in objectstack-ai/objectstack#44152.
 */

/** `whole(1.5)` is 150000 and `fromWhole(150000)` is 1.5. Add and compare quantities as whole numbers only. */
export const whole = (quantity: unknown) => Math.round(Number(quantity) * 1e5);
export const fromWhole = (count: number) => count / 1e5;
/**
 * Rule 255 of docs/stages/05/design.md: a quantity with more than five decimals as a plan shows it, rounded to five, half away from zero. It is `count` and `below` hundred-thousandths of one more,
 * 0 to 99,999, also when `count` is below zero: 2.500025 is `rounded(250002, 50000)`, 250003. ⛔ Only to show it: go on counting with both.
 */
export const rounded = (count: number, below: number) => count + (below > 50_000 || (below === 50_000 && count >= 0) ? 1 : 0);
/** `inDecimals(150000, 3)` is '1.500', to show to a person. */
export const inDecimals = (count: number, decimals: number) => fromWhole(count).toFixed(decimals);

export interface LineRefusal {
  code: string;
  reason?: string;
  params: Record<string, string>;
}
interface BaseQuantity {
  base_units_per_unit: number;
  base_quantity: number;
  refusal?: undefined;
}
interface Refused {
  refusal: LineRefusal;
  base_units_per_unit?: undefined;
  base_quantity?: undefined;
}

/**
 * How many base units one of the line's unit is, and the quantity in them, or a refusal for a line that breaks rule 1 or 2, to be thrown or not. `unit` is the
 * `erp_item_unit` of the line, and undefined when the item has none like it.
 */
export const baseQuantity = (
  line: { line_number: number | null; quantity: unknown; unit?: string | null }, item: { code: string; base_unit: string; decimals: unknown }, unit?: { base_units_per_unit: unknown } | null,
): BaseQuantity | Refused => {
  const refuse = (code: string, params?: Record<string, string>, reason?: string): Refused =>
    ({ refusal: { code, reason, params: { line: String(line.line_number), item: item.code, ...params } } });
  const quantity = whole(line.quantity);
  const decimals = Number(item.decimals);
  const smallest = 10 ** (5 - decimals);
  if (!(quantity > 0)) return refuse('QUANTITY_NOT_ABOVE_ZERO');
  if (!line.unit || line.unit === item.base_unit) {
    if (quantity % smallest !== 0)
      return refuse('TOO_MANY_DECIMALS', { quantity: String(fromWhole(quantity)), decimals: String(decimals) }, decimals === 0 ? 'whole' : undefined);
    return { base_units_per_unit: 1, base_quantity: fromWhole(quantity) };
  }
  if (!unit) return refuse('UNIT_NOT_OF_ITEM');
  const base_units_per_unit = fromWhole(whole(unit.base_units_per_unit));
  // Counted in ten decimals, so the step it is rounded to is too. Half goes away from zero, and a quantity is above zero.
  const product = BigInt(quantity) * BigInt(whole(base_units_per_unit));
  const step = BigInt(smallest) * 100000n;
  const factors = { quantity: String(fromWhole(quantity)), base_units_per_unit: String(base_units_per_unit) };
  if (decimals === 0 && product % step !== 0n) {
    const text = String(product).padStart(11, '0');
    return refuse('NOT_WHOLE', { ...factors, product: (text.slice(0, -10) + '.' + text.slice(-10)).replace(/0+$/, '') });
  }
  const steps = (product + step / 2n) / step;
  if (steps === 0n) return refuse('ROUNDS_TO_ZERO', factors);
  return { base_units_per_unit, base_quantity: fromWhole(Number(steps) * smallest) };
};

/**
 * How much a line of a draft asks for, in ten decimals (2.5 pieces are 25000000000n), where a draft is counted so that nothing is asked for twice (rules 47 and 49 of docs/stages/02/design.md, 255 and 273 of
 * docs/stages/05/design.md): its base quantity, and for a line that rule 2 would refuse its quantity × what its unit holds, not rounded. A line that breaks rule 1, or one in a unit that the
 * item no longer has, asks for nothing. ⛔ Everywhere else a line that breaks rule 1 or 2 counts for nothing: take `baseQuantity` there.
 *
 * This is exact, as the product of two quantities has ten decimals at most. ⛔ Add up what all drafts ask for before anything is cut off or rounded: `leftBeside`.
 */
export const askedQuantity = (...[line, item, unit]: Parameters<typeof baseQuantity>): bigint => {
  const { refusal, base_quantity } = baseQuantity(line, item, unit);
  if (!refusal) return BigInt(whole(base_quantity)) * 100000n;
  if (refusal.code === 'QUANTITY_NOT_ABOVE_ZERO' || refusal.code === 'UNIT_NOT_OF_ITEM') return 0n;
  const each = !line.unit || line.unit === item.base_unit ? 1 : unit!.base_units_per_unit;
  return BigInt(whole(line.quantity)) * BigInt(whole(each));
};
/** Up to the decimals of an item, as a whole number: 7.5 desks can be neither made nor ordered. */
export const upToDecimals = (count: number, item: { decimals: unknown }) => {
  const smallest = 10 ** (5 - Number(item.decimals));
  return Math.ceil(count / smallest) * smallest;
};
/**
 * What is left of `wanted` beside what drafts ask for, up to the decimals of the item, both as whole numbers. `asked` is the sum of their `askedQuantity`. It is zero or less when they have it
 * all. What lies below the fifth decimal of the sum can be cut off, because what is wanted has none of that and the rest goes up.
 */
export const leftBeside = (wanted: number, asked: bigint, item: { decimals: unknown }) => upToDecimals(wanted - Number(asked / 100000n), item);

/** Rule 35: the most that may be received or delivered of this ordered quantity, both as whole numbers: with the percentage that the item has for it, cut to its decimals. */
export const mostFor = (ordered: number, percent: unknown, { decimals }: { decimals: unknown }) => {
  const hundredths = 10000 + Math.round(Number(percent || 0) * 100);
  const step = BigInt(10 ** (5 - Number(decimals)));
  return Number((BigInt(ordered) * BigInt(hundredths)) / 10000n / step * step);
};
