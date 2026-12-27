/** Short ways to have work done outside, for the tests of the model: the items, bills and usual order of docs/stages/05/examples.md. */
import { expect } from 'vitest';
import { beginAt, bought, holds, model, next, OK, T } from './bench';
import { did, ok, recipe, toMake } from './making-bench';
import type { DocumentLine, MaterialIssue, OrderLine, TradeDocument, WorkOrder } from './model';
import type { PermissionSet } from './roles';

export const [WELD, COAT, PACK] = [10, 20, 30];
export const BRIGHT = 'BRIGHT COATING';
export const OAK = 'OAK WORKS';
const COATED = { service: 'COATING', workCenter: 'COATER' };
export const FRAME_STEPS = [{ number: WELD, name: 'Weld', reported: true }, { number: COAT, name: 'Coat', ...COATED }, { number: PACK, name: 'Pack', reported: true }];
export const FRAME_LINES = [{ item: 'TUBE', quantity: 3, operation: WELD }, { item: 'HANGER', quantity: 2, operation: COAT }];

/** Adds them to the model that `begin` makes, `beginAt` when it is left out. `coatingDecimals`: those of the service COATING. */
export const beginOutside = (begin: () => void = beginAt, coatingDecimals = 0) => {
  begin();
  model.making.install(); // work orders reserve their materials (rule 124), as stage 5 comes after part 4B
  for (const code of ['FRAME', 'TUBE', 'HANGER', 'BOARD']) expect(model.saveItem({ code, unit: 'piece', decimals: 0 })).toEqual(OK);
  expect(model.saveItem({ code: 'DRAWER', unit: 'piece', decimals: 0, batches: true })).toEqual(OK);
  for (const [code, decimals] of [['COATING', coatingDecimals], ['DRAWER WORK', 0]] as const) expect(model.saveItem({ code, unit: 'piece', decimals, kind: 'service' })).toEqual(OK);
  for (const code of [BRIGHT, OAK]) expect(model.saveSupplier({ code })).toEqual(OK);
  for (const [item, supplier, price] of [['COATING', BRIGHT, 6], ['DRAWER WORK', OAK, 9]] as const) {
    expect(model.saveSupplierItem({ item, supplier, price, unit: 'piece', currency: 'USD' })).toEqual(OK);
  }
  expect(model.making.saveWorkCenter({ code: 'COATER', supplier: BRIGHT })).toEqual(OK);
  expect(model.making.saveWorkCenter({ code: 'WORKS', supplier: OAK })).toEqual(OK);
  recipe('FRAME 1', 'FRAME', FRAME_LINES, { operations: FRAME_STEPS });
  recipe('DRAWER 1', 'DRAWER', [{ item: 'BOARD', quantity: 1 }], { operations: [{ number: 10, name: 'Make', service: 'DRAWER WORK', workCenter: 'WORKS' }] });
};
/** "The usual order": 20 FRAME released from MAIN into MAIN, with 200 TUBE and 50 HANGER there and 12 welded. */
export const usualOrder = (welded = 12, rest: Partial<WorkOrder> = {}) => {
  holds([['TUBE', 200], ['HANGER', 50]]);
  toMake('W', rest.quantity ?? 20, 'FRAME', rest);
  if (welded > 0) expect(did('W', WELD, welded)).toEqual(OK);
};
/** A purchase order line for an operation, of its service. */
export const workLine = (quantity: number, order = 'W', number = COAT, more: Partial<OrderLine> = {}) =>
  ['COATING', quantity, { warehouse: undefined, price: undefined, operation: { order, number }, ...more }] as [string, number, Partial<OrderLine>];
/** So many COATING on a confirmed purchase order of Bright Coating. */
export const coating = (id: string, quantity: number, more: Partial<OrderLine> = {}, order = 'W') => bought(id, [workLine(quantity, order, COAT, more)], { partner: BRIGHT });

type Pieces = Partial<DocumentLine> & { orderLine?: number };
type Rest = Partial<Omit<TradeDocument, 'lines' | 'kind'>> & { by?: PermissionSet[] };
/** "Receive 10 + 1" for line 1 of a purchase order. */
export const receiveWork = (order: string, good: number, scrapped = 0, { id = `receipt ${next()}`, by, line = {}, ...rest }: Rest & { line?: Pieces } = {}) => {
  expect(model.saveDocument({
    id, kind: 'receipt', partner: model.order(order).partner, warehouse: 'MAIN', ...rest,
    lines: [{ order, orderLine: 1, quantity: good, ...(scrapped ? { scrapped, reason: 'work' } : {}), ...line }],
  })).toEqual(OK);
  return model.postDocument(id, by);
};
/** An issue or return for *Coat* with so many pieces, and materials if there are any. */
export const pieces = (kind: MaterialIssue['kind'], count: number, materials: [item: string, quantity: number][] = [], id = `${kind} ${next()}`) => {
  expect(model.making.saveIssue({ id, kind, order: 'W', warehouse: 'MAIN', operation: COAT, pieces: count, lines: materials.map(([item, quantity]) => ({ item, quantity })) })).toEqual(OK);
  return model.making.postIssue(id);
};
export const sent = (count: number, id?: string) => expect(pieces('issue', count, [], id)).toEqual(OK);
export const returned = (count: number, id?: string) => expect(pieces('return', count, [], id)).toEqual(OK);
/** On order, sent, good, scrapped, at the supplier, ready, left to do. */
export const coat = (order = 'W', number = COAT) => {
  const { onOrder, sent: gone, good, scrapped, atSupplier, ready, leftToDo } = model.outside.of(order, number);
  return [onOrder, gone, good, scrapped, atSupplier, ready, leftToDo].map(Number);
};
/** Presses *Order Outside Work*, and gives the drafts with supplier, item, quantity, price and expected on. */
export const orderOutside = (order = 'W', number = COAT, as = 'P') => {
  const answer = model.outside.order([{ order, operation: number }], as);
  ok(answer);
  return (answer.ok ? answer.made ?? [] : []).map((id) => {
    const { partner, lines } = model.order(id);
    return [partner, ...lines.map((line) => [line.item, Number(line.quantity), line.price, line.due])];
  });
};
/** Presses *Send*, and gives the drafts with their pieces and materials. */
export const send = (order = 'W', number = COAT, as = `send ${next()}`) => {
  const answer = model.making.send(order, number, as);
  ok(answer);
  return (answer.ok ? answer.made ?? [] : []).map((id) => {
    const { warehouse, pieces: count, lines } = model.making.issue(id);
    return { id, warehouse, pieces: Number(count), lines: lines.map(({ item, quantity }) => [item, Number(quantity)]) };
  });
};
/** Everything of EX-05-31: ordered, confirmed, sent, and 10 + 1 received as `R`. */
export const thereAndBack = (paysScrap = false, by?: PermissionSet[]) => {
  usualOrder();
  coating('P', 20, { paysScrap });
  for (const { id } of send()) expect(model.making.postIssue(id)).toEqual(OK);
  expect(receiveWork('P', 10, 1, { id: 'R', by })).toEqual(OK);
};
export const today = T();
