import type { Role } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { orderroom } from '../orders/orderroom';
import { openStockroom, runStockroom, type Stockroom } from '../movements/stockroom';
import { workOrdersOutOfBalance } from './balance-of-work-orders';

/** A bill as the examples write it: items by code, and an operation of a line by its number. Other fields go to the records as they are. */
export interface BillOf {
  item: string;
  lines: { item: string; quantity: number; unit?: string; waste_percent?: number; how_taken?: 'when_reported' | 'by_hand'; operation?: number; [field: string]: unknown }[];
  operations?: { operation_number: number; name: string; minutes?: number; setup_minutes?: number; reported?: boolean; [field: string]: unknown }[];
  [field: string]: unknown;
}

/** The bill of DESK in docs/stages/04/examples.md. The rates of its work centers are those of the examples of part 4C. */
export const BILL_OF_DESK: BillOf = {
  item: 'DESK',
  makes: 1,
  lines: [
    { item: 'TOP', quantity: 1, how_taken: 'when_reported' },
    { item: 'LEG', quantity: 4, how_taken: 'when_reported' },
    { item: 'SCREW', quantity: 16, waste_percent: 5, how_taken: 'when_reported' },
    { item: 'GLUE', quantity: 0.05, how_taken: 'by_hand' },
  ],
  operations: [
    { operation_number: 10, name: 'Assemble', setup_minutes: 5, minutes: 12, reported: true, work_center: 'BENCH' },
    { operation_number: 20, name: 'Check', setup_minutes: 0, minutes: 3, reported: true, work_center: 'CHECK' },
  ],
};
const WORK_CENTERS = { BENCH: { name: 'Assembly Bench', hourly_rate: 36 }, CHECK: { name: 'Inspection', hourly_rate: 24 } };

/** What a test of stage 4 needs on top of the stockroom: bills and work orders by code, their buttons, and their quantities. */
export const workshop = (room: Stockroom) => {
  const { press, pressTicked } = orderroom(room);
  /** By code, once it is there. The rate is what only somebody who sees costs enters. */
  const workCenter = async (code: string) => {
    const { hourly_rate, ...center } = WORK_CENTERS[code as keyof typeof WORK_CENTERS];
    const [there] = await room.rows('erp_work_center', { code });
    return there?.id ?? (await room.create('production', 'erp_work_center', { code, ...center })).id;
  };
  return {
    press,
    pressTicked,
    workCenter,
    /** Saves a draft bill with its operations and lines. Answers its id, and the ids of the lines and of the operations by number. */
    async draftBill({ item, lines, operations = [], ...others }: BillOf, by: Role | User = 'production') {
      const { id: bill } = await room.create(by, 'erp_bill_of_materials', { item: room.idOf(item), ...others });
      const numbered: Record<number, string> = {};
      for (const { work_center, ...operation } of operations) {
        const place = work_center ? { work_center: await workCenter(String(work_center)) } : {};
        numbered[operation.operation_number] = (await room.create(by, 'erp_bill_of_materials_operation', { bill, ...operation, ...place })).id;
      }
      const saved: string[] = [];
      for (const { item: material, operation, ...line } of lines) {
        const uses = operation === undefined ? {} : { operation: numbered[operation] };
        saved.push((await room.create(by, 'erp_bill_of_materials_line', { bill, item: room.idOf(material), ...line, ...uses })).id);
      }
      return { id: bill as string, lines: saved, operations: numbered };
    },
    /** Saves a draft order. Work orders of the examples take from MAIN and bring into MAIN. Answers its id and its number. */
    async draftWorkOrder({ product, ...others }: { product: string; quantity: number; [field: string]: unknown }, by: Role | User = 'production') {
      const MAIN = room.idOf('MAIN');
      const saved = await room.create(by, 'erp_work_order', { product: room.idOf(product), material_warehouse: MAIN, product_warehouse: MAIN, ...others });
      return { id: saved.id as string, number: saved.order_number as string };
    },
    /** docs/stages/04/design.md, *Words used here*: what holds after every test, whatever was pressed. */
    async workAddsUp() {
      const wrong = await workOrdersOutOfBalance(room.rows);
      if (wrong.length) throw new Error(wrong.join('\n'));
    },
  };
};
export type Workshop = Stockroom & ReturnType<typeof workshop>;

/** In this process, on an empty database. */
export const openWorkshop = async (...app: Parameters<typeof openStockroom>) => {
  const room = await openStockroom(...app);
  return { ...room, ...workshop(room) };
};
/** In the built app on PostgreSQL, for what several people do at once. */
export const runWorkshop = async (...app: Parameters<typeof runStockroom>) => {
  const room = await runStockroom(...app);
  return { ...room, ...workshop(room) };
};
