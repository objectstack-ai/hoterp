import assert from 'node:assert/strict';
import type { Role } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import type { Stockroom } from '../movements/stockroom';

/** What a test needs on top of the stockroom to say "count 97 DESK in MAIN": a clerk counts and a manager posts, unless named. */
export const countroom = <Room extends Stockroom>(room: Room) => {
  const linesOf = (count: string) => room.rows('erp_stock_count_line', { stocktake: count });
  /** The line of an item by its code, or of a batch by its number. */
  const lineOf = async (count: string, code: string) => {
    const id = room.idOf(code);
    return (await linesOf(count)).find((line) => (line.batch ?? line.item) === id) ?? assert.fail(`${code} is not on the count`);
  };
  const editLine = (line: string, values: Record<string, unknown>, by: Role | User = 'clerk') =>
    room.call(by, 'PATCH', `/data/erp_stock_count_line/${line}`, values);
  return {
    ...room,
    linesOf,
    lineOf,
    editLine,
    async startCount(warehouse = 'MAIN', values: Record<string, unknown> = {}, by: Role | User = 'clerk') {
      const { id, count_number } = await room.create(by, 'erp_stock_count', { warehouse: room.idOf(warehouse), ...values });
      return { id: id as string, number: count_number as string };
    },
    change: (count: string, values: Record<string, unknown>, by: Role | User = 'clerk') => room.call(by, 'PATCH', `/data/erp_stock_count/${count}`, values),
    load: (count: string, by: Role | User = 'clerk') => room.call(by, 'POST', `/actions/erp_stock_count/erp_load_stock/${count}`, { params: {} }),
    /** Starts a count and loads the stock into it. */
    async loaded(warehouse = 'MAIN', values: Record<string, unknown> = {}) {
      const count = await this.startCount(warehouse, values);
      const answer = await this.load(count.id);
      assert.ok(answer.ok, answer.message);
      return count;
    },
    addLine: (count: string, values: Record<string, unknown>, by: Role | User = 'clerk') =>
      room.call(by, 'POST', '/data/erp_stock_count_line', { stocktake: count, ...values }),
    /** Enters what was counted of an item, or of a batch, on the line that is there. `null` empties it. */
    async enter(count: string, code: string, counted_quantity: number | null, by: Role | User = 'clerk') {
      const answer = await editLine((await lineOf(count, code)).id, { counted_quantity }, by);
      assert.ok(answer.ok, answer.message);
    },
    /** The same, on a line added by hand. */
    async add(count: string, item: string, counted_quantity: number, batch?: string) {
      const line = { item: room.idOf(item), counted_quantity, ...(batch ? { batch: room.idOf(batch) } : {}) };
      const answer = await this.addLine(count, line);
      assert.ok(answer.ok, answer.message);
    },
    postCount: (count: string, by: Role | User = 'manager') => room.call(by, 'POST', `/actions/erp_stock_count/erp_post_count/${count}`, { params: {} }),
    workOut: (count: string, by: Role | User = 'manager') =>
      room.call(by, 'POST', `/actions/erp_stock_count/erp_work_out_differences/${count}`, { params: {} }),
    /** What the system held and the difference, by item or batch, as someone reads them. Lines without a number are left out. */
    async differences(count: string, by: Role | User = 'manager') {
      const answer = await room.call(by, 'POST', '/data/erp_stock_count_line/query', { where: { stocktake: count }, limit: 500 });
      assert.ok(answer.ok, answer.message);
      const seen = (answer.data.records as Record<string, any>[]).filter((line) => line.system_quantity != null || line.difference != null);
      return Object.fromEntries(seen.map((line) =>
        [room.codeOf(line.batch?.id ?? line.batch ?? line.item?.id ?? line.item), [Number(line.system_quantity), Number(line.difference)]]));
    },
    statusOf: async (count: string) => (await room.rows('erp_stock_count', { id: count }))[0]?.status,
    /** What the count itself wrote into the ledger, by item or batch. */
    async corrections(count: string) {
      const rows = (await room.ledger()).filter((row) => row.source_record === count);
      return Object.fromEntries(rows.map((row) => [row.batch ?? row.item, row.quantity]));
    },
  };
};
export type Countroom = ReturnType<typeof countroom>;
