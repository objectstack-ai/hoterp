/** Short ways to write the conversions of part 7D, beside those of `cost-bench.ts`. */
import { expect } from 'vitest';
import { model, moveTo, OK, T } from './bench';
import { begin, received } from './cost-bench';
import type { Conversion, ConversionLine, Decimal } from './model';
import type { PermissionSet } from './roles';

/** The company of the examples: with costs, and with the further items of part 7D. */
export const beginConverting = () => {
  begin();
  for (const code of ['BOARD', 'EMPTY', 'SECOND', 'NEW', 'OLD', 'CHAIR', 'LARGE', 'SMALL']) expect(model.saveItem({ code, unit: 'piece', decimals: 0 })).toEqual(OK);
  expect(model.saveItem({ code: 'GLUEB', unit: 'piece', decimals: 0, batches: true })).toEqual(OK);
  expect(model.saveUnit('GLUEB', 'kilogram', 2)).toEqual(OK);
  expect(model.saveItem({ code: 'PASTE', unit: 'kilogram', decimals: 3 })).toEqual(OK);
};

export type Side = [item: string, quantity: Decimal, more?: Partial<ConversionLine>];
type Rest = Partial<Omit<Conversion, 'lines'>> & { by?: PermissionSet[] };
const linesOf = (out: Side[], comeIn: Side[]): ConversionLine[] => [
  ...out.map(([item, quantity, more]) => ({ side: 'out' as const, item, quantity, ...more })), ...comeIn.map(([item, quantity, more]) => ({ side: 'in' as const, item, quantity, ...more })),
];
export const drafted = (id: string, out: Side[], comeIn: Side[], { by, ...rest }: Rest = {}) =>
  expect(model.converting.save({ id, warehouse: 'MAIN', ...rest, lines: linesOf(out, comeIn) }, by)).toEqual(OK);
/** Saves and posts it, and gives the answer. */
export const convert = (id: string, out: Side[], comeIn: Side[], rest: Rest = {}) => {
  drafted(id, out, comeIn, rest);
  return model.converting.post(id, rest.by);
};
/** "10 DESK → 10 NEW". */
export const converted = (...given: Parameters<typeof convert>) => expect(convert(...given)).toEqual(OK);
export const undone = (id: string, date?: string) => expect(model.converting.reverse(id, `${id} reversed`, { date })).toEqual(OK);

/** "5 GLUE in batch G1 T+100". Without days it does not expire. */
export const glue = (number: string, days: number | undefined, quantity: number, cost: Decimal | undefined = 4, date?: string) => {
  expect(model.saveBatch({ item: 'GLUE', number, ...(days === undefined ? {} : { expires: T(days) }) })).toEqual(OK);
  expect(model.save({ id: `glue ${number}`, type: 'receipt', reason: 'purchase', to: 'MAIN', partner: 'MILL', date, lines: [{ item: 'GLUE', quantity, batch: number, unitCost: cost }] })).toEqual(OK);
  expect(model.post(`glue ${number}`)).toEqual(OK);
};
export const onT = (n: number) => moveTo(T(n));
export { received };

/** What goods are worth at the end of a day: quantity and value. */
export const has = (item: string, day?: string) => {
  const { quantity, value } = model.costs.onDay(item, day);
  return [Number(quantity), Number(value)];
};
/** What the lines of a conversion are worth, and *conversions* of the month in figures on one day. */
export const amounts = (id: string, day?: string) => model.costs.worth(id, day).map(Number);
export const conversionsOn = (day: string) => Number(model.costs.figures(day, day).changes.conversions ?? 0);
