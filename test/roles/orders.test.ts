import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import config from '../fixtures/config';
import { day } from '../fixtures/stock-company';
import { openWithEverybody, type Company, type Person } from './orders-people';

// The role table of docs/stages/02/design.md, *Who may do what*. Reading, saving and exporting each object: matrix.test.ts. Prices: orders-prices.test.ts.
// The buttons: orders-buttons.test.ts. Purchase requests: requests.test.ts.
describe('Who may do what with orders', () => {
  let room: Company;
  beforeAll(async () => {
    room = await openWithEverybody();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    await room.addsUp();
    await room.ordersAddUp();
  });

  const yes = { ok: true };
  const no = { ok: false, status: 403 };
  const recordOf = async (person: Person, path: string) => (await room.ask(person, 'GET', path)).data.record as Record<string, unknown>;

  it('EX-02-53 The role table, without the requests, which are in requests.test.ts', async () => {
    await room.desks(10);
    const order = await room.confirmed('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 2, price: 100 }] });
    const bought = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 5, price: 3 }] });
    const [head, line] = [`erp_sales_order/${order.id}`, `erp_sales_order_line/${order.lines[0]}`];

    // Employee
    expect(await room.ask('employee', 'GET', 'erp_sales_order')).toMatchObject(no);
    expect(await room.ask('employee', 'GET', head)).toMatchObject(no);

    // Sales. The window of Confirm shows the total, and to who may not read a field that the window names the button does not exist.
    expect(await room.act('purchase', 'confirm', bought, {}, 'sales')).toMatchObject({ ok: false, status: 404 });
    expect((await room.head('purchase', bought)).status).toBe('draft');
    expect(Number((await recordOf('sales', line)).price)).toBe(100);
    expect(await recordOf('sales', `erp_purchase_order_line/${bought.lines[0]}`)).not.toHaveProperty('price');

    // Purchasing
    expect(await room.act('purchase', 'confirm', bought, {}, 'purchasing')).toMatchObject(yes);
    expect(await recordOf('purchasing', line)).not.toHaveProperty('price');
    const receipt = await room.draftGoods('purchase', { with: 'MILL', lines: [{ for: bought.lines[0], quantity: 5 }] }, 'purchasing');
    expect(await room.postGoods('purchase', receipt, 'purchasing')).toMatchObject(no);

    // Stock clerk
    expect(await recordOf('clerk', head)).not.toHaveProperty('total');
    expect(await recordOf('clerk', line)).not.toHaveProperty('price');
    const another = await room.draftOrder('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 1 }] });
    expect(await room.act('sales', 'confirm', another, {}, 'clerk')).toMatchObject({ ok: false, status: 404 });
    expect((await room.head('sales', another)).status).toBe('draft');
    const kept = await room.line('sales', order.lines[0]);
    for (const field of ['delivered_quantity', 'reserved_quantity']) expect(await room.ask('clerk', 'PATCH', line, { [field]: 1 }), field).toMatchObject(no);
    const delivery = await room.draftGoods('sales', { with: 'SOUTH', lines: [{ for: order.lines[0], quantity: 2 }] }, 'sales');
    expect(await room.postGoods('sales', delivery, 'sales')).toMatchObject({ ok: false });
    expect((await room.goodsHead('sales', delivery)).status).toBe('draft');
    expect(await room.line('sales', order.lines[0])).toEqual(kept);
    expect(await room.postGoods('sales', delivery, 'clerk')).toMatchObject(yes);
    expect(await room.reverseGoods('sales', delivery, {}, 'clerk')).toMatchObject(no);
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 8 });

    // Master data
    expect(await room.ask('masterData', 'GET', head)).toMatchObject(no);

    // Stock manager
    expect(await room.reverseGoods('sales', delivery, {}, 'manager')).toMatchObject(yes);
    expect(await room.act('sales', 'release', order, {}, 'manager')).toMatchObject(yes);
    expect((await room.line('sales', order.lines[0])).reserved).toBe(0);

    // Administrator
    const before = await room.line('sales', order.lines[0]);
    for (const field of ['delivered_quantity', 'reserved_quantity']) await room.ask('administrator', 'PATCH', line, { [field]: 1 });
    expect(await room.line('sales', order.lines[0])).toEqual(before);

    expect(await room.onHand()).toEqual({ 'DESK MAIN': 10 });
  });

  it('Sales posts a delivery that has only services, and no other', async () => {
    await room.desks(5);
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'ASSEMBLY', quantity: 2 }, { item: 'DESK', quantity: 1 }] });
    const [service, goods] = order.lines;
    const post = async (warehouse: string | null, ...lines: string[]) => {
      const draft = await room.draftGoods('sales', { with: 'NORTH', warehouse, lines: lines.map((line) => ({ for: line, quantity: 1 })) }, 'sales');
      return room.postGoods('sales', draft, 'sales');
    };
    expect(await post(null, service)).toMatchObject(yes);
    expect(await post('MAIN', service, goods)).toMatchObject(no);
    expect(await post('MAIN', goods)).toMatchObject(no);
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 5 });
  });

  const MONEY_OF_ORDER = { billed: 'all', tax: 1, total_with_tax: 1, taxed_by_rate: { x: 1 } };
  // Of docs/stages/07/design.md, part 7C.
  const APPROVAL = {
    approval: 'approved', asked_of: ['clerk'], asked_by: 'clerk', asked_at: '2026-01-01T00:00:00.000Z', approved_by: 'clerk', approved_at: '2026-01-01T00:00:00.000Z', asked_version: { lines: [] },
    approved_version: { lines: [] }, went_on_version: { lines: [] }, to_go_on: true, changed_by: ['clerk'],
  };
  // "Written by the actions and hooks only, never by a person, an administrator included."
  const WRITTEN_BY_ACTIONS: Record<string, Record<string, unknown>> = {
    erp_sales_order: { status: 'confirmed', revision: 7, delivered: 'all', total: 1, last_line_number: 9, held_by_line: true, reserve_days_ahead: 9, first_confirmed_at: '2026-01-01T00:00:00.000Z', ...MONEY_OF_ORDER, deposit_amount: 1, confirmed_total_with_tax: 1, credit_approved_total: 1, credit_approved_by: 'clerk@example.com', deposit_waived_amount: 1, deposit_waived_by: 'clerk@example.com', deposit_waived_at: '2026-01-01T00:00:00.000Z', credit_approved_at: '2026-01-01T00:00:00.000Z', ...APPROVAL },
    erp_purchase_order: {
      status: 'confirmed', revision: 7, delivered: 'all', total: 1, last_line_number: 9, held_by_line: true, first_confirmed_at: '2026-01-01T00:00:00.000Z', deliver_to: 'Elsewhere', has_outside_work: true, asked_although: 'PO-000001', asked_although_drafts: 'PO-000002', ...MONEY_OF_ORDER, ...APPROVAL,
      confirmed_anyway_by: 'clerk@example.com', confirmed_anyway_at: '2026-01-01T00:00:00.000Z', ordered_already: 'PO-000001: 1', drafts_asking_too: 'PO-000002: 1',
    },
    erp_sales_order_line: {
      customer: 'SOUTH', line_number: 9, confirmed: true, base_quantity: 9, base_units_per_unit: 9, amount: 1, ordered_quantity: 9, delivered_quantity: 9,
      returned_quantity: 9, to_replace_quantity: 9, open_quantity: 9, billed_quantity: 9, to_bill_quantity: 9, to_credit_quantity: 9, reserved_quantity: 9, search_text: 'MINE', rate_found: 'x', reopened: true,
      confirmed_quantity: 9, confirmed_unit: 'XBX', confirmed_price: 1, confirmed_discount: 9, confirmed_tax_rate: 'RATE',
      blanket_order: 'BLANKET', confirmed_blanket_order_line: 'BLANKET', takes_quantity: 9,
    },
    erp_purchase_order_line: {
      supplier: 'PAINTCO', line_number: 9, confirmed: true, base_quantity: 9, base_units_per_unit: 9, amount: 1, ordered_quantity: 9, delivered_quantity: 9,
      returned_quantity: 9, to_replace_quantity: 9, open_quantity: 9, billed_quantity: 9, to_bill_quantity: 9, to_credit_quantity: 9, not_here_quantity: 9, supplier_code: 'MINE', work_to_do: 'MINE', search_text: 'MINE', rate_found: 'x', reopened: true, asks_request_anew: true, outside_work: true,
      confirmed_quantity: 9, confirmed_unit: 'XBX', confirmed_price: 1, confirmed_discount: 9, confirmed_tax_rate: 'RATE',
      blanket_order: 'BLANKET', confirmed_blanket_order_line: 'BLANKET', takes_quantity: 9,
    },
    erp_delivery: { status: 'posted', kind: 'return', last_line_number: 9, posted_at: '2026-01-01T00:00:00.000Z' },
    erp_purchase_receipt: { status: 'posted', kind: 'return', last_line_number: 9, posted_at: '2026-01-01T00:00:00.000Z' },
  };

  it('knows every field of these that nobody may write', () => {
    // What the platform fills in, and what only links documents that an action made.
    const others = ['order_number', 'delivery_number', 'receipt_number', 'organization_id', 'item_code', 'base_unit', 'unit_changed', 'reverses', 'corrects', 'corrected_by', 'name'];
    for (const [object, written] of Object.entries(WRITTEN_BY_ACTIONS)) {
      const { fields } = config.objects!.find(({ name }) => name === object)!;
      const readonly = Object.entries(fields).filter(([name, field]) => field.readonly && field.type !== 'formula' && !others.includes(name)).map(([name]) => name);
      expect(readonly.filter((name) => !(name in written)), object).toEqual([]);
      for (const name of Object.keys(written)) expect([object, name, fields[name]?.readonly]).toEqual([object, name, true]);
    }
  });

  it.each(Object.keys(WRITTEN_BY_ACTIONS))('what only actions write on %s, nobody writes, an administrator neither', async (object) => {
    const values = Object.fromEntries(Object.entries(WRITTEN_BY_ACTIONS[object]).map(([field, value]) => [field, ['customer', 'supplier'].includes(field) ? room.idOf(value as string) : value]));
    if ('confirmed_tax_rate' in values) values.confirmed_tax_rate = (await room.create('accountsManager', 'erp_tax_rate', { name: object, percentage: 20 })).id;
    for (const by of ['credit_approved_by', 'deposit_waived_by', 'confirmed_anyway_by']) if (by in values) values[by] = (await room.rows('sys_user', { email: values[by] }))[0].id;
    const side = /sales|delivery/.test(object) ? 'sales' : 'purchase';
    const party = side === 'sales' ? 'NORTH' : 'MILL';
    if ('blanket_order' in values) {
      // One of somebody else, and never confirmed, so that no line finds it by itself.
      const [who, name] = side === 'sales' ? (['sales', 'blanket_sales_order'] as const) : (['purchasing', 'blanket_purchase_order'] as const);
      values.blanket_order = (await room.create(who, `erp_${name}`, { ...(side === 'sales' ? { customer: room.idOf('SOUTH') } : { supplier: room.idOf('PAINTCO') }), currency: 'USD', valid_from: '2020-01-01', valid_through: '2099-12-31' })).id;
      values.confirmed_blanket_order_line = (await room.create(who, `erp_${name}_line`, { [name]: values.blanket_order, item: room.idOf('DESK'), quantity: 1, price: 1 })).id;
    }
    const order = await room.draftOrder(side, { with: party, lines: [{ item: 'DESK', quantity: 2, price: 10 }] });
    const open = await room.confirmed(side, { with: party, lines: [{ item: 'DESK', quantity: 2, price: 10 }] });
    const goods = await room.draftGoods(side, { with: party, lines: [{ for: open.lines[0], quantity: 1 }] });
    const records = object.endsWith('_line') ? [order.lines[0], open.lines[0]] : object.endsWith('_order') ? [order.id, open.id] : [goods.id];
    const written = async (id: string) => {
      const [row] = await room.rows(object, { id });
      // Whoever saves an order is noted there, also when nothing of what they sent was kept. Whom they send is not.
      return Object.fromEntries(Object.keys(values).map((field) => [field, field === 'changed_by' ? (row[field] ?? []).includes('clerk') : row[field]]));
    };
    const before = await Promise.all(records.map(written));
    const seller: Person = side === 'sales' ? 'sales' : 'purchasing';
    for (const person of ['administrator', 'installer', 'manager', 'clerk', seller] as Person[]) {
      // One by one, because one that is refused would hide the others.
      for (const [field, value] of Object.entries(values)) for (const id of records) await room.ask(person, 'PATCH', `${object}/${id}`, { [field]: value });
      expect(await Promise.all(records.map(written)), person).toEqual(before);
      // And on a new one, beside what it needs.
      const own = side === 'sales' ? { customer: room.idOf('NORTH') } : { supplier: room.idOf('MILL') };
      const needs = object.endsWith('_line') ? { [object.slice(4, -5)]: order.id, item: room.idOf('DESK'), quantity: 2, price: 10 } : object.endsWith('_order') ? { ...own, currency: 'USD' } : own;
      const made = await room.ask(person, 'POST', object, { ...needs, ...values });
      if (!made.ok) continue;
      const fresh = await written((made.data.record ?? made.data).id);
      const plain = await written((await room.create(seller, object, needs)).id);
      // The second stands on the next line of the same order.
      expect({ ...fresh, line_number: null }, `${person} makes one`).toEqual({ ...plain, line_number: null });
      if ('line_number' in values) expect(fresh.line_number).not.toBe(9);
    }
  });

  // The hook of an order line stays out of a write that changes only what actions write (src/posting/drafts.ts). What a person sends beside such a field has to be worked out all the same.
  it.each(['sales', 'purchase'] as const)('a price that comes with what only actions write is worked out, and the rest is not saved: %s', async (side) => {
    const object = `erp_${side}_order_line`;
    const values = Object.fromEntries(Object.entries(WRITTEN_BY_ACTIONS[object]).filter(([field]) => !['customer', 'supplier', 'confirmed_tax_rate'].includes(field)));
    const { id, lines: [line] } = await room.draftOrder(side, { with: side === 'sales' ? 'NORTH' : 'MILL', lines: [{ item: 'DESK', quantity: 2, price: 10 }] });
    const [before] = await room.rows(object, { id: line });
    const kept = Object.keys(values).filter((field) => field !== 'amount');
    let price = 10;
    for (const along of [...Object.entries(values).map(([field, value]) => ({ [field]: value })), values]) {
      price += 1;
      expect(await room.ask(side === 'sales' ? 'sales' : 'purchasing', 'PATCH', `${object}/${line}`, { price, ...along })).toMatchObject({ ok: true });
      const [after] = await room.rows(object, { id: line });
      expect([Number(after.price), Number(after.amount), Number((await room.rows(`erp_${side}_order`, { id }))[0].total)], Object.keys(along).join()).toEqual([price, 2 * price, 2 * price]);
      for (const field of kept) expect([field, after[field]]).toEqual([field, before[field]]);
    }
  });

  // The tables are about permission sets. People get theirs through a position.
  it.each([
    ['erp_sales', { salesOrder: 201, purchaseOrder: 403, delivery: 201, receipt: 403 }],
    ['erp_purchasing', { salesOrder: 403, purchaseOrder: 201, delivery: 403, receipt: 201 }],
    ['erp_administrator', { salesOrder: 201, purchaseOrder: 201, delivery: 201, receipt: 201 }],
  ])('the position %s gives its holder its rights', async (position, rights) => {
    const email = `holder-of-${position.replaceAll('_', '-')}@example.com`;
    const token = await room.stack.signUp(email);
    const [{ id }] = await room.stack.rows('sys_user', { email });
    await room.stack.seed('sys_user_position', [{ user_id: id, position }]);
    const create = async (object: string, values: Record<string, unknown>) => (await room.stack.apiAs(token, 'POST', `/data/${object}`, values)).status;
    const [customer, supplier] = [room.idOf('NORTH'), room.idOf('MILL')];
    expect({
      salesOrder: await create('erp_sales_order', { customer, currency: 'USD', order_date: day() }),
      purchaseOrder: await create('erp_purchase_order', { supplier, currency: 'USD', order_date: day() }),
      delivery: await create('erp_delivery', { customer }),
      receipt: await create('erp_purchase_receipt', { supplier }),
    }).toEqual(rights);
  });
});
