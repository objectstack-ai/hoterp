/** For the hook of a bill's line, behind `QUANTITIES`. The functions have the same in src/logic/money/to-bill.ts, and test/shared-code.test.ts holds the two together. */
export interface LastConfirmed {
  /**
   * The line of an order as it was last confirmed, for whatever makes, checks or credits a bill: with that quantity, unit, price, discount and tax rate, and with `holds`, the base units in one of
   * that unit. Another price or unit that was entered since counts from the next Confirm on, and never if the order is closed without one.
   *
   * A line that was confirmed before HotERP had bills has nothing kept. It is as it says, and `holds` is null when it got another unit since.
   */
  lastConfirmed(line: Record<string, unknown>): Record<string, unknown> & { holds: number | null };
}

export const LAST_CONFIRMED = `
const lastConfirmed = (line) => {
  const kept = line.confirmed_quantity != null;
  const as = kept ? { ...line, unit_changed: false, ...Object.fromEntries(['quantity', 'unit', 'price', 'discount', 'tax_rate'].map((field) => [field, line['confirmed_' + field] ?? null])) } : line;
  return { ...as, holds: !as.unit || as.unit === as.base_unit ? 1 : as.unit_changed ? null : Number(as.base_units_per_unit) };
};
`;
