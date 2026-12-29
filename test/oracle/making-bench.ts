/** Short ways to make things, for the tests of the model: the items, the bill of DESK and the full warehouse of docs/stages/04/examples.md. */
import { expect } from 'vitest';
import { beginAt, holds, model, next, OK, T } from './bench';
import type { Answer, Bill, BillLine, Material, MaterialIssue, Operation, Report, WorkOrder } from './model';
import type { PermissionSet } from './roles';

export const DESK_LINES: BillLine[] = [
  { item: 'TOP', quantity: 1 }, { item: 'LEG', quantity: 4 }, { item: 'SCREW', quantity: 16, waste: 5 }, { item: 'GLUE', quantity: '0.05' },
];
export const DESK_STEPS: Operation[] = [
  { number: 10, name: 'Assemble', setup: 5, minutes: 12, reported: true }, { number: 20, name: 'Check', minutes: 3, reported: true },
];
export const [ASSEMBLE, CHECK] = [10, 20];

export const ok = (answer: Answer) => expect(answer).toMatchObject(OK);
/** Saves a bill and activates it. */
export const recipe = (id: string, item: string, lines: BillLine[], rest: Partial<Bill> = {}) => {
  expect(model.making.saveBill({ id, item, makes: 1, lines, ...rest })).toEqual(OK);
  expect(model.making.activate(id)).toEqual(OK);
};
export const beginMaking = (now?: () => number) => {
  beginAt(now);
  makingThings();
};
/** The items and the bill, on the model that is there. */
export const makingThings = () => {
  for (const code of ['TOP', 'LEG', 'BOARD']) expect(model.saveItem({ code, unit: 'piece', decimals: 0 })).toEqual(OK);
  expect(model.saveItem({ code: 'PANEL', unit: 'piece', decimals: 0, batches: true })).toEqual(OK);
  expect(model.saveItem({ code: 'PAINT', unit: 'litre', decimals: 3, batches: true, shelfLife: 90 })).toEqual(OK);
  for (const [number, expires] of [['L0', T(-1)], ['L1', T(30)]] as const) expect(model.saveBatch({ item: 'GLUE', number, expires })).toEqual(OK);
  recipe('DESK 1', 'DESK', DESK_LINES, { operations: DESK_STEPS });
};
/** "MAIN is full", less what a case does not have, or has less of. */
export const full = (but: Partial<Record<'TOP' | 'LEG' | 'SCREW' | 'GLUE', number>> = {}) => {
  const { GLUE = 100, ...pieces } = { TOP: 1000, LEG: 1000, SCREW: 1000, ...but };
  holds([...Object.entries(pieces), ['GLUE', GLUE, 'L1'] as [string, number, string]].filter(([, quantity]) => Number(quantity) > 0) as [string, number, string?][]);
};

type Rest = Partial<Omit<WorkOrder, 'id' | 'product' | 'quantity'>>;
/** Saves a draft order from MAIN into MAIN. */
export const plan = (id: string, product: string, quantity: string | number, rest: Rest = {}) =>
  expect(model.making.save({ id, product, quantity, from: 'MAIN', to: 'MAIN', ...rest })).toEqual(OK);
export const release = (id: string) => ok(model.making.release(id));
/** "An order for 10 DESK": from the active bill, and released. */
export const toMake = (id: string, quantity: string | number, product = 'DESK', rest?: Rest) => {
  plan(id, product, quantity, rest);
  release(id);
};
/** An order without a bill. */
export const without = (id: string, product: string, quantity: string | number, materials: Material[], rest: Rest = {}) =>
  toMake(id, quantity, product, { bill: null, materials, ...rest });
export const reopen = (id: string) => expect(model.making.reopen(id)).toEqual(OK);

/** The order as it would be saved again, changed by `edit`. */
export const change = (id: string, edit: (order: WorkOrder & { materials: Material[]; operations: Operation[] }) => Partial<WorkOrder>) => {
  const { product, quantity, from, to, materials, operations } = model.making.order(id);
  const now = {
    id, product, quantity, from, to,
    materials: materials.map(({ line, item, quantity: each, waste, how, operation, warehouse }) => ({ line, item, quantity: each, waste, how, operation: operation ?? undefined, warehouse })),
    operations: operations.map(({ line, number, name, setup, minutes, reported, workCenter, service, supplier }) => ({ line, number, name, setup, minutes, reported, workCenter: workCenter ?? undefined, service, supplier })),
  };
  return model.making.save({ ...now, ...edit(now) });
};
export const setMaterial = (id: string, item: string, patch: Partial<Material>) =>
  change(id, ({ materials }) => ({ materials: materials.map((one) => (one.item === item ? { ...one, ...patch } : one)) }));

type Done = Partial<Omit<Report, 'order' | 'operation'>>;
/** Saves a report of so many good and scrapped pieces and gives the answer to posting it. */
export const did = (order: string, operation: number, good: string | number, scrapped: string | number = 0, rest: Done = {}, by?: PermissionSet[]) => {
  const id = rest.id ?? `report ${next()}`;
  expect(model.making.saveReport({ order, operation, good, scrapped, ...(scrapped ? { reason: 'work' } : {}), ...rest, id }, by)).toEqual(OK);
  return model.making.postReport(id, by);
};
export const assemble = (good: number, scrapped = 0, rest?: Done) => did('A', ASSEMBLE, good, scrapped, rest);
export const check = (good: number, scrapped = 0, rest?: Done) => did('A', CHECK, good, scrapped, rest);

type Handed = [item: string, quantity: string | number, batch?: string];
const hand = (kind: MaterialIssue['kind']) => (order: string, lines: Handed[], rest: Partial<MaterialIssue> = {}, by?: PermissionSet[]) => {
  const id = rest.id ?? `${kind} ${next()}`;
  // On the first line of the order with that item, if it has one.
  const { materials } = model.making.order(order);
  const named = lines.map(([item, quantity, batch]) => ({ material: materials.find((one) => one.item === item)?.line, item, quantity, batch }));
  expect(model.making.saveIssue({ kind, order, warehouse: 'MAIN', lines: named, ...rest, id }, by)).toEqual(OK);
  return model.making.postIssue(id, by);
};
export const issueFor = hand('issue');
export const bringBack = hand('return');
export const undo = (id: string, by?: PermissionSet[]) => model.making.reverse(id, `${id} taken back ${next()}`, { by });

export const material = (item: string, order = 'A') => model.making.order(order).materials.find((one) => one.item === item)!;
export const step = (number: number, order = 'A') => model.making.order(order).operations.find((one) => one.number === number)!;
/** The same quantity of several materials. */
export const each = <K extends keyof ReturnType<typeof material>>(what: K, items: string[], order = 'A') => items.map((item) => material(item, order)[what]);
export const stock = (...items: string[]) => items.map((item) => model.onHand(item, 'MAIN'));
