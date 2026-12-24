/** Short ways to plan, for the tests of the model: the items, bills and usual stock of docs/stages/05/examples.md. Days are counted from T. */
import { expect } from 'vitest';
import { batch, bought, buy, holds, level, model, OK, sold, T, type Rest } from './bench';
import { beginMaking, recipe } from './making-bench';
import type { HowItem } from './planner';
import type { Decimal } from './stock';

const HOW: HowItem[] = [
  { item: 'DESK', by: 'making', days: 2 }, { item: 'TOP', by: 'making', days: 3 }, { item: 'LEG', by: 'buying', days: 10, multiples: 50 },
  { item: 'SCREW', by: 'buying', days: 5, multiples: 200 }, { item: 'GLUE', by: 'buying', days: 4, multiples: '2.5' }, { item: 'BOARD', by: 'buying', days: 7, multiples: 10 },
];
/** LEG and BOARD have the same preferred supplier. */
const SUPPLIERS = { LEG: 'MILL', BOARD: 'MILL', PIN: 'MILL', SCREW: 'PAINTCO', GLUE: 'PAINTCO' } as const;

export const planItem = (how: HowItem) => expect(model.planning.saveItem(how)).toEqual(OK);
/** PIN is bought, takes 5 days, and has nothing else set but what is given. */
export const pin = (how: Partial<HowItem> = {}) => planItem({ item: 'PIN', by: 'buying', days: 5, ...how });
export const beginPlanning = (billOfTop = true) => {
  beginMaking();
  expect(model.saveItem({ code: 'PIN', unit: 'piece', decimals: 0 })).toEqual(OK);
  for (const [code, supplier] of Object.entries(SUPPLIERS)) expect(model.saveItem({ ...model.item(code), supplier })).toEqual(OK);
  if (billOfTop) recipe('TOP 1', 'TOP', [{ item: 'BOARD', quantity: 2 }]);
  model.planning.saveSettings({ main: 'MAIN' });
  for (const how of HOW) planItem(how);
  level(100, 1000);
  pin();
};

export const usualStock = () => {
  batch('G', T(300));
  holds([['DESK', 4], ['TOP', 10], ['LEG', 40], ['SCREW', 500], ['GLUE', 1, 'G'], ['BOARD', 15]]);
};
/** "The usual stock. Order S1: 30 DESK promised T+20", and a run. */
export const everything = () => {
  usualStock();
  sold('S1', [['DESK', 30, { due: T(20) }]]);
  run();
};
/** "Needs 4 on T+10": an order line of PIN for each. */
export const needs = (...lines: [quantity: number, day: number][]) =>
  lines.forEach(([quantity, day], index) => sold(`N${index + 1}`, [['PIN', quantity, { due: T(day) }]]));
/** "A purchase order brings 20 PIN on T+15". */
export const brings = (id: string, quantity: Decimal, day: number, item = 'PIN', rest?: Rest) => bought(id, [[item, quantity, { due: T(day) }]], rest);
export const draftBrings = (id: string, quantity: Decimal, day: number, item = 'PIN') => buy(id, [[item, quantity, { due: T(day) }]]);
export const run = () => expect(model.planning.run()).toEqual(OK);

/** How many days after T. */
export const off = (day: string | null) => (day === null ? null : Math.round((Date.parse(day) - Date.parse(T())) / 86_400_000));
const isOpen = ({ status }: { status: string }) => status === 'open';
/** Item, quantity, needed on, order or start on. */
export const suggested = (...only: string[]) => model.planning.suggestions().filter(isOpen).filter(({ item }) => only.length === 0 || only.includes(item))
  .map(({ item, quantity, neededOn, on }) => [item, Number(quantity), off(neededOn), off(on)]);
/** Item, ready on, late by. */
export const readiness = () => model.planning.suggestions().filter(isOpen).map(({ item, readyOn, lateBy }) => [item, off(readyOn), lateBy]);
/** Kind, document, and the day or quantity that would do. */
export const messages = () => model.planning.messages().map(({ kind, document, would }) =>
  [kind, document, would !== null && would.includes('-') ? off(would) : would === null ? null : Number(would)]);
/** Order, quantity, its day, and the day on which it can be. */
export const late = () => model.planning.plan()!.late.map(({ order, quantity, day, possible }) => [order, Number(quantity), off(day), off(possible)]);
export const cover = (item = 'PIN', place = 'MAIN') => Number(model.planning.plan()!.cover.find((one) => one.item === item && one.place === place)?.cover);
/** The ids of the open suggestions for these items. */
export const of = (...items: string[]) => model.planning.suggestions().filter(isOpen).filter(({ item }) => items.includes(item)).map(({ id }) => id);
export const kept = () => model.planning.suggestions().map(({ id }) => id);
