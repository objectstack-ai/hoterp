import assert from 'node:assert/strict';
import { UNITS, type Role } from '../fixtures/stock-company';
import type { Answer, User } from '../kit/app';
import { openFloor } from '../making/reports/floor';
import { runWorkshop, type Workshop } from '../making/workshop';

type Row = Record<string, any>;

/** The items of docs/stages/05/examples.md, *Part 5B*. */
const goods = { base_unit: UNITS.piece, decimals: 0, batch_tracked: false };
const ITEMS: Record<string, Row> = {
  FRAME: { name: 'Frame', ...goods },
  TUBE: { name: 'Tube', ...goods },
  HANGER: { name: 'Hanger', ...goods },
  DRAWER: { name: 'Drawer', ...goods, batch_tracked: true },
  COATING: { name: 'Powder Coating', kind: 'service', ...goods },
  'DRAWER WORK': { name: 'Drawer Work', kind: 'service', ...goods },
};
const BRIGHT = 'Bright Coating';
const OAK = 'Oak Works';
/** Suppliers with the service each of them sells and its price. */
const SUPPLIERS: Record<string, [service: string, price: number]> = { [BRIGHT]: ['COATING', 6], [OAK]: ['DRAWER WORK', 9] };
const CENTERS: Record<string, string> = { COATER: BRIGHT, JOINER: OAK };

/** What a test of outside work needs on top of the workshop: the items, suppliers, work centers, bills and the usual order of part 5B. */
export const shop = (room: Pick<Workshop, 'call' | 'create' | 'draftWorkOrder' | 'idOf' | 'know' | 'press' | 'receive' | 'rows'>) => {
  const good = async (answer: Promise<Answer>) => {
    const { ok, code, message, data } = await answer;
    assert.ok(ok, `${code} ${message}`);
    return data?.result ?? data;
  };
  const operation = async (work_order: string, operation_number: number) => (await room.rows('erp_work_order_operation', { work_order, operation_number }))[0]!;
  const outside = {
    good,
    operation,
    /** The items stay from one test to the next. Suppliers and work centers are emptied with the documents, so each test starts with this. */
    async prepare() {
      const there = new Set((await room.rows('erp_item')).map(({ code }) => code));
      for (const [code, item] of Object.entries(ITEMS)) if (!there.has(code)) room.know(code, (await room.create('masterData', 'erp_item', { code, ...item })).id);
      for (const [name, [service, price]] of Object.entries(SUPPLIERS)) {
        const { id: supplier } = await room.create('masterData', 'erp_supplier', { code: name.toUpperCase(), name, currency: 'USD' });
        room.know(name, supplier);
        await room.create('purchasing', 'erp_supplier_item', { supplier, item: room.idOf(service), price, currency: 'USD', unit: UNITS.piece });
      }
      for (const [code, supplier] of Object.entries(CENTERS))
        room.know(code, (await room.create('production', 'erp_work_center', { code, name: `At ${supplier}`, supplier: room.idOf(supplier) })).id);
    },
    /** A draft bill of FRAME. `coat` is what an example has otherwise about *Coat*. */
    frameBill: (coat: Row = {}) => outside.bill('FRAME', [
      { operation_number: 10, name: 'Weld', reported: true },
      { operation_number: 20, name: 'Coat', service: room.idOf('COATING'), work_center: room.idOf('COATER'), ...coat },
      { operation_number: 30, name: 'Pack', reported: true },
    ], [['TUBE', 3, 'when_reported', 10], ['HANGER', 2, 'by_hand', 20]]),
    drawerBill: () => outside.bill('DRAWER', [{ operation_number: 10, name: 'Make', service: room.idOf('DRAWER WORK'), work_center: room.idOf('JOINER') }], [['BOARD', 1, 'by_hand', 10]]),
    async bill(item: string, operations: Row[], lines: [item: string, quantity: number, how_taken: string, operation: number][]) {
      const { id: bill } = await room.create('production', 'erp_bill_of_materials', { item: room.idOf(item) });
      const ids: Record<number, string> = {};
      for (const one of operations) ids[one.operation_number] = (await room.create('production', 'erp_bill_of_materials_operation', { bill, ...one })).id;
      for (const [material, quantity, how_taken, at] of lines)
        await room.create('production', 'erp_bill_of_materials_line', { bill, item: room.idOf(material), quantity, how_taken, operation: ids[at] });
      return { id: bill as string, operations: ids };
    },
    activate: (bill: string) => room.press('erp_bill_of_materials', 'erp_activate_bill', bill, 'production'),
    release: (order: string) => room.press('erp_work_order', 'erp_release_work_order', order, 'production'),
    reopen: (order: string) => room.press('erp_work_order', 'erp_reopen_work_order', order, 'production'),
    copy: (order: string) => room.press('erp_work_order', 'erp_copy_work_order', order, 'production'),
    /** Changes an operation of a work order. */
    change: async (order: string, number: number, values: Row, by: Role | User = 'production') =>
      room.call(by, 'PATCH', `/data/erp_work_order_operation/${(await operation(order, number)).id}`, values),
    report: async (order: string, number: number, good_quantity: number, others: Row = {}, by: Role | User = 'shopFloor') =>
      room.press('erp_work_order_operation', 'erp_report_operation', (await operation(order, number)).id, by, { good_quantity, ...others }),
    /** 200 TUBE and 50 HANGER in MAIN, and a bill of FRAME in force. */
    async ready() {
      await outside.prepare();
      await good(outside.activate((await outside.frameBill()).id));
      await room.receive('MAIN', [{ item: 'TUBE', quantity: 200 }, { item: 'HANGER', quantity: 50 }]);
    },
    /** "The usual order": released, for 20 FRAME, and Weld has reported 12. Behind `ready`. */
    async usualOrder(quantity = 20, welded = 12) {
      const order = await room.draftWorkOrder({ product: 'FRAME', quantity });
      await good(outside.release(order.id));
      if (welded) await good(outside.report(order.id, 10, welded));
      return order;
    },
  };
  return outside;
};

/** In this process, on an empty database, with everything that tests of reports have. */
export const openShop = async (...app: Parameters<typeof openFloor>) => {
  const room = await openFloor(...app);
  const outside = shop(room);
  /** A receipt line and its report name each other, so neither can be deleted first. */
  const empty = async () => {
    const engine = room.stack.kernel.getService<any>('objectql');
    for (const { id, receipt_line } of await room.rows('erp_production_report')) if (receipt_line) await engine.update('erp_production_report', { id, receipt_line: null }, { context: { isSystem: true } });
    for (const { id } of await room.rows('erp_purchase_receipt_line')) await engine.update('erp_purchase_receipt_line', { id, production_report: null }, { context: { isSystem: true } });
    await room.empty();
  };
  return { ...room, ...outside, empty };
};
export type Shop = Awaited<ReturnType<typeof openShop>>;
/** In the built app on PostgreSQL, for what several people do at once. */
export const runShop = async (...app: Parameters<typeof runWorkshop>) => {
  const room = await runWorkshop(...app);
  return { ...room, ...shop(room) };
};

export const refused = (code: string, message?: unknown) => ({ ok: false, code, ...(message ? { message } : {}) });
