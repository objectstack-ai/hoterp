import { countroom } from '../../counts/countroom';
import type { Role } from '../../fixtures/stock-company';
import { User, type Answer } from '../../kit/app';
import { confirming } from '../confirming/acts';
import { goods, openGoods } from '../goods/acts';
import { runOrderroom } from '../orderroom';
import { reserveAhead } from './settings';
import { shareOut } from './share-out';

type Room = Awaited<ReturnType<typeof runOrderroom>> & ReturnType<typeof confirming> & Omit<ReturnType<typeof goods>, 'moved'>;

/** What the tests of sharing out and of *Reserved Beyond Stock* say on top of the room of receipts and deliveries. */
export const reserving = (room: Omit<Room, 'app' | 'users'>) => ({
  /** How much is reserved for the first line of each of these orders. */
  reserved: (...orders: { line: string }[]) => Promise.all(orders.map(async ({ line }) => (await room.line('sales', line)).reserved)),
  /** A confirmed order of DESK, promised for a day. */
  promised: (quantity: number, promised_on: string | null, others: Record<string, unknown> = {}) =>
    room.sold(quantity, { lines: [{ item: 'DESK', quantity, ...(promised_on ? { promised_on } : {}) }], ...others }),
  /** Reserves at most so many days ahead, or null. */
  ahead: (days: number | null) => reserveAhead(room, days),
  /** Presses *Reserved Beyond Stock* on the list *Reserved*, or on an item. */
  pressBeyond: (item?: string, by: Role | User = 'sales') => item
    ? room.press('erp_item', 'erp_item_reserved_beyond_stock', room.idOf(item), by)
    : room.call(by, 'POST', '/actions/erp_sales_order_line/erp_reserved_beyond_stock', { params: {} }),
});

/** In this process, on an empty database. */
export const openReserving = async () => {
  const room = await openGoods();
  const counts = countroom(room);
  /** A count finds so many DESK in MAIN and is posted. */
  const counted = async (quantity: number) => {
    const count = await counts.startCount();
    await counts.add(count.id, 'DESK', quantity);
    const answer = await counts.postCount(count.id);
    if (!answer.ok) throw new Error(`${answer.code} ${answer.message}`);
  };
  const acts = reserving(room);
  return {
    ...room, ...acts, counted,
    shareOut: (small?: boolean) => shareOut(room.stack.kernel, small),
    /** The list, as somebody reads it. */
    beyond: async (item?: string) => (await acts.pressBeyond(item)).data?.beyond,
  };
};
export type Reservingroom = Awaited<ReturnType<typeof openReserving>>;

/** In the built app on PostgreSQL, for what several people do at once. There the job is a button: see `objectstack.config.ts`. */
export const runReserving = async () => {
  const room = await runOrderroom('test/orders/reserving/objectstack.config.ts');
  const { moved, ...acts } = goods(room);
  const { email, password } = room.users.sales;
  return {
    ...room, ...confirming(room), ...acts, ...reserving({ ...room, ...confirming(room), ...acts }), movedGoods: moved,
    /** Runs the job once, on the first server unless another is given. */
    shareOut: (by: User = room.users.sales): Promise<Answer> => by.action('erp_sales_order', 'test_share_out', {}),
    /** Somebody who may run it on one more server that works on the same database. */
    async onAnotherServer() {
      const origin = await room.app.startAnother('test/orders/reserving/objectstack.config.ts');
      const answer = await new User(origin, email, password).call('POST', '/auth/sign-in/email', { email, password });
      return new User(origin, email, password, answer.data.token);
    },
  };
};
