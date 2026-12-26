import type { Role } from '../fixtures/stock-company';
import type { Answer, User } from '../kit/app';
import type { Shop } from './shop';

type Row = Record<string, any>;
const ORDER = 'erp_purchase_order';
const OPERATION = 'erp_work_order_operation';
/** PostgreSQL answers a date as a `Date`. */
const dayOf = (value: unknown) => (value == null ? null : value instanceof Date ? value.toLocaleDateString('sv') : String(value).slice(0, 10));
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
