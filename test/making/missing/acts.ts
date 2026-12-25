import type { Role } from '../../fixtures/stock-company';
import type { User } from '../../kit/app';
import { requesting } from '../../requests/acts';
import { confirming } from '../../orders/confirming/acts';
import { goods } from '../../orders/goods/acts';
import { orderroom, type Orderroom } from '../../orders/orderroom';
import type { Stockroom } from '../../movements/stockroom';
import type { Floor } from '../reports/floor';
import { openReservingForWork } from '../reserving/acts';

type By = Role | User;

/** The buttons of rule 128, and *Request What Is Missing* on a work order. */
export const makingMissing = (floor: Floor) => {
  const room = { ...floor, ...orderroom(floor as unknown as Stockroom) } as unknown as Orderroom;
  const { press, idOf, codeOf, rows } = floor;
  return {
    asking: requesting({ ...room, ...confirming(room), ...goods(room) } as never),
    /** *Make* on ticked levels, and *Make What Is Missing* on a sales order and on a work order. */
    makeLow: (levels: string[], by: By = 'production') => room.pressTicked('erp_reorder_level', 'erp_make_low_stock', levels, by),
    makeFor: (order: string, by: By = 'production') => press('erp_sales_order', 'erp_make_missing', order, by),
    makeUnder: (order: string, by: By = 'production') => press('erp_work_order', 'erp_make_missing_materials', order, by),
    requestUnder: (order: string, by: By = 'production') => press('erp_work_order', 'erp_request_missing_materials', order, by),
    /** The work orders that no story released so far: product, quantity, into which warehouse, due, and the line each is for. */
    async drafts() {
      const orders = (await rows('erp_work_order')).filter(({ status, first_released_at }) => status === 'draft' && !first_released_at);
      const day = (value: unknown) => (value ? String(value).slice(0, 10) : null);
      return orders.sort((a, b) => (a.order_number < b.order_number ? -1 : 1)).map((order) => ({
        id: order.id as string, number: order.order_number as string,
        makes: [codeOf(order.product), Number(order.quantity), codeOf(order.product_warehouse)],
        due: day(order.due_on), start: day(order.start_on), line: (order.sales_order_line ?? order.work_order_material ?? null) as string | null,
      }));
    },
    setItem: (item: string, values: Record<string, unknown>) => floor.good(floor.call('masterData', 'PATCH', `/data/erp_item/${idOf(item)}`, values)),
  };
};

/** In this process, on an empty database, with the check of reorder levels. */
export const openMakingMissing = async () => {
  process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it
  const shop = await openReservingForWork();
  const { kernel } = shop.stack;
  const forget = (object: string) => kernel.getService<any>('objectql').delete(object, { where: { id: { $ne: null } }, multi: true, context: { isSystem: true } });
  const missing = makingMissing(shop as unknown as Floor);
  return {
    ...shop, ...missing,
    begin: async () => {
      for (const object of ['erp_low_stock_notice', 'erp_reorder_level', 'sys_inbox_message']) await forget(object);
      await shop.begin();
      await missing.setItem('DESK', { preferred_supplier: null });
    },
    /** What the check at the full hour finds: usable, projected, whether that is low, and the suggestion. */
    async checked(...levels: string[]) {
      await kernel.getService<any>('job').trigger('erp_check_reorder_levels');
      const found = [];
      for (const id of levels) {
        const [level] = await shop.rows('erp_reorder_level', { id });
        found.push([Number(level.usable_quantity), Number(level.projected_quantity), Boolean(level.is_low), level.suggested_quantity == null ? null : Number(level.suggested_quantity)]);
      }
      return found;
    },
  };
};
export type MakingMissing = Awaited<ReturnType<typeof openMakingMissing>>;

export const nothing = (message?: unknown) => ({ ok: false, status: 409, code: 'NOTHING_TO_MAKE', ...(message ? { message } : {}) });
