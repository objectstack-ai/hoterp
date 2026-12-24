import assert from 'node:assert/strict';
import type { Role } from '../../fixtures/stock-company';
import type { User } from '../../kit/app';
import { openGoods, runGoods, type Goodsroom, type Saved } from '../goods/acts';

type Side = 'sales' | 'purchase';
/** What goes back of a document as the examples write it. A line that is not named stays where it is. */
export interface Back {
  /** `of` is the line of the original. Everything that is left, unless a quantity is named. */
  lines?: { of: string; quantity?: number; unit?: string; replacement?: boolean }[];
  /** The original's warehouse unless the example says otherwise. */
  warehouse?: string;
  date?: string;
}
const SIDES = {
  sales: { object: 'erp_delivery', field: 'delivery', date: 'delivery_date', number: 'delivery_number', button: 'erp_return_delivery' },
  purchase: { object: 'erp_purchase_receipt', field: 'purchase_receipt', date: 'receipt_date', number: 'receipt_number', button: 'erp_return_receipt' },
} as const;

/** What the tests of returns say on top of the room of receipts and deliveries. */
export const returning = (room: Pick<Goodsroom, 'press' | 'call' | 'rows' | 'idOf' | 'postGoods'>) => {
  const well = (answer: { ok: boolean; status: number; code?: string; message?: string }, what: string) => {
    if (!answer.ok) assert.fail(`${what}: ${answer.status} ${answer.code} ${answer.message}`);
  };
  const acts = {
    pressReturn: (side: Side, { id }: { id: string }, by: Role | User = 'clerk', params: Record<string, unknown> = {}) => room.press(SIDES[side].object, SIDES[side].button, id, by, params),
    /** Presses Return and changes the draft until it is what the example has, as a person does it. */
    async draftReturn(side: Side, original: { id: string }, { lines, warehouse, date }: Back = {}, by: Role | User = 'clerk'): Promise<Saved> {
      const { object, field, date: dated, number } = SIDES[side];
      const made = await acts.pressReturn(side, original, by);
      well(made, 'return');
      const { id } = made.data;
      if (warehouse || date) well(await room.call(by, 'PATCH', `/data/${object}/${id}`, { ...(warehouse ? { warehouse: room.idOf(warehouse) } : {}), ...(date ? { [dated]: date } : {}) }), 'edit');
      const drafted = (await room.rows(`${object}_line`, { [field]: id })).sort((a, b) => a.line_number - b.line_number);
      const kept: string[] = [];
      for (const line of drafted) {
        const wanted = lines ? lines.find(({ of }) => of === line.returned_line) : { of: line.returned_line };
        if (!wanted) {
          well(await room.call(by, 'DELETE', `/data/${object}_line/${line.id}`), 'delete');
          continue;
        }
        const { of: _, replacement, ...values } = wanted as NonNullable<Back['lines']>[number];
        const changes = { ...values, ...(replacement ? { replacement_wanted: true } : {}) };
        if (Object.keys(changes).length) well(await room.call(by, 'PATCH', `/data/${object}_line/${line.id}`, changes), 'edit');
        kept.push(line.id);
      }
      return { id, number: made.data[number], lines: kept };
    },
    /** Makes a return and posts it. Answers what Post answered. */
    triedBack: async (side: Side, original: { id: string }, back: Back = {}, by: Role | User = 'clerk') =>
      room.postGoods(side, await acts.draftReturn(side, original, back, by), by),
    /** The same, and fails the test when it is refused. Answers the return. */
    async cameBack(side: Side, original: { id: string }, back: Back = {}, by: Role | User = 'clerk') {
      const saved = await acts.draftReturn(side, original, back, by);
      well(await room.postGoods(side, saved, by), 'post');
      return saved;
    },
    /** One line of a document with one line: how much of it, and whether others are wanted. */
    some: (document: Saved, quantity: number, replacement = false): Back => ({ lines: [{ of: document.lines[0], quantity, replacement }] }),
  };
  return acts;
};

/** In this process, on an empty database. */
export const openReturns = async () => {
  const room = await openGoods();
  return { ...room, ...returning(room) };
};
export type Returnsroom = Awaited<ReturnType<typeof openReturns>>;

/** In the built app on PostgreSQL, for what several people do at once. */
export const runReturns = async () => {
  const room = await runGoods();
  return { ...room, ...returning(room) };
};
