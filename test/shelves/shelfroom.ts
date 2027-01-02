import assert from 'node:assert/strict';
import { countroom } from '../counts/countroom';
import type { Role } from '../fixtures/stock-company';
import type { Answer, User } from '../kit/app';
import type { Stockroom } from '../movements/stockroom';
import { openHeldRoom, runHeldRoom } from '../quality/held-room';
import { reversing } from '../reverse/reversing';

type By = Role | User;
type Row = Record<string, any>;
/** The lines of each document that can name a shelf, and the button that fills them in. */
const FILLED = {
  movement: ['erp_stock_movement', 'erp_fill_in_movement'],
  delivery: ['erp_delivery', 'erp_fill_in_delivery'],
  'return to a supplier': ['erp_purchase_receipt', 'erp_fill_in_return_to_supplier'],
  issue: ['erp_material_issue', 'erp_fill_in_issue'],
  conversion: ['erp_conversion', 'erp_fill_in_conversion'],
} as const;
type Filled = keyof typeof FILLED;

/** What the examples of part 7E of docs/stages/07/examples.md say: "10 DESK on A1" is `put('DESK', { A1: 10 })`, and what is not on a shelf is `–`. */
export const withShelves = <Room extends Pick<Stockroom, 'create' | 'call' | 'rows' | 'know' | 'idOf' | 'codeOf' | 'receive' | 'draft' | 'post' | 'moved'>>(room: Room) => {
  /** The shelves by code of their own: an item may be called like one. */
  const shelves = new Map<string, string>();
  const shelfOf = (code: string | null | undefined) => (code == null || code === '–' ? null : (shelves.get(code) ?? assert.fail(`No shelf has the code ${code}`)));
  const well = (answer: Answer) => {
    if (!answer.ok) assert.fail(`${answer.status} ${answer.code} ${answer.message}`);
    return answer.data;
  };
  const acts = {
    shelfOf,
    async shelf(code: string, stands_in?: string, { warehouse = 'MAIN', ...others }: Row = {}, by: By = 'manager') {
      const { id } = await room.create(by, 'erp_shelf', { warehouse: room.idOf(warehouse), code, ...(stands_in ? { stands_in: shelfOf(stands_in) } : {}), ...others });
      shelves.set(code, id);
      return id as string;
    },
    /** Tries it, and answers what the app says. */
    tryShelf: (code: string, stands_in?: string, by: By = 'manager') => room.call(by, 'POST', '/data/erp_shelf', { warehouse: room.idOf('MAIN'), code, ...(stands_in ? { stands_in: shelfOf(stands_in) } : {}) }),
    editShelf: (code: string, values: Row, by: By = 'manager') => room.call(by, 'PATCH', `/data/erp_shelf/${shelfOf(code)}`, values),
    /** MAIN as the head of the examples has it: A with A1 and A2 in it, and B with B1 in it. */
    async shelvesOfMain() {
      shelves.clear();
      for (const [code, above] of [['A'], ['A1', 'A'], ['A2', 'A'], ['B'], ['B1', 'B']] as const) await acts.shelf(code, above);
    },
    /** Received there, without an inspection: `{ A1: 12, '–': 8 }`. */
    put: (item: string, on: Record<string, number>, { batch, ...others }: Row = {}) =>
      room.receive('MAIN', Object.entries(on).map(([shelf, quantity]) => ({ item, quantity, ...(batch ? { batch } : {}), shelf: shelfOf(shelf) })), { reason: 'opening_stock', ...others }),
    /** A line as the examples write it: `['DESK', 3, 'A1']`, and of a transfer `['DESK', 3, 'A1', 'B1']`. */
    linesOn: (...lines: [item: string, quantity: number, from?: string | null, to?: string | null][]) =>
      lines.map(([item, quantity, from, to]) => ({ item, quantity, shelf: shelfOf(from), ...(to === undefined ? {} : { to_shelf: shelfOf(to) }) })),
    /** A transfer inside MAIN, posted. */
    carried: (...lines: [item: string, quantity: number, from: string | null, to: string | null][]) => room.moved({ type: 'transfer', from: 'MAIN', to: 'MAIN', lines: acts.linesOn(...lines) }, 'clerk' as Role),
    /** What of an item is on hand in MAIN, by shelf, without what is at zero. */
    async on(item: string, warehouse = 'MAIN') {
      const codes = new Map([...shelves].map(([code, id]) => [id, code]));
      const found = (await room.rows('erp_stock_balance', { item: room.idOf(item), warehouse: room.idOf(warehouse) })).filter(({ on_hand }) => Number(on_hand));
      const sums: Record<string, number> = {};
      for (const { shelf, on_hand } of found) sums[shelf ? codes.get(shelf)! : '–'] = (sums[shelf ? codes.get(shelf)! : '–'] ?? 0) + Number(on_hand);
      return sums;
    },
    /** The row of on hand of an item on a shelf. */
    async rowOn(item: string, shelf: string, warehouse = 'MAIN') {
      const found = await room.rows('erp_stock_balance', { item: room.idOf(item), warehouse: room.idOf(warehouse) });
      return found.find((row) => (row.shelf ?? null) === shelfOf(shelf) && !row.batch)!;
    },
    fillIn: (document: string, what: Filled = 'movement', by: By = 'clerk') => room.call(by, 'POST', `/actions/${FILLED[what][0]}/${FILLED[what][1]}/${document}`, { params: {} }),
    /** The lines of a document: `[item, quantity, batch, shelf]`, in the order of their numbers. */
    async shelfLines(document: string, what: Filled = 'movement') {
      const [object] = FILLED[what];
      const codes = new Map([...shelves].map(([code, id]) => [id, code]));
      return (await room.rows(`${object}_line`, { [object.slice(4)]: document }))
        .sort((a, b) => a.line_number - b.line_number)
        .map(({ item, quantity, batch, shelf }) => [room.codeOf(item), Number(quantity), room.codeOf(batch), shelf ? codes.get(shelf)! : '–']);
    },
    codeOfShelf: (id: string | null | undefined) => (id ? [...shelves].find(([, one]) => one === id)![0] : '–'),
    /** *Move* on an inspection or a hold. */
    moveOn: (object: 'erp_inspection' | 'erp_hold', id: string, to: string, by: By = 'clerk') =>
      room.call(by, 'POST', `/actions/${object}/${object === 'erp_hold' ? 'erp_move_held_goods' : 'erp_move_inspected_goods'}/${id}`, { params: { shelf: shelfOf(to) } }),
    async usually(item: string, shelf: string, by: By = 'clerk') {
      return room.create(by, 'erp_usual_shelf', { item: room.idOf(item), warehouse: room.idOf('MAIN'), shelf: shelfOf(shelf) });
    },
    /** How many of an item are free, by the button *Stock by Warehouse*. */
    async stockIn(item: string, warehouse = 'MAIN') {
      const { stock } = well(await room.call('manager', 'POST', `/actions/erp_item/erp_stock_by_warehouse/${room.idOf(item)}`, { params: {} }));
      return stock.find((row: Row) => row.warehouse === warehouse) as Row;
    },
    well,
  };
  return { ...room, ...acts };
};

const all = <Room extends Awaited<ReturnType<typeof openHeldRoom>> | Awaited<ReturnType<typeof runHeldRoom>>>(room: Room) => {
  const counts = countroom(room);
  const shelfroom = withShelves({ ...room, ...reversing(room) });
  return {
    ...shelfroom,
    counts,
    /** *Hold* on what lies on that shelf. */
    holdOn: async (item: string, shelf: string, quantity: number) => room.press('erp_stock_balance', 'erp_hold_goods', (await shelfroom.rowOn(item, shelf)).id, 'clerk', { quantity, reason: 'material' }),
    /** A count of these goods, posted: `{ A1: 9 }`. Of one shelf when `shelf` names it. Answers what Post says. */
    async counted(item: string, found: Record<string, number>, { shelf, ...others }: Row = {}) {
      const count = await counts.startCount('MAIN', { ...(shelf ? { shelf: shelfroom.shelfOf(shelf) } : {}), ...others });
      for (const [on, counted_quantity] of Object.entries(found)) shelfroom.well(await counts.addLine(count.id, { item: room.idOf(item), counted_quantity, shelf: shelfroom.shelfOf(on) }));
      return { ...count, answer: await counts.postCount(count.id) };
    },
    /** What holds after every example of this part. */
    async allAddsUp() {
      await room.addsUp();
      await room.heldAddsUp();
      await room.ordersAddUp();
    },
  };
};
/** In this process, on an empty database, with orders, inspections and counts. `fresh` is what every example starts with. */
export const openShelfroom = async (...app: Parameters<typeof openHeldRoom>) => {
  const room = all(await openHeldRoom(...app));
  return {
    ...room,
    async fresh() {
      await room.empty();
      await room.shelvesOfMain();
    },
  };
};
export type Shelfroom = Awaited<ReturnType<typeof openShelfroom>>;
/** In the built app on PostgreSQL, for what several people do at once. */
export const runShelfroom = async (...app: Parameters<typeof runHeldRoom>) => all(await runHeldRoom(...app));
