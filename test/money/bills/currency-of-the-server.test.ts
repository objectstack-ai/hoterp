import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { openOrderroom } from '../../orders/orderroom';
import { accountsOffice } from '../accounts-office';

/** Rule 93 on a server that sets the company's currency by an environment variable. Nobody chooses it in the settings, which are locked then. For the costs this is in test/costs/costing.test.ts. */
describe('A currency that is set by OS_LOCALIZATION_CURRENCY', () => {
  const open = async () => {
    const room = await openOrderroom();
    return { ...room, ...accountsOffice(room), write: (object: string, values: object) => room.stack.kernel.getService<any>('objectql').update(object, values, { context: { isSystem: true } }) };
  };
  let office: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    vi.stubEnv('OS_LOCALIZATION_CURRENCY', 'USD');
    office = await open();
    expect(await office.rows('sys_setting', { namespace: 'localization', key: 'currency' })).toEqual([]);
  });
  afterAll(async () => {
    await office?.close();
    vi.unstubAllEnvs();
  });

  it('is that of an order whose customer has none', async () => {
    await office.write('erp_customer', { id: office.idOf('NORTH'), currency: null });
    try {
      expect((await office.create('sales', 'erp_sales_order', { customer: office.idOf('NORTH') })).currency).toBe('USD');
    } finally {
      await office.write('erp_customer', { id: office.idOf('NORTH'), currency: 'USD' });
    }
  });

  it('is that into which a bill is converted', async () => {
    office.know('Freight', (await office.stack.seed('erp_bill_category', [{ name: 'Freight' }]))[0].id as string);
    const { id } = await office.draftSalesBill({ lines: [{ price: 5 }] });
    expect(await office.press('erp_sales_bill', 'erp_post_sales_bill', id, 'accounts')).toMatchObject({ ok: true });
    // No rate is entered, so in any other currency of the company it would be refused.
    expect(await office.amounts('erp_sales_bill', id)).toMatchObject({ total: 5, company_amount: 5 });
  });
});
