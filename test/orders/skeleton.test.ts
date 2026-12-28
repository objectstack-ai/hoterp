import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../fixtures/stock-company';
import { openOrderroom } from './orderroom';

/** What stands before any rule of stage 2 is written: drafts and their numbers, locked states, and the lock row of what is kept in batches. */
describe('Orders, receipts and deliveries', () => {
  let room: Awaited<ReturnType<typeof openOrderroom>>;
  beforeAll(async () => {
    room = await openOrderroom();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(async () => {
    await room.addsUp();
    await room.ordersAddUp();
  });
  const seed = async (object: string, values: Record<string, unknown>) => (await room.stack.seed(object, [values]))[0] as Record<string, any>;
  /** What Confirm writes to a line. */
  const asConfirmed = (object: string, values: Record<string, unknown>) => room.stack.kernel.getService<any>('objectql').update(object, values, { context: { isSystem: true } });
  /** As an action of a later card leaves an order behind. */
  const orderIn = async (status: string, first_confirmed_at: string | null = null) =>
    (await seed('erp_sales_order', { customer: room.idOf('NORTH'), currency: 'USD', status, first_confirmed_at })).id as string;

  it('numbers lines in the order they are saved, and never gives a number twice', async () => {
    const order = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2 }, { item: 'SCREW', quantity: 1, unit: UNITS.box }] });
    expect(order.number).toMatch(/^SO-\d{6}$/);
    expect((await room.call('sales', 'DELETE', `/data/erp_sales_order_line/${order.lines[1]}`)).ok).toBe(true);
    await room.addOrderLine('sales', order.id, { item: 'OIL', quantity: 1.5 });
    const lines = (await room.rows('erp_sales_order_line', { sales_order: order.id })).sort((a, b) => a.line_number - b.line_number);
    expect(lines.map(({ line_number, unit, base_unit }) => [line_number, unit, base_unit])).toEqual([
      [1, UNITS.piece, UNITS.piece],
      [3, UNITS.litre, UNITS.litre],
    ]);
  });

  it('gives a delivery line the item of its order line', async () => {
    const order = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 3, unit: UNITS.box }] });
    const delivery = await room.create('clerk', 'erp_delivery', { customer: room.idOf('NORTH') });
    expect(delivery).toMatchObject({ kind: 'delivery', status: 'draft', delivery_number: expect.stringMatching(/^DL-\d{6}$/) });
    const line = await room.create('clerk', 'erp_delivery_line', { delivery: delivery.id, order_line: order.lines[0], item: room.idOf('DESK'), quantity: 5 });
    expect(line).toMatchObject({ line_number: 1, item: room.idOf('SCREW'), unit: UNITS.piece, base_unit: UNITS.piece });
    // An order line that a delivery names cannot be deleted.
    expect(await room.call('sales', 'DELETE', `/data/erp_sales_order_line/${order.lines[0]}`)).toMatchObject({ ok: false });
  });

  it.each(['confirmed', 'closed', 'cancelled'])('an order that is %s cannot be edited, nor its lines', async (status) => {
    const order = await orderIn(status, new Date().toISOString());
    const refused = [
      await room.call('sales', 'PATCH', `/data/erp_sales_order/${order}`, { note: 'Later' }),
      await room.call('sales', 'DELETE', `/data/erp_sales_order/${order}`),
      await room.addOrderLine('sales', order, { item: 'DESK', quantity: 1 }),
    ];
    expect(refused.map(({ ok }) => ok)).toEqual([false, false, false]);
  });

  it.each([
    { side: 'sales', number: 'SO', party: { customer: 'NORTH' } },
    { side: 'purchasing', number: 'PO', party: { supplier: 'MILL' } },
  ] as const)('an order that was confirmed once is not deleted, and one that never was is: $number', async ({ side, number, party }) => {
    const object = side === 'sales' ? 'erp_sales_order' : 'erp_purchase_order';
    const [[field, code]] = Object.entries(party);
    const draft = async (first_confirmed_at: string | null) => (await seed(object, { [field]: room.idOf(code), currency: 'USD', status: 'draft', first_confirmed_at })).id as string;
    expect(await room.call(side, 'DELETE', `/data/${object}/${await draft(new Date().toISOString())}`)).toMatchObject({
      ok: false, status: 409, message: expect.stringMatching(new RegExp(`^${number}-\\d{6} has been confirmed before, so it is not deleted\\.`)),
    });
    expect(await room.call(side, 'DELETE', `/data/${object}/${await draft(null)}`)).toMatchObject({ ok: true });
  });

  /** The four documents with lines, and who enters them. */
  const DOCUMENTS = [
    { side: 'sales', order: 'erp_sales_order', party: 'customer', by: 'sales', moved: 'erp_delivery', kind: 'delivery', called: 'delivery' },
    { side: 'purchase', order: 'erp_purchase_order', party: 'supplier', by: 'purchasing', moved: 'erp_purchase_receipt', kind: 'receipt', called: 'receipt' },
  ] as const;
  type Documents = (typeof DOCUMENTS)[number];
  const withOf = (side: Documents['side']) => (side === 'sales' ? 'NORTH' : 'MILL');

  it.each([
    { object: 'erp_sales_order_line', by: 'sales', called: 'order', column: 'Order' },
    { object: 'erp_purchase_order_line', by: 'purchasing', called: 'order', column: 'Order' },
    { object: 'erp_delivery_line', by: 'clerk', called: 'delivery', column: 'Delivery' },
    { object: 'erp_purchase_receipt_line', by: 'clerk', called: 'receipt', column: 'Receipt' },
    { object: 'erp_purchase_request_line', by: 'employee', called: 'request', column: 'Request' },
  ] as const)('$object: a line without its document says so, before anything else that is missing, also in an import', async ({ object, by, called, column }) => {
    const message = `This line has no ${called}. If you import a file, its column ${column} is empty in this row, or the columns were not matched: assign them before you start the import.`;
    for (const line of [{ item: room.idOf('DESK'), quantity: 1 }, { quantity: 1 }, { unit: 'box' }])
      expect(await room.call(by, 'POST', `/data/${object}`, line)).toMatchObject({ status: 400, message });
    const { data } = await room.call(by, 'POST', `/data/${object}/import`, { format: 'csv', csv: 'quantity\n1\n2\n' });
    expect(data).toMatchObject({ created: 0, results: [{ row: 1, ok: false, error: message }, { row: 2, ok: false, error: message }] });
  });

  it.each(DOCUMENTS)('nobody writes what the actions keep, on the $side side, neither on a new record nor later', async ({ side, order, party, by, moved, kind }) => {
    const first = await room.draftOrder(side, { with: withOf(side), lines: [{ item: 'DESK', quantity: 2, discount: 0 }] });
    const whose = { [party]: room.idOf(withOf(side)) };
    const mine = new Date(0).toISOString();
    const document = await room.create(by, moved, whose);
    const movedLine = { [moved.slice(4)]: document.id, order_line: first.lines[0], quantity: 1 };
    const goods = await room.create(by, `${moved}_line`, movedLine);
    const other = { customer: { customer: room.idOf('SOUTH') }, supplier: { supplier: room.idOf('PAINTCO') } }[party];
    const cases: [object: string, values: Record<string, unknown>, forbidden: Record<string, unknown>, kept: Record<string, unknown>][] = [
      [order, whose, { status: 'confirmed', revision: 7, total: 1, first_confirmed_at: mine, delivered: 'all', last_line_number: 7 }, { status: 'draft', revision: 0, first_confirmed_at: null, delivered: 'nothing' }],
      [
        `${order}_line`, { [order.slice(4)]: first.id, item: room.idOf('DESK'), quantity: 2 },
        {
          line_number: 9, confirmed: true, unit_changed: true, search_text: 'Mine', reopened: true, base_units_per_unit: 9, base_quantity: 9, amount: 9, ...other,
          ...Object.fromEntries(['ordered', 'delivered', 'returned', 'to_replace', 'open', 'billed', ...(side === 'sales' ? ['reserved'] : [])].map((name) => [`${name}_quantity`, 9])),
        },
        {
          confirmed: false, unit_changed: false, search_text: null, reopened: false, base_units_per_unit: null, base_quantity: null, amount: null, [party]: null,
          ...Object.fromEntries(['ordered', 'delivered', 'returned', 'to_replace', 'open', 'billed', ...(side === 'sales' ? ['reserved'] : [])].map((name) => [`${name}_quantity`, 0])),
        },
      ],
      [moved, whose, { kind: 'return', status: 'posted', posted_at: mine, reverses: document.id, last_line_number: 7 }, { kind, status: 'draft', posted_at: null, reverses: null }],
      [
        `${moved}_line`, movedLine, { line_number: 9, item: room.idOf('OIL'), base_units_per_unit: 9, base_quantity: 9, returned_line: goods.id },
        { item: room.idOf('DESK'), base_units_per_unit: null, base_quantity: null, returned_line: null },
      ],
    ];
    for (const [object, values, forbidden, kept] of cases) {
      const now = async (id: string) => {
        const [row] = await room.rows(object, { id });
        for (const field of Object.keys(kept)) if (typeof kept[field] === 'number') row[field] = Number(row[field]);
        return row;
      };
      const made = await room.call(by, 'POST', `/data/${object}`, { ...values, ...forbidden });
      // Refused or taken without them: never kept.
      const id = made.ok ? (made.data.record ?? made.data).id : (await room.create(by, object, values)).id;
      const before = await now(id);
      expect(before, `${object}, created`).toMatchObject(kept);
      expect(before.line_number, object).not.toBe(9);
      await room.call(by, 'PATCH', `/data/${object}/${id}`, forbidden);
      const after = await now(id);
      expect(after, `${object}, edited`).toMatchObject(kept);
      for (const field of ['line_number', 'last_line_number', 'total']) expect(after[field], `${object}.${field}`).toEqual(before[field]);
    }
  });

  it.each(DOCUMENTS)('a line on the $side side stays on its order and its $called, also when it was confirmed', async ({ side, order, party, by, moved, called }) => {
    const whose = { [party]: room.idOf(withOf(side)) };
    const [first, second] = [await room.draftOrder(side, { with: withOf(side), lines: [{ item: 'DESK', quantity: 2 }] }), await room.draftOrder(side, { with: withOf(side), lines: [] })];
    const [here, there] = [await room.create(by, moved, whose), await room.create(by, moved, whose)];
    const goods = await room.create(by, `${moved}_line`, { [moved.slice(4)]: here.id, order_line: first.lines[0], quantity: 1 });
    await asConfirmed(order, { id: first.id, first_confirmed_at: new Date().toISOString() });
    await asConfirmed(`${order}_line`, { id: first.lines[0], confirmed: true, search_text: `${first.number} DESK`, reopened: true });
    for (const [object, id, field, to, name] of [[`${order}_line`, first.lines[0], order.slice(4), second.id, 'order'], [`${moved}_line`, goods.id, moved.slice(4), there.id, called]]) {
      const [before] = await room.rows(object, { id });
      expect(await room.call(by, 'PATCH', `/data/${object}/${id}`, { [field]: to })).toMatchObject({
        ok: false, status: 409, message: `A line does not move to another ${name}. Delete it here and add it there.`,
      });
      expect((await room.rows(object, { id }))[0]).toEqual(before);
      // Saving the whole form names the document it is on.
      expect(await room.call(by, 'PATCH', `/data/${object}/${id}`, { [field]: before[field], quantity: 1 })).toMatchObject({ ok: true });
    }
  });

  it.each(['draft', 'confirmed'])('deleting a sales order line empties the link of a purchase order line for whoever may change both, also on a %s order', async (status) => {
    const sold = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2 }] });
    const bought = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 2 }] });
    expect(await room.call('purchasing', 'PATCH', `/data/erp_purchase_order_line/${bought.lines[0]}`, { sales_order_line: sold.lines[0] })).toMatchObject({ ok: true });
    await asConfirmed('erp_purchase_order', { id: bought.id, status });
    if (status === 'confirmed') await asConfirmed('erp_purchase_order_line', { id: bought.lines[0], supplier: room.idOf('MILL') });
    const [before] = await room.rows('erp_purchase_order_line', { id: bought.lines[0] });
    expect(before.sales_order_line).toBe(sold.lines[0]);
    const email = `both-${status}@example.com`;
    const token = await room.stack.signUp(email);
    const [{ id: user_id }] = await room.stack.rows('sys_user', { email });
    for (const permission_set of ['erp_sales', 'erp_purchasing']) await room.stack.seed('sys_user_permission_set', [{ user_id, permission_set }]);
    const answer = await room.stack.apiAs(token, 'DELETE', `/data/erp_sales_order_line/${sold.lines[0]}`);
    expect([answer.status, await answer.text()]).toEqual([200, expect.any(String)]);
    const [after] = await room.rows('erp_purchase_order_line', { id: bought.lines[0] });
    expect(after).toEqual({ ...before, sales_order_line: null, updated_at: after.updated_at, updated_by: after.updated_by });
  });

  it.each(DOCUMENTS)('a line of a $side order without a warehouse gets that of its order, and a service gets none', async ({ side, order, by }) => {
    const warehouse = async (id: string) => (await room.rows(`${order}_line`, { id }))[0].warehouse;
    const { id, lines } = await room.draftOrder(side, {
      with: withOf(side), warehouse: room.idOf('SHOP'),
      lines: [{ item: 'DESK', quantity: 1, warehouse: null }, { item: 'DESK', quantity: 1, warehouse: 'MAIN' }, { item: 'ASSEMBLY', quantity: 1, warehouse: null }],
    });
    expect(await Promise.all(lines.map(warehouse))).toEqual([room.idOf('SHOP'), room.idOf('MAIN'), null]);
    expect(await room.call(by, 'PATCH', `/data/${order}_line/${lines[1]}`, { warehouse: null })).toMatchObject({ ok: true });
    expect(await warehouse(lines[1])).toBe(room.idOf('SHOP'));
    // Another warehouse on the order is for the lines that come after it, and with none at all Confirm asks for one.
    expect(await room.call(by, 'PATCH', `/data/${order}/${id}`, { warehouse: null })).toMatchObject({ ok: true });
    const added = await room.addOrderLine(side, id, { item: 'DESK', quantity: 1, warehouse: null });
    expect(await warehouse((added.data.record ?? added.data).id)).toBeNull();
    expect(await warehouse(lines[0])).toBe(room.idOf('SHOP'));
  });

  it('an address that an order names cannot be deleted', async () => {
    const address = await room.create('masterData', 'erp_customer_address', { customer: room.idOf('NORTH'), name: 'Shop Downtown', address: { street: 'Mill Road 1' } });
    const order = await room.create('sales', 'erp_sales_order', { customer: room.idOf('NORTH'), currency: 'USD', customer_address: address.id });
    expect(await room.call('masterData', 'DELETE', `/data/erp_customer_address/${address.id}`)).toMatchObject({ ok: false });
    expect(await room.call('masterData', 'PATCH', `/data/erp_customer_address/${address.id}`, { active: false })).toMatchObject({ ok: true });
    expect((await room.rows('erp_sales_order', { id: order.id }))[0].customer_address).toBe(address.id);
  });

  it("a supplier's price needs its currency", async () => {
    const values = { item: room.idOf('DESK'), supplier: room.idOf('MILL'), unit: UNITS.piece };
    expect(await room.call('purchasing', 'POST', '/data/erp_supplier_item', { ...values, price: 12 })).toMatchObject({ ok: false, message: expect.stringContaining('Currency') });
    const { id } = await room.create('purchasing', 'erp_supplier_item', values);
    expect(await room.call('purchasing', 'PATCH', `/data/erp_supplier_item/${id}`, { price: 0 })).toMatchObject({ ok: false });
    expect(await room.call('purchasing', 'PATCH', `/data/erp_supplier_item/${id}`, { price: 0, currency: 'USD' })).toMatchObject({ ok: true });
  });

  it.each(['sales', 'purchase'] as const)('a confirmed line of a %s order keeps in mind that it got another unit, also when it got the old one back (EX-02-121)', async (side) => {
    const object = `erp_${side}_order_line`;
    const order = await room.draftOrder(side, { with: side === 'sales' ? 'NORTH' : 'MILL', lines: [{ item: 'SCREW', quantity: 3, unit: UNITS.box }, { item: 'SCREW', quantity: 1, unit: UNITS.box }] });
    const save = async (line: string, values: Record<string, unknown>) => {
      expect((await room.call(side === 'sales' ? 'sales' : 'purchasing', 'PATCH', `/data/${object}/${line}`, values)).ok).toBe(true);
      return (await room.rows(object, { id: line }))[0].unit_changed;
    };
    const [changed, more] = order.lines;
    expect(await save(changed, { quantity: 600, unit: UNITS.piece })).toBe(false); // never confirmed yet
    await asConfirmed(object, { id: changed, confirmed: true, unit: UNITS.box });
    expect(await save(changed, { quantity: 600, unit: UNITS.piece })).toBe(true);
    expect(await save(changed, { quantity: 3, unit: UNITS.box })).toBe(true);
    await asConfirmed(object, { id: more, confirmed: true });
    expect(await save(more, { quantity: 4 })).toBe(false);
  });

  it('refuses a unit that the item does not have when it is entered, on lines of orders and of what moves for them', async () => {
    const bag = await room.create('masterData', 'erp_item_unit', { item: room.idOf('SCREW'), unit: 'XBG', base_units_per_unit: 50 });
    for (const { side, line, moved, by } of [
      { side: 'sales', line: 'erp_sales_order_line', moved: 'erp_delivery', by: 'sales' },
      { side: 'purchase', line: 'erp_purchase_order_line', moved: 'erp_purchase_receipt', by: 'purchasing' },
    ] as const) {
      const party = side === 'sales' ? { customer: room.idOf('NORTH') } : { supplier: room.idOf('MILL') };
      const order = await room.draftOrder(side, { with: side === 'sales' ? 'NORTH' : 'MILL', lines: [{ item: 'SCREW', quantity: 3, unit: 'XBG' }] });
      const refused = (line: number) => ({
        ok: false,
        message: `Line ${line}: kilogram is not a unit of SCREW. Under Unit, choose one of these: piece, bag, box. If the unit is missing, ask whoever keeps the items to add it.`,
      });
      expect(await room.addOrderLine(side, order.id, { item: 'SCREW', quantity: 1, unit: UNITS.kilogram })).toMatchObject(refused(2));
      expect(await room.call(by, 'PATCH', `/data/${line}/${order.lines[0]}`, { unit: UNITS.kilogram })).toMatchObject(refused(1));
      const document = await room.create('clerk', moved, party);
      const movedLine = { [moved.slice(4)]: document.id, order_line: order.lines[0], quantity: 1 };
      expect(await room.call('clerk', 'POST', `/data/${moved}_line`, { ...movedLine, unit: UNITS.kilogram })).toMatchObject(refused(1));
      expect(await room.create('clerk', `${moved}_line`, { ...movedLine, unit: 'XBG' })).toMatchObject({ unit: 'XBG' });
    }
    // The item loses the unit. The lines keep it, and can still be changed.
    expect((await room.call('masterData', 'DELETE', `/data/erp_item_unit/${bag.id}`)).ok).toBe(true);
    const [line] = await room.rows('erp_sales_order_line');
    expect(await room.call('sales', 'PATCH', `/data/erp_sales_order_line/${line.id}`, { unit: 'XBG', quantity: 4 })).toMatchObject({ ok: true });
  });

  it("prices and supplier items stand in the order of the item's code, also after it has changed", async () => {
    const by = { erp_sales_price: 'masterData', erp_supplier_item: 'purchasing' } as const;
    const codes = async (object: keyof typeof by) =>
      (await room.call(by[object], 'GET', `/data/${object}?sort=item_code`)).data.records.map((row: any) => row.item_code);
    const rows = { erp_sales_price: { currency: 'USD', valid_from: day(), price: 10 }, erp_supplier_item: { supplier: room.idOf('MILL') } };
    const changed = async (code: string) => expect(await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('DESK')}`, { code })).toMatchObject({ ok: true });
    for (const [object, values] of Object.entries(rows) as [keyof typeof by, object][])
      for (const [item, unit] of [['SCREW', UNITS.piece], ['DESK', UNITS.piece], ['OIL', UNITS.litre]])
        await room.create(by[object], object, { item: room.idOf(item), unit, ...values, item_code: 'MINE' });
    for (const object of Object.keys(by) as (keyof typeof by)[]) expect(await codes(object)).toEqual(['DESK', 'OIL', 'SCREW']);
    await changed(' table ');
    for (const object of Object.keys(by) as (keyof typeof by)[]) {
      expect(await codes(object)).toEqual(['OIL', 'SCREW', 'TABLE']);
      const [{ id }] = await room.rows(object, { item: room.idOf('DESK') });
      await room.call(by[object], 'PATCH', `/data/${object}/${id}`, { item_code: 'MINE', item: room.idOf('GLUE'), unit: UNITS.kilogram });
      expect(await codes(object)).toEqual(['GLUE', 'OIL', 'SCREW']);
    }
    await changed('DESK');
  });

  it('one price for everybody from one day on', async () => {
    const price = { item: room.idOf('DESK'), unit: UNITS.piece, currency: 'USD', valid_from: day(), price: 10 };
    await room.create('masterData', 'erp_sales_price', price);
    expect((await room.call('masterData', 'POST', '/data/erp_sales_price', { ...price, price: 12 })).ok).toBe(false);
    expect((await room.call('masterData', 'POST', '/data/erp_sales_price', { ...price, customer: room.idOf('NORTH') })).ok).toBe(true);
    expect((await room.call('masterData', 'POST', '/data/erp_sales_price', { ...price, valid_from: day(1) })).ok).toBe(true);
  });

  it('goods that come into a batch bring the lock row of their item, which stays at zero', async () => {
    const lockRows = async () => (await room.rows('erp_stock_balance')).filter(({ item, batch }) => item === room.idOf('GLUE') && !batch);
    await room.batch('GLUE', 'L1');
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 10 }]);
    // With the receipt, so that two people who take out the first goods at once do not both create it.
    const [{ id }] = await lockRows();
    await room.issue('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 4 }]);
    expect((await lockRows()).map((row) => row.id)).toEqual([id]);
    // As stage 1 left the stock of an installation that is upgraded.
    await room.stack.kernel.getService<any>('objectql').delete('erp_stock_balance', { where: { id }, context: { isSystem: true } });
    expect(await lockRows()).toEqual([]);
    await room.issue('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 1 }]);
    expect((await lockRows()).map(({ on_hand, warehouse }) => [Number(on_hand), warehouse])).toEqual([[0, room.idOf('MAIN')]]);
    expect(await room.onHand()).toEqual({ 'GLUE L1 MAIN': 5 });
  });

  it('taking back what came in locks the item too', async () => {
    await room.batch('GLUE', 'L1');
    const { id } = await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 10 }]);
    expect((await room.call('manager', 'POST', `/actions/erp_stock_movement/erp_reverse_movement/${id}`, { params: {} })).ok).toBe(true);
    expect((await room.rows('erp_stock_balance')).filter(({ batch }) => !batch)).toHaveLength(1);
    expect(await room.onHand()).toEqual({});
  });
});
