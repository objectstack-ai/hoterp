/** Short ways to put goods on shelves, for the tests of part 7E. MAIN has A with A1 and A2 in it, and B with B1; SHOP has none. */
import { expect } from 'vitest';
import { model, next, OK } from './bench';
import { beginQuality, ok } from './quality-bench';
import type { Movement, MovementLine, Shelf } from './model';
import type { PermissionSet } from './roles';

export const shelf = (id: string, standsIn: string | null = null, more: Partial<Shelf> = {}) => model.shelves.save({ id, warehouse: 'MAIN', standsIn, ...more });
export const enterShelves = () => {
  for (const [id, standsIn] of [['A', null], ['A1', 'A'], ['A2', 'A'], ['B', null], ['B1', 'B']] as const) expect(shelf(id, standsIn)).toEqual(OK);
};
/** The company of the examples of stage 6, whose goods are inspected, with the shelves. */
export const beginShelves = () => {
  beginQuality();
  ok(model.quality.setItemPlans('OIL', {}));
  ok(model.quality.setItemPlans('GLUE', {}));
  expect(model.saveItem({ code: 'BOARD', unit: 'piece', decimals: 0 })).toEqual(OK);
  enterShelves();
};

/** `null` is *not on a shelf*. */
export type Placed = [item: string, quantity: number, shelf?: string | null, more?: Partial<MovementLine>];
type Rest = Partial<Omit<Movement, 'lines' | 'type'>> & { by?: PermissionSet[] };
const lines = (all: Placed[]): MovementLine[] => all.map(([item, quantity, on, more]) => ({ item, quantity, shelf: on, ...more }));
export const save = (type: Movement['type'], all: Placed[], { by, ...rest }: Rest = {}) => {
  const id = rest.id ?? `${type} ${next()}`;
  const usual = { receipt: { reason: 'opening stock', to: 'MAIN' }, issue: { reason: 'own use', from: 'MAIN' }, transfer: { from: 'MAIN', to: 'MAIN' } }[type];
  return { id, answer: model.save({ ...usual, ...rest, id, type, lines: lines(all) }, by) };
};
const drafted = (...given: Parameters<typeof save>) => {
  const { id, answer } = save(...given);
  expect(answer).toEqual(OK);
  return id;
};
export const draft = (all: Placed[], rest?: Rest) => drafted('issue', all, rest);
/** Save and post, and give the answer to the posting. */
export const takeIn = (all: Placed[], rest: Rest = {}) => model.post(drafted('receipt', all, rest), rest.by);
export const takeOut = (all: Placed[], rest: Rest = {}) => model.post(drafted('issue', all, rest), rest.by);
export const carry = (all: [item: string, quantity: number, from: string | null, to: string | null, batch?: string][], rest: Rest = {}) =>
  model.post(drafted('transfer', all.map(([item, quantity, from, toShelf, batch]) => [item, quantity, from, { toShelf, batch }]), rest), rest.by);
/** "10 DESK on A1": they were received there. */
export const lie = (all: Placed[], rest?: Rest) => expect(takeIn(all, rest)).toEqual(OK);
export const carried = (...given: Parameters<typeof carry>) => expect(carry(...given)).toEqual(OK);

/** What lies where in MAIN: `{ '–': 2, A1: 10 }`. */
export const where = (item = 'DESK') => Object.fromEntries(model.balances().filter((one) => one.item === item && one.warehouse === 'MAIN').map(({ shelf: on, batch, onHand }) => (
  [`${batch === null ? '' : `${batch} `}${on ?? '–'}`, Number(onHand)]
)));
/** The lines of a draft: quantity, shelf and batch. */
export const linesOf = (all: { quantity: unknown; shelf?: string | null; batch?: string }[]) => all.map(({ quantity, shelf: on, batch }) => [Number(quantity), on ?? '–', ...(batch === undefined ? [] : [batch])]);
export const filled = (id: string) => {
  expect(model.fillBatches(id)).toEqual(OK);
  return linesOf(model.movement(id).lines);
};
/** Starts a count of MAIN, or of one shelf. */
export const startCount = (id: string, on?: string, countedAt?: number) => expect(model.startCount({ id, warehouse: 'MAIN', shelf: on, countedAt })).toEqual(OK);
export const enter = (id: string, quantity: number | null, on: string | null, item = 'DESK') => expect(model.enter(id, item, null, quantity, undefined, on)).toEqual(OK);
export const counted = (found: [quantity: number, shelf: string | null][], item = 'DESK') => {
  const id = `count ${next()}`;
  startCount(id);
  for (const [quantity, on] of found) enter(id, quantity, on, item);
  return model.postCount(id);
};
