import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openOrderroom } from '../orderroom';

/** What an order takes from its customer or supplier when it is saved: the currency and the delivery address. */
let room: Awaited<ReturnType<typeof openOrderroom>>;
beforeAll(async () => {
  room = await openOrderroom();
});
afterAll(() => room?.close());
beforeEach(() => room.empty());

const MILL_ROAD = { street: '1 Mill Road', city: 'Millbrook', state: 'VT', postalCode: '05999', country: 'United States', countryCode: 'US' };
const customer = async (code: string, values: Record<string, unknown> = {}) => {
  const { id } = await room.create('masterData', 'erp_customer', { code, name: `${code} Ltd`, currency: 'USD', ...values });
  room.know(code, id);
  return id as string;
};
const addressOf = async (of: string, name: string, values: Record<string, unknown> = {}) =>
  (await room.create('masterData', 'erp_customer_address', { customer: room.idOf(of), name, address: { street: `${name} 9`, city: 'Lyon' }, ...values })).id as string;
/** A new order by whoever sells, with only what is said here. */
const order = async (values: Record<string, unknown>) => room.create('sales', 'erp_sales_order', values);
const change = async (id: string, values: Record<string, unknown>) => {
  expect(await room.call('sales', 'PATCH', `/data/erp_sales_order/${id}`, values)).toMatchObject({ ok: true });
  const [{ delivery_address, customer_address, currency }] = await room.rows('erp_sales_order', { id });
  return { delivery_address: delivery_address ?? null, customer_address: customer_address ?? null, currency };
};

describe('The currency of an order', () => {
  const setting = async (value: string | null) => {
    const engine = room.stack.kernel.getService<any>('objectql');
    await engine.delete('sys_setting', { where: { namespace: 'localization', key: 'currency' }, multi: true, context: { isSystem: true } });
    if (value) {
      const [{ organization_id }] = await room.rows('erp_warehouse');
      await room.stack.seed('sys_setting', [{ namespace: 'localization', key: 'currency', scope: 'tenant', value, organization_id }]);
    }
  };

  it('is that of the customer or supplier, unless one is entered', async () => {
    const EAST = await customer('EAST', { currency: 'EUR' });
    expect((await order({ customer: EAST })).currency).toBe('EUR');
    expect((await order({ customer: EAST, currency: 'JPY' })).currency).toBe('JPY');
    const { id: supplier } = await room.create('masterData', 'erp_supplier', { code: 'FAR', name: 'Far', currency: 'KWD' });
    expect((await room.create('purchasing', 'erp_purchase_order', { supplier })).currency).toBe('KWD');
  });

  it("is the organization's when they have none, and an order without any is refused", async () => {
    const WEST = await customer('WEST', { currency: null });
    try {
      await setting('CHF');
      expect((await order({ customer: WEST })).currency).toBe('CHF');
    } finally {
      await setting(null);
    }
    expect(await room.call('sales', 'POST', '/data/erp_sales_order', { customer: WEST })).toMatchObject({
      ok: false, status: 400, message: 'Enter a currency. WEST has none, and no default currency is set for the company.',
    });
  });

  it('is never that of another organization: an order without any is refused then too', async () => {
    const WEST = await customer('WEST', { currency: null });
    const [other] = await room.stack.seed('sys_organization', [{ name: 'Elsewhere', slug: 'elsewhere' }]);
    try {
      await setting(null);
      await room.stack.seed('sys_setting', [{ namespace: 'localization', key: 'currency', scope: 'tenant', value: 'CHF', organization_id: other.id }]);
      expect(await room.call('sales', 'POST', '/data/erp_sales_order', { customer: WEST })).toMatchObject({
        ok: false, status: 400, message: 'Enter a currency. WEST has none, and no default currency is set for the company.',
      });
    } finally {
      await setting(null);
      await room.stack.kernel.getService<any>('objectql').delete('sys_organization', { where: { id: other.id }, context: { isSystem: true } });
    }
  });

  it('comes back when it is emptied, may change while there are no lines, and stays with the customer changed', async () => {
    const EAST = await customer('EAST', { currency: 'EUR' });
    const { id } = await order({ customer: room.idOf('NORTH'), currency: 'JPY' });
    expect((await change(id, { currency: null })).currency).toBe('USD');
    expect((await change(id, { currency: 'KWD' })).currency).toBe('KWD');
    expect((await change(id, { customer: EAST })).currency).toBe('KWD');
  });

  it('cannot change once there are lines (design, Orders)', async () => {
    const { id } = await room.draftOrder('sales', { with: 'NORTH', currency: 'EUR', lines: [{ item: 'DESK', quantity: 1 }] });
    // Emptied, it would become the USD of the customer.
    for (const currency of ['JPY', null]) expect(await room.call('sales', 'PATCH', `/data/erp_sales_order/${id}`, { currency }), `${currency}`).toMatchObject({ ok: false });
    expect((await room.rows('erp_sales_order', { id }))[0].currency).toBe('EUR');
  });
});

describe('The delivery address of a sales order', () => {
  const EAST = "EAST Ltd\n1 Mill Road\nMillbrook, VT 05999\nUnited States\nAda King\n+15550100";

  it("is the customer's own, with who to ask for", async () => {
    const id = await customer('EAST', { delivery_address: MILL_ROAD, contact_person: 'Ada King', phone: '+15550100' });
    expect((await order({ customer: id })).delivery_address).toBe(EAST);
    expect((await order({ customer: id, delivery_address: 'Dock 9' })).delivery_address).toBe('Dock 9');
    expect((await order({ customer: room.idOf('NORTH') })).delivery_address ?? null).toBeNull(); // it has no address
  });

  it('is the billing address of a customer without another', async () => {
    const id = await customer('BILL', { billing_address: { street: '5 Hill Street', city: 'Lyon', country: 'France' } });
    expect((await order({ customer: id })).delivery_address).toBe('BILL Ltd\n5 Hill Street\nLyon\nFrance');
  });

  it('is filled by a save that changes nothing else, once the customer has one', async () => {
    const late = await customer('LATE', {});
    const { id, delivery_address } = await order({ customer: late });
    expect(delivery_address ?? null).toBeNull();
    expect(await room.call('masterData', 'PATCH', `/data/erp_customer/${late}`, { delivery_address: { street: '9 New Street', city: 'Lyon' } })).toMatchObject({ ok: true });
    expect(await change(id, { customer: late, delivery_address: null, note: null })).toMatchObject({ delivery_address: 'LATE Ltd\n9 New Street\nLyon' });
  });

  it('is that of Deliver To, and is filled again when Deliver To or the customer changes', async () => {
    const east = await customer('EAST', { delivery_address: MILL_ROAD, contact_person: 'Ada King', phone: '+15550100' });
    const shop = await addressOf('EAST', 'Shop', { contact_person: 'Bo' });
    const site = await addressOf('EAST', 'Site');
    const { id, delivery_address } = await order({ customer: east, customer_address: shop });
    expect(delivery_address).toBe('Shop\nShop 9\nLyon\nBo');
    expect(await change(id, { customer_address: site })).toMatchObject({ delivery_address: 'Site\nSite 9\nLyon', customer_address: site });
    // As a form does that sends every field: the old text is not a new one.
    expect(await change(id, { customer: east, customer_address: shop, delivery_address: 'Site\nSite 9\nLyon' })).toMatchObject({ delivery_address: 'Shop\nShop 9\nLyon\nBo' });
    expect(await change(id, { customer_address: site, delivery_address: 'Back door' })).toMatchObject({ delivery_address: 'Back door' });
    expect(await change(id, { note: 'Ring twice' })).toMatchObject({ delivery_address: 'Back door', customer_address: site });
    expect(await change(id, { customer_address: null })).toMatchObject({ delivery_address: EAST });
    // Another customer: Deliver To goes.
    await change(id, { customer_address: shop });
    expect(await change(id, { customer: room.idOf('NORTH') })).toMatchObject({ delivery_address: null, customer_address: null });
  });

  it('takes an address of the new customer when both are changed, and none of another', async () => {
    await customer('EAST');
    const west = await customer('WEST');
    const [eastern, western] = [await addressOf('EAST', 'Shop'), await addressOf('WEST', 'Barn')];
    const { id } = await order({ customer: room.idOf('EAST'), customer_address: eastern });
    const refused = { ok: false, status: 400, message: expect.stringMatching(/^(Shop is not an address of WEST|Barn is not an address of EAST)\. Choose one of theirs under Deliver To/) };
    expect(await room.call('sales', 'POST', '/data/erp_sales_order', { customer: west, customer_address: eastern })).toMatchObject(refused);
    expect(await room.call('sales', 'PATCH', `/data/erp_sales_order/${id}`, { customer_address: western })).toMatchObject(refused);
    expect(await change(id, { customer: west, customer_address: western })).toMatchObject({ customer_address: western, delivery_address: 'Barn\nBarn 9\nLyon' });
  });

  it('refuses one of a third customer that comes with another customer, and does not just drop it', async () => {
    await customer('EAST');
    const west = await customer('WEST');
    await customer('THIRD');
    const [eastern, third] = [await addressOf('EAST', 'Shop'), await addressOf('THIRD', 'Yard')];
    const { id } = await order({ customer: room.idOf('EAST'), customer_address: eastern });
    expect(await room.call('sales', 'PATCH', `/data/erp_sales_order/${id}`, { customer: west, customer_address: third })).toMatchObject({
      ok: false, status: 400, message: expect.stringMatching(/^Yard is not an address of WEST\. Choose one of theirs under Deliver To/),
    });
    expect((await room.rows('erp_sales_order', { id }))[0]).toMatchObject({ customer: room.idOf('EAST'), customer_address: eastern, delivery_address: 'Shop\nShop 9\nLyon' });
    // The old one comes along from a form, and goes.
    expect(await change(id, { customer: west, customer_address: eastern })).toMatchObject({ customer_address: null });
  });

  it('stays when the address it came from is changed, and an action leaves it alone', async () => {
    await customer('EAST');
    const shop = await addressOf('EAST', 'Shop');
    const { id } = await order({ customer: room.idOf('EAST'), customer_address: shop });
    expect(await room.call('masterData', 'PATCH', `/data/erp_customer_address/${shop}`, { address: { street: 'Elsewhere' }, active: false })).toMatchObject({ ok: true });
    expect(await change(id, { note: 'Later' })).toMatchObject({ delivery_address: 'Shop\nShop 9\nLyon' });
    await room.stack.kernel.getService<any>('objectql').update('erp_sales_order', { id, delivery_address: null }, { context: { isSystem: true } });
    expect((await room.rows('erp_sales_order', { id }))[0].delivery_address ?? null).toBeNull();
  });
});
