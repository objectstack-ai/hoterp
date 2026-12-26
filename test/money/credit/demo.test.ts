import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import config from '../../../objectstack.config';
import { openOrderroom } from '../../orders/orderroom';
import { credit } from './credit';

/** The credit of the customers of Maple Lane Furniture: src/data/money/credit.ts. What each of them counts with is added up by hand from its orders and bills. */
describe('The demo company', () => {
  const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
  const open = async () => {
    const office = await openOrderroom({ ...config, data: [staff, ...config.data!] } as typeof config);
    return { ...office, ...credit(office) };
  };
  let office: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    vi.stubEnv('OS_LOCALIZATION_CURRENCY', 'USD'); // as in test/mixed/loaded.test.ts
    office = await open();
  });
  afterAll(async () => {
    await office?.close();
    vi.unstubAllEnvs();
  });

  it('has one customer over the limit, one near it and one on hold', async () => {
    const said = Object.fromEntries(Object.entries(await office.limits()).map(([code, { owed, limit, used, on_hold }]) => [code, [owed, limit, used, Boolean(on_hold)]]));
    expect(said).toEqual({
      // Half a bill, 1,396.98; an order to bill, 3,094.00 and 185.64 tax; services to come, 268.00 and 16.08.
      'C-2002': ['4960.70', '4500.00', '110 %', false],
      // Two bills are not paid, 3,726.00; 30 chairs at 129.00 less 12 %, 3,405.60; glue, 294.00. It pays no tax.
      'C-2009': ['7425.60', '8000.00', '92 %', false],
      // A bill, 2,230.20, less a deposit of 500.00; an order partly delivered, 1,012.10 to bill and 1,545.00 to come; one for spring, 2,630.00.
      'C-2007': ['6917.30', '10000.00', '69 %', false],
      // 1,926.60 and 329.00 to come, and 135.34 tax.
      'C-2006': ['2390.94', '5000.00', '47 %', false],
      // A bill of 1,624.00 euros and six chairs at 119.00, at 0.90 euros for a dollar.
      'C-2008': ['2597.78', null, null, true],
    });
  });

  it('has an order that is confirmed once the accounts manager approves it', async () => {
    const [order] = await office.rows('erp_sales_order', { id: 'maple_lane_so_coworking' });
    const confirm = () => office.press('erp_sales_order', 'erp_confirm_sales_order', order.id, 'sales');
    // Six desks at 409.00 and 147.24 tax.
    expect(await confirm()).toMatchObject({ code: 'CREDIT_NOT_ENOUGH', message: expect.stringContaining('7561.94') });
    expect(await office.approve(order as { id: string })).toMatchObject({ ok: true });
    expect(await confirm()).toMatchObject({ ok: true });
  });

  it('keeps goods reserved for the customer on hold', async () => {
    const onHold = (await office.rows('erp_customer', { on_hold: true })).map(({ id }) => id);
    const lines = (await office.rows('erp_sales_order_line', { customer: { $in: onHold } })).filter((line) => Number(line.reserved_quantity) > 0);
    expect(lines.map(({ sales_order, reserved_quantity }) => [sales_order, Number(reserved_quantity)])).toEqual([['maple_lane_so_atelier', 6]]);
  });
});
