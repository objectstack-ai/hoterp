import assert from 'node:assert/strict';
import type { Role } from '../../fixtures/stock-company';
import { orderroom, type Orderroom } from '../../orders/orderroom';
import type { Stockroom } from '../../movements/stockroom';
import { confirming } from '../../orders/confirming/acts';
import { issueRoom } from '../issues/issues';
import { BILL_OF_DESK } from '../workshop';
import { openFloor } from '../reports/floor';

type Row = Record<string, any>;

/** Everything that the screens of production show: work orders with reports and issues, sales orders that reserve, and the two lists of materials. */
export const openPlanning = async () => {
  const floor = await openFloor();
  const room = floor as unknown as Stockroom;
  const sales = confirming({ ...room, ...orderroom(room) } as Orderroom);
  const issues = issueRoom(floor);
  /** A row of a list as an example writes it: LEG 40 30 10 MAIN. */
  const inWords = ({ item, needed, there, short, warehouse, orders }: Row) => [item, needed, there, short, warehouse, ...(orders ?? [])].join(' ');
  const materials = async (answer: Promise<{ ok: boolean; message?: string; data?: any }>): Promise<string[]> => {
    const { ok, message, data } = await answer;
    assert.ok(ok, message);
    return data.materials.map(inWords);
  };
  return {
    ...floor,
    issues,
    /** An order of NORTH that has reserved this much of an item in MAIN. */
    reservedFor: (item: string, quantity: number) => sales.confirmed('sales', { with: 'NORTH', lines: [{ item, quantity }] }),
    freed: (order: { id: string }) => sales.did('sales', 'release', order, {}, 'manager'),
    /** Material, still needed, there for it, short, warehouse. */
    check: (order: string, by: Role = 'shopFloor') => materials(floor.press('erp_work_order', 'erp_check_materials', order, by)),
    /** The same, and the orders that need it. */
    short: (by: Role = 'purchasing') => materials(floor.call(by, 'POST', '/actions/erp_work_order/erp_short_materials', { params: {} })),
    start: async () => {
      await floor.empty();
      await floor.activeBill(BILL_OF_DESK);
    },
    startWork: floor.start,
  };
};
export type Planning = Awaited<ReturnType<typeof openPlanning>>;
