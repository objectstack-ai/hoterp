/**
 * Rules 1 and 2 of docs/stages/01/design.md: the base quantity of a line. The source text goes in front of every body that needs
 * it, because a body cannot import: the line hook, Post, and Fill in batches. ⛔ Never copy it by hand.
 *
 * Quantities are counted in whole hundred-thousandths, the smallest quantity any item has. Those are exact in a JavaScript number up to
 * 15 digits, which is all a quantity field holds. Only the product of two of them needs more, so it is a BigInt.
 *
 * - `whole(1.5)` is 150000 and `fromWhole(150000)` is 1.5. Add and compare quantities as whole numbers only.
 * - `inDecimals(150000, 3)` is '1.500', to show to a person.
 * - `baseQuantity(line, item, unit)` answers `{ base_units_per_unit, base_quantity }`, or `{ refusal }` for a line that breaks rule 1 or
 *   2, to be thrown or not. `unit` is the `erp_item_unit` of the line, and undefined when the item has none like it.
 *
 * PLATFORM-CANDIDATE: conversion between units at write is asked of the platform in objectstack-ai/objectstack#44152.
 */
export const QUANTITIES = `
const whole = (quantity) => Math.round(Number(quantity) * 1e5);
const fromWhole = (count) => count / 1e5;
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
`;

/**
 * Rule 26 of docs/stages/02/design.md: the base quantity of an order's line. It goes behind `QUANTITIES`. **Card 5 (#90) owns it**, for Confirm, which
 * alone writes it to the line. Card 4 takes `baseUnitsOf` for a price that is for the base unit (rule 28).
 *
 * - `baseUnitsOf(line, item, unit)`: how many base units one of the line's unit is. A line that was confirmed keeps what its unit held then, until it
 *   is saved with another unit. Undefined when the item has no such unit.
 * - `orderLineQuantity(line, item, unit)` answers as `baseQuantity` does. A line may be zero once it was confirmed, and only then.
 * - `mostFor(ordered, item)`: how much may be delivered, less what is to be replaced, for a line that orders so much: rule 35. Both are whole numbers. It
 *   is counted in a BigInt, and rounded down to the item's decimals.
 *
 * `unit` is the `erp_item_unit` of the line, and undefined when the item has none like it.
 */
export const ORDER_LINE_QUANTITY = `
const unitOfLine = (line, unit) => (line.confirmed && !line.unit_changed ? { base_units_per_unit: line.base_units_per_unit } : unit);
const baseUnitsOf = (line, item, unit) => {
  if (!line.unit || line.unit === item.base_unit) return 1;
  const held = unitOfLine(line, unit);
  return held && fromWhole(whole(held.base_units_per_unit));
};
const orderLineQuantity = (line, item, unit) => {
  if (whole(line.quantity) !== 0) return baseQuantity(line, item, unitOfLine(line, unit));
  const params = { line: String(line.line_number), item: item.code };
  if (!line.confirmed) return { refusal: { code: 'ZERO_ON_NEW_LINE', params } };
  const base_units_per_unit = baseUnitsOf(line, item, unit);
  return base_units_per_unit === undefined ? { refusal: { code: 'UNIT_NOT_OF_ITEM', params } } : { base_units_per_unit, base_quantity: 0 };
};
const mostFor = (ordered, item) => {
  const hundredths = 10000 + Math.round(Number(item.may_exceed_percent || 0) * 100);
  const step = BigInt(10 ** (5 - Number(item.decimals)));
  return Number((BigInt(ordered) * BigInt(hundredths)) / 10000n / step * step);
};
`;
