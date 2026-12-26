import assert from 'node:assert/strict';
import type { Role } from '../../fixtures/stock-company';
import type { User } from '../../kit/app';
import type { Stop } from '../../oracle/making';
import { confirming } from '../../orders/confirming/acts';
import { goods } from '../../orders/goods/acts';
import { orderroom, type Orderroom } from '../../orders/orderroom';
import { returning } from '../../orders/returns/acts';
import { issueRoom, type IssueLineOf } from '../issues/issues';
import { openFloor } from '../reports/floor';

/** `[level, order, item, batch, used, made]`, an empty cell as null, and then what waits and what is held, when there is any. */
export type Row = [level: string, order: string, item: string, batch: string | null, used: string | null, made: string | null, waiting?: string | null, held?: string | null];
export interface Moved { date: string; party: string | null; item: string; batch: string; quantity: string; document: string }
export interface Went { orders: Row[]; sold: Moved[]; samples?: Moved[] }
export interface Came { orders: Row[]; received: Record<string, Moved[]> }

/** Work orders, issues, reports, sales orders with their goods, and the two lists of a batch. */
export const openTrail = async () => {
  const floor = await openFloor();
  // The floor drafts work orders under the name by which the stockroom drafts movements. What is used of the room here does neither.
  const room = floor as unknown as Orderroom;
  const orders = orderroom(room);
  const { moved: movedGoods, ...trade } = goods({ ...room, ...orders });
  const { reverse: reverseIssue, post: postIssue, issue: _, ...issues } = issueRoom(floor);
  const press = (action: string, batch: string, by: Role | User) => floor.press('erp_batch', action, floor.idOf(batch), by);
  const answer = async <T extends Went | Came>(action: string, batch: string): Promise<T> => {
    const { ok, message, data } = await press(action, batch, 'production');
    assert.ok(ok, message);
    const { orders: rows, ...rest } = data.result ?? data;
    return { ...rest, orders: rows.map(({ level, order, item, batch, used, made, waiting, held }: Record<string, string | null>) => [level, order, item, batch, used, made, ...(waiting || held ? [waiting, held] : [])]) } as T;
  };
  return {
    ...floor, ...orders, ...confirming({ ...room, ...orders }), ...trade, movedGoods, ...returning({ ...floor, ...trade }), ...issues, reverseIssue, postIssue,
    tryWhere: (batch: string, by: Role | User) => press('erp_where_did_it_go', batch, by),
    tryWhat: (batch: string, by: Role | User) => press('erp_what_is_in_it', batch, by),
    where: (batch: string) => answer<Went>('erp_where_did_it_go', batch),
    what: (batch: string) => answer<Came>('erp_what_is_in_it', batch),
    /** An order without a bill, from materials that are handed out unless the example says otherwise. */
    without: (product: string, quantity: number, lines: { item: string; base_quantity: number; how_taken?: 'by_hand' | 'when_reported' }[], others: { reserve_stock?: 'by_hand' } = {}) =>
      floor.released(product, quantity, { ...others, bill: null, lines: lines.map((line) => ({ how_taken: 'by_hand', ...line })) }),
    /** "5 PANEL of A, 3 of B and 16 LEG are issued". */
    hands: (order: string, ...lines: [item: string, quantity: number, batch?: string][]) => issues.issued(order, linesOf(lines)),
    back: (order: string, ...lines: [item: string, quantity: number, batch?: string][]) => issues.returned(order, linesOf(lines)),
    /** Reports of the last operation, into a batch. Answers the id of the report. */
    makes: async (order: string, quantity: number, batch_number?: string): Promise<string> => {
      const { id } = await floor.did(order, 10, quantity, 0, batch_number ? { batch_number } : {});
      await Promise.all(['PANEL', 'PAINT'].map((item) => floor.batchesOf(item)));
      return id;
    },
  };
};
export type Trail = Awaited<ReturnType<typeof openTrail>>;
const linesOf = (lines: [string, number, string?][]): IssueLineOf[] => lines.map(([item, quantity, batch]) => ({ item, quantity, ...(batch ? { batch } : {}) }));

/** The orders of the second calculation as the table has them: a row for each item and batch, with what was used and what was made of it. */
export const rowsOf = (orders: Stop[], numberOf: (order: string) => string): Row[] =>
  orders.flatMap(({ level, order, used, made }) => {
    const rows = new Map<string, Row>();
    for (const [column, amounts] of [[4, used], [5, made]] as const)
      for (const { item, batch, quantity } of amounts) {
        const key = `${item} ${batch ?? ''}`;
        rows.set(key, rows.get(key) ?? [String(level), numberOf(order), item, batch, null, null]);
        rows.get(key)![column] = quantity;
      }
    return [...rows].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, row]) => row);
  });
