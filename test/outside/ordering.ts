import type { Role } from '../fixtures/stock-company';
import type { Answer, User } from '../kit/app';
import { sentChanges } from '../../src/logic/outside/sending';
import { sender } from './sending/sender';
import { openShop, type Shop } from './shop';

type Row = Record<string, any>;
const ORDER = 'erp_purchase_order';
const OPERATION = 'erp_work_order_operation';
/** PostgreSQL answers a date as a `Date`. */
const dayOf = (value: unknown) => (value == null ? null : String(value instanceof Date ? value.toISOString() : value).slice(0, 10));
const LISTS = {
  'to order': (row: Row) => row.released && Number(row.to_order_quantity) > 0,
  'not needed': (row: Row) => Number(row.not_needed_quantity) > 0,
  'at the supplier': (row: Row) => Number(row.at_supplier_quantity) > 0,
};

/** Purchase orders for outside work as the examples write them, on top of the shop. */
export const ordering = (room: Pick<Shop, 'call' | 'create' | 'good' | 'idOf' | 'press' | 'pressTicked' | 'rows' | 'operation'>) => {
  const line = async (id: string) => (await room.rows('erp_purchase_order_line', { id }))[0]!;
  const button = (name: string) => (id: string, by: Role | User = 'purchasing') => room.press(ORDER, `erp_${name}_purchase_order`, id, by);
  const acts = {
    line,
    /** *Order Outside Work* on operations of work orders, *Coat* unless it says another number. */
    async tryOrder(works: string[], number = 20, by: Role | User = 'purchasing') {
      const ids: string[] = [];
      for (const work of works) ids.push((await room.operation(work, number)).id);
      return room.pressTicked(OPERATION, 'erp_order_outside_work', ids, by);
    },
    /** The same, for the answer: its drafts have an id too, which the dialog does not show. */
    async orderOutside(works: string[], number = 20): Promise<Row & { drafts: Row[] }> {
      const said = await room.good(acts.tryOrder(works, number));
      const drafts: Row[] = [];
      for (const { order } of said.made) drafts.push((await room.rows(ORDER, { order_number: order }))[0]!);
      return { ...said, drafts };
    },
    /** A draft for somebody, with lines as Purchasing enters them: `{ for: [work order, operation number], quantity }`, or an item. */
    async purchase(supplier: string, lines: Row[]): Promise<{ id: string; number: string; lines: string[] }> {
      const { id, order_number } = await room.create('purchasing', ORDER, { supplier: room.idOf(supplier), currency: 'USD' });
      const ids: string[] = [];
      for (const values of lines) ids.push((await room.good(acts.addLine(id, values))).id);
      return { id, number: order_number, lines: ids };
    },
    async addLine(purchase_order: string, { for: whose, item, ...others }: Row): Promise<Answer> {
      const work_order_operation = whose && (await room.operation(whose[0], whose[1] ?? 20)).id;
      const answer = await room.call('purchasing', 'POST', '/data/erp_purchase_order_line', { purchase_order, ...(whose ? { work_order_operation } : {}), ...(item ? { item: room.idOf(item) } : {}), ...others });
      return { ...answer, data: answer.data?.record ?? answer.data };
    },
    editLine: (id: string, values: Row, by: Role | User = 'purchasing') => room.call(by, 'PATCH', `/data/erp_purchase_order_line/${id}`, values),
    deleteLine: (id: string) => room.call('purchasing', 'DELETE', `/data/erp_purchase_order_line/${id}`),
    confirmOrder: button('confirm'),
    reopenOrder: button('reopen'),
    closeOrder: button('close'),
    cancelOrder: button('cancel'),
    copyOrder: button('copy'),
    changeDates: (ids: string[], expected_on: string) => room.pressTicked('erp_purchase_order_line', 'erp_change_purchase_dates', ids, 'purchasing', { expected_on }),
    async confirmedPurchase(supplier: string, lines: Row[]) {
      const order = await acts.purchase(supplier, lines);
      await room.good(acts.confirmOrder(order.id));
      return order;
    },
    /** Of an operation: on order, left to do, to order, not needed. */
    async numbers(work: string, number = 20) {
      const row = await room.operation(work, number);
      return ['on_order_quantity', 'left_to_do_quantity', 'to_order_quantity', 'not_needed_quantity'].map((field) => Number(row[field] ?? 0));
    },
    expectedOn: async (work: string, number = 20) => { const { expected_on } = await room.operation(work, number); return dayOf(expected_on); },
    /** Whether an operation stands on a list of the menu. */
    stands: async (work: string, list: keyof typeof LISTS) => Boolean(LISTS[list](await room.operation(work, 20))),
  };
  return acts;
};

/** In this process, on an empty database. Receiving is card 9: what it would leave is written here beneath the app. */
export const openOrdering = async (...app: Parameters<typeof openShop>) => {
  const room = await openShop(...app);
  const acts = ordering(room);
  const { move } = sender(room);
  /** To read with, for what the app itself works out. */
  const reads = { api: { object: (object: string) => ({ find: ({ where }: Row) => room.rows(object, where) }) } } as unknown as Parameters<typeof sentChanges>[0];
  /** What *sent* is follows the reports too. */
  const ours = async (operation: string, change: (operation: Row) => void) => {
    const { work_order } = (await room.rows(OPERATION, { id: operation }))[0]!;
    await room.leaves(work_order, async (now) => {
      change(now.operations.find(({ id }) => id === operation)!);
      await sentChanges(reads, now as unknown as Parameters<typeof sentChanges>[1]);
    });
  };
  return {
    ...room,
    ...acts,
    /** "12 sent": an issue with pieces alone, or a return where it is below zero. */
    async sent(work: string, pieces: number, number = 20) {
      const { code, message } = await move(work, { at: number, ...(pieces < 0 ? { kind: 'return', pieces: -pieces } : { pieces }) });
      if (code) throw new Error(message);
    },
    /** "Receive 10 + 1" for an order line. Answers what takes it back. */
    async received(id: string, good: number, scrapped = 0) {
      const line = await acts.line(id);
      const order = (await room.rows(ORDER, { id: line.purchase_order }))[0]!;
      const { work_order } = (await room.rows(OPERATION, { id: line.work_order_operation }))[0]!;
      const posted = { status: 'posted', posted_at: new Date().toISOString() };
      const receipt = await room.seed('erp_purchase_receipt', { supplier: order.supplier, warehouse: line.warehouse, ...posted });
      const received = await room.seed('erp_purchase_receipt_line', {
        purchase_receipt: receipt.id, line_number: 1, order_line: id, item: line.item, unit: line.unit, base_unit: line.unit, base_units_per_unit: 1, quantity: good, base_quantity: good, scrapped_quantity: scrapped, ...(scrapped ? { scrap_reason: 'work' } : {}),
      });
      const report = await room.seed('erp_production_report', { work_order, operation: line.work_order_operation, good_quantity: good, scrapped_quantity: scrapped, minutes: 0, receipt_line: received.id, ...posted });
      const moves = async (sign: 1 | -1) => {
        const now = await acts.line(id);
        const delivered_quantity = Number(now.delivered_quantity ?? 0) + sign * (good + (line.scrapped_is_paid ? scrapped : 0));
        const { status, first_confirmed_at } = (await room.rows(ORDER, { id: line.purchase_order }))[0]!;
        const open = status === 'closed' || !first_confirmed_at ? 0 : Math.max(0, Number(now.ordered_quantity) - delivered_quantity);
        await room.write('erp_purchase_order_line', { id, delivered_quantity, open_quantity: open });
        const all = await room.rows('erp_purchase_order_line', { purchase_order: line.purchase_order });
        const gone = all.map((one) => [Number(one.delivered_quantity ?? 0), Number(one.ordered_quantity ?? 0)]);
        await room.write(ORDER, { id: line.purchase_order, delivered: !gone.some(([done]) => done > 0) ? 'nothing' : gone.every(([done, of]) => done >= of) ? 'all' : 'partly' });
        const lines = (await room.rows('erp_purchase_order_line', { work_order_operation: line.work_order_operation })).filter((one) => Number(one.open_quantity) > 0);
        await ours(line.work_order_operation, (operation) => {
          operation.good_quantity = Number(operation.good_quantity ?? 0) + sign * good;
          operation.scrapped_quantity = Number(operation.scrapped_quantity ?? 0) + sign * scrapped;
          operation.on_order_quantity = lines.reduce((sum, one) => sum + Number(one.open_quantity), 0);
          operation.expected_on = lines.flatMap(({ expected_on }) => (expected_on ? [String(expected_on).slice(0, 10)] : [])).sort()[0] ?? null;
        });
      };
      await moves(1);
      return {
        number: receipt.receipt_number as string,
        async back() {
          for (const [object, document] of [['erp_purchase_receipt', receipt], ['erp_production_report', report]] as const) await room.write(object, { id: document.id, status: 'reversed' });
          await moves(-1);
        },
      };
    },
  };
};
export type Ordering = Awaited<ReturnType<typeof openOrdering>>;
