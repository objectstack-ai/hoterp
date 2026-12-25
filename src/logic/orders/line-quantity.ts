import { baseQuantity, fromWhole, whole, type LineRefusal } from '../quantities.js';

/**
 * Rules 2 and 31 of docs/stages/02/design.md: what the line of an order comes to in the base unit of its item.
 *
 * The same as the text `ORDER_LINE_QUANTITY` of src/posting/quantities.ts, which the hooks of the lines still need. test/shared-code.test.ts holds the two together.
 */
interface Line {
  line_number: number;
  quantity: number;
  unit: string;
  /** Whether the order was confirmed with this line, and whether its unit was changed since. */
  confirmed?: boolean | null;
  unit_changed?: boolean | null;
  base_units_per_unit?: number | null;
}
type Unit = { base_units_per_unit: number };
type Item = Parameters<typeof baseQuantity>[1];

/** A confirmed line keeps what its unit held then. */
const unitOfLine = (line: Line, unit?: Unit | null) => (line.confirmed && !line.unit_changed ? { base_units_per_unit: line.base_units_per_unit! } : unit);

/** How many base units the unit of a line holds, or undefined when the item has no such unit. */
export const baseUnitsOf = (line: Line, item: { base_unit: string }, unit?: Unit | null): number | undefined => {
  if (!line.unit || line.unit === item.base_unit) return 1;
  const held = unitOfLine(line, unit);
  return held ? fromWhole(whole(held.base_units_per_unit)) : undefined;
};

/** As `baseQuantity`, but a line that was confirmed may ask for nothing any more. */
export const orderLineQuantity = (line: Line, item: Item, unit?: Unit | null): ReturnType<typeof baseQuantity> => {
  if (whole(line.quantity) !== 0) return baseQuantity(line, item, unitOfLine(line, unit));
  const params = { line: String(line.line_number), item: item.code };
  const refuse = (code: string): { refusal: LineRefusal } => ({ refusal: { code, params } });
  if (!line.confirmed) return refuse('ZERO_ON_NEW_LINE');
  const base_units_per_unit = baseUnitsOf(line, item, unit);
  return base_units_per_unit === undefined ? refuse('UNIT_NOT_OF_ITEM') : { base_units_per_unit, base_quantity: 0 };
};
