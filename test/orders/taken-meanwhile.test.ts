import { expect, it } from 'vitest';
import type { Ctx } from '../../src/logic/context';
import { takeOwn } from '../../src/logic/orders/order-buttons';

/** An order whose status somebody else changes: `then` has the states it gets, one after each time that its status is asked for in a write. */
const beside = (status: string, then: string[]) => {
  const order = { id: 'one', order_number: 'PO-000041', status };
  const update = async (values: { status: string }, { where }: { where: { status: string } }) => {
    const fits = order.status === where.status;
    order.status = fits ? values.status : (then.shift() ?? order.status);
    return fits ? 1 : 0;
  };
  // Nobody is asked about it.
  return { api: { object: (name: string) => (name === 'sys_approval_request' ? { find: async () => [], findOne: async () => null } : { update, findOne: async () => ({ ...order }) }) } } as unknown as Ctx;
};

it('Confirm goes on when a closed order is reopened between its two looks at it', async () => {
  expect(await takeOwn(beside('closed', ['draft']), 'erp_purchase_order', 'one', [['draft', 'confirmed']])).toMatchObject({ status: 'confirmed', was: 'draft' });
});
it('Close goes on when a draft is confirmed between its two looks at it', async () => {
  expect(await takeOwn(beside('draft', ['draft', 'confirmed']), 'erp_sales_order', 'one', [['confirmed', 'closed'], ['draft', 'closed']])).toMatchObject({ status: 'closed', was: 'draft' });
  expect(await takeOwn(beside('draft', ['confirmed']), 'erp_sales_order', 'one', [['confirmed', 'closed'], ['draft', 'closed']])).toMatchObject({ status: 'closed', was: 'confirmed' });
});
it('an order that stays in another state is refused with it', async () => {
  await expect(takeOwn(beside('closed', []), 'erp_purchase_order', 'one', [['draft', 'confirmed']])).rejects.toMatchObject({ code: 'ORDER_IS_CLOSED', params: { document: 'PO-000041' } });
  await expect(takeOwn(beside('draft', []), 'erp_purchase_order', 'one', [['closed', 'draft']], 'reopen')).rejects.toMatchObject({ code: 'ORDER_IS_DRAFT', reason: 'reopen' });
});
