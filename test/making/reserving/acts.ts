import type { Stockroom } from '../../movements/stockroom';
import { confirming } from '../../orders/confirming/acts';
import { goods } from '../../orders/goods/acts';
import { orderroom, type Orderroom } from '../../orders/orderroom';
import { reserveAhead } from '../../orders/reserving/settings';
import { shareOut } from '../../orders/reserving/share-out';
import type { Role } from '../../fixtures/stock-company';
import { issueRoom } from '../issues/issues';
import { openFloor, type Floor } from '../reports/floor';
import { BILL_OF_DESK } from '../work-orders/jobs';

type Row = Record<string, any>;

/** What the tests of reserving say on top of the shop floor: issues, and the sales and purchase orders of stage 2 in the same company. */
export const reservingForWork = (floor: Floor) => {
  const room = { ...floor, ...orderroom(floor as unknown as Stockroom) } as unknown as Orderroom;
  const orders = { ...room, ...confirming(room), ...goods(room) };
  return {
    orders,
    /** Reserves at most so many days ahead, or null. */
    ahead: (days: number | null) => reserveAhead(room, days),
    issues: issueRoom(floor),
    /** One number of a line of a sales order. */
    reservedFor: async (line: string) => (await orders.line('sales', line)).reserved,
    /** On hand of an item in a warehouse, less what anybody has reserved there. */
    async free(item: string, warehouse = 'MAIN') {
      const place = { item: floor.idOf(item), warehouse: floor.idOf(warehouse) };
      const sum = (rows: Row[], field: string) => rows.reduce((total, row) => total + Number(row[field] ?? 0), 0);
      const reserved = await Promise.all(['erp_sales_order_line', 'erp_work_order_material'].map(async (object) => sum(await floor.rows(object, place), 'reserved_quantity')));
      return Number((sum(await floor.rows('erp_stock_balance', place), 'on_hand') - reserved[0] - reserved[1]).toFixed(5));
    },
    /** One number of a material of an order, by its item. */
    at: async (order: string, item: string, field = 'reserved') => Number((await floor.material(order, item))[`${field}_quantity`] ?? 0),
    tryReserve: (order: string, by: Role = 'production') => floor.press('erp_work_order', 'erp_reserve_materials', order, by),
    tryFree: (order: string, by: Role = 'production') => floor.press('erp_work_order', 'erp_free_materials', order, by),
    /** Goods leave MAIN with the reason sale, or are refused. */
    sells: (item: string, quantity: number, batch?: string) => floor.move({ type: 'issue', from: 'MAIN', reason: 'sale', lines: [{ item, quantity, ...(batch ? { batch } : {}) }] }),
  };
};

/** In this process, on an empty database. */
export const openReservingForWork = async () => {
  const floor = await openFloor();
  return {
    ...floor, ...reservingForWork(floor),
    shareOut: () => shareOut(floor.stack.kernel),
    begin: async () => {
      await floor.empty();
      await floor.activeBill(BILL_OF_DESK);
    },
  };
};
export type ReservingForWork = Awaited<ReturnType<typeof openReservingForWork>>;
