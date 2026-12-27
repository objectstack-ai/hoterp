/**
 * Rules 1 and 2 of docs/stages/01/design.md: the base quantity of a line. The functions of src/logic/quantities.ts as a source
 * text, for the calculation of a plan, which is still one. test/shared-code.test.ts holds the two together. ⛔ Never copy it by hand.
 *
 * Quantities are counted in whole hundred-thousandths, the smallest quantity any item has. Those are exact in a JavaScript number up to
 * 15 digits, which is all a quantity field holds. Only the product of two of them needs more, so it is a BigInt.
 *
 * - `whole(1.5)` is 150000 and `fromWhole(150000)` is 1.5. Add and compare quantities as whole numbers only.
 * - `rounded(250002, 50000)` is 250003: 2.500025 as a plan shows it, half away from zero.
 * - `inDecimals(150000, 3)` is '1.500', to show to a person.
 * - `baseQuantity(line, item, unit)` answers `{ base_units_per_unit, base_quantity }`, or `{ refusal }` for a line that breaks rule 1 or
 *   2, to be thrown or not. `unit` is the `erp_item_unit` of the line, and undefined when the item has none like it.
 * - `askedQuantity(line, item, unit)` is how much the line of a draft asks for, in ten decimals, where a draft is counted so that nothing is asked for twice.
 *
 * PLATFORM-CANDIDATE: conversion between units at write is asked of the platform in objectstack-ai/objectstack#44152.
 */
export const QUANTITIES = `
const whole = (quantity) => Math.round(Number(quantity) * 1e5);
const fromWhole = (count) => count / 1e5;
const rounded = (count, below) => count + (below > 50_000 || (below === 50_000 && count >= 0) ? 1 : 0);
const inDecimals = (count, decimals) => fromWhole(count).toFixed(decimals);
const baseQuantity = (line, item, unit) => {
  const refuse = (code, params, reason) => ({ refusal: { code, reason, params: { line: String(line.line_number), item: item.code, ...params } } });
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
const askedQuantity = (line, item, unit) => {
  const { refusal, base_quantity } = baseQuantity(line, item, unit);
  if (!refusal) return BigInt(whole(base_quantity)) * 100000n;
  if (refusal.code === 'QUANTITY_NOT_ABOVE_ZERO' || refusal.code === 'UNIT_NOT_OF_ITEM') return 0n;
  const each = !line.unit || line.unit === item.base_unit ? 1 : unit.base_units_per_unit;
  return BigInt(whole(line.quantity)) * BigInt(whole(each));
};
`;
