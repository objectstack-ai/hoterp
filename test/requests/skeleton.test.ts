import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, PERMISSION_SETS, UNITS, type Role } from '../fixtures/stock-company';
import { openOrderroom } from '../orders/orderroom';

/** What stands before any rule of part 2B is written: whose a request is, its lines and their numbers, and what is locked. */
describe('Purchase requests', () => {
  let room: Awaited<ReturnType<typeof openOrderroom>>;
  beforeAll(async () => {
    room = await openOrderroom();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());

  const ROLES = Object.keys(PERMISSION_SETS) as Role[];
  /** Who reads everybody's requests: those who buy, and those who make (the role table of docs/stages/04/design.md). */
  const READS: Role[] = ['purchasing', 'production'];
  const OTHERS = ROLES.filter((role) => role !== 'purchasing');
  const write = async (by: Role, lines: Record<string, unknown>[] = [{}]) => {
    const request = await room.create(by, 'erp_purchase_request', { note: 'For the workshop' });
    const ids: string[] = [];
    for (const line of lines) ids.push((await room.create(by, 'erp_purchase_request_line', { purchase_request: request.id, item: room.idOf('DESK'), quantity: 2, ...line })).id);
    return { id: request.id as string, number: request.request_number as string, lines: ids };
  };
  const line = async (id: string) => (await room.rows('erp_purchase_request_line', { id }))[0];
  const asSystem = (object: string, values: Record<string, unknown>) => room.stack.kernel.getService<any>('objectql').update(object, values, { context: { isSystem: true } });
  const patch = (by: Role, object: string, id: string, values: Record<string, unknown>) => room.call(by, 'PATCH', `/data/${object}/${id}`, values);
  const press = (action: string, id: string, by: Role) => room.press(action.endsWith('_line') ? 'erp_purchase_request_line' : 'erp_purchase_request', action, id, by);

  it.each(ROLES)('%s writes requests, and sees and changes no draft of somebody else unless they buy or make (EX-02-53)', async (role) => {
    const writer = role === 'employee' ? 'clerk' : 'employee';
    const [mine, theirs] = [await write(role), await write(writer)];
    expect(mine.number).toMatch(/^RQ-\d{6}$/);
    const reads = READS.includes(role);
    for (const [object, my, their] of [['erp_purchase_request', mine.id, theirs.id], ['erp_purchase_request_line', mine.lines[0], theirs.lines[0]]]) {
      const listed = (await room.call(role, 'GET', `/data/${object}`)).data.records.map(({ id }: { id: string }) => id);
      expect(listed.sort(), object).toEqual((reads ? [my, their] : [my]).sort());
      expect((await room.call(role, 'GET', `/data/${object}/${their}`)).status, object).toBe(reads ? 200 : 404);
      const change = object.endsWith('_line') ? { quantity: 3 } : { note: 'Soon' };
      expect((await patch(role, object, my, change)).ok, object).toBe(true);
      expect([403, 404], object).toContain((await patch(role, object, their, change)).status);
    }
    expect((await room.call(role, 'POST', '/data/erp_purchase_request_line', { purchase_request: theirs.id, item: room.idOf('DESK'), quantity: 1 })).ok).toBe(false);
    expect(await room.rows('erp_purchase_request_line', { purchase_request: theirs.id })).toHaveLength(1);
    expect(Number((await line(theirs.lines[0])).quantity)).toBe(2);
  });

  it('numbers its lines, keeps them in the base unit of their item, and never gives a number twice', async () => {
    const { id, lines } = await write('employee', [{ item: room.idOf('SCREW'), unit: UNITS.box }, {}, { item: null, description: 'A bigger bench', unit: null }]);
    expect(await press('erp_delete_request_line', lines[1], 'employee')).toMatchObject({ ok: true });
    await room.create('employee', 'erp_purchase_request_line', { purchase_request: id, item: room.idOf('OIL'), quantity: 1.5, needed_by: day(7), warehouse: room.idOf('MAIN') });
    const now = (await room.rows('erp_purchase_request_line', { purchase_request: id })).sort((a, b) => a.line_number - b.line_number);
    expect(now.map(({ line_number, unit, base_unit }) => [line_number, unit, base_unit])).toEqual([
      [1, UNITS.box, UNITS.piece], [3, null, null], [4, UNITS.litre, UNITS.litre],
    ]);
    // An item that is taken off again takes its base unit along.
    expect(await patch('employee', 'erp_purchase_request_line', lines[0], { item: null, description: 'Long screws' })).toMatchObject({ ok: true });
    expect(await line(lines[0])).toMatchObject({ item: null, unit: UNITS.box, base_unit: null });
  });

  it('a line names an item or says what is needed, in a unit that the item has', async () => {
    const { id, lines } = await write('employee', [{ item: room.idOf('SCREW') }]);
    expect(await room.call('employee', 'POST', '/data/erp_purchase_request_line', { purchase_request: id, description: 'Tape', quantity: 2, unit: 'box' })).toMatchObject({
      ok: false, message: 'Line 2: box is not the code of a unit. Leave Unit empty, and say in the description how much you need.',
    });
    // Can is a unit that the company added itself.
    expect(await room.call('employee', 'POST', '/data/erp_purchase_request_line', { purchase_request: id, description: 'Varnish', quantity: 2, unit: 'Can' })).toMatchObject({
      ok: false, message: expect.stringMatching(/^Line 2: Can is not the code of a unit\./),
    });
    for (const unit of [{ $ne: null }, [UNITS.can]])
      expect(await room.call('employee', 'POST', '/data/erp_purchase_request_line', { purchase_request: id, description: 'Varnish', quantity: 2, unit })).toMatchObject({
        ok: false, message: expect.stringContaining('is not the code of a unit. Leave Unit empty'),
      });
    const varnish = await room.create('employee', 'erp_purchase_request_line', { purchase_request: id, description: 'Varnish', quantity: 2, unit: UNITS.can });
    expect(await line(varnish.id)).toMatchObject({ unit: UNITS.can, base_unit: null });
    expect(await press('erp_delete_request_line', varnish.id, 'employee')).toMatchObject({ ok: true });
    const add = (values: Record<string, unknown>) => room.call('employee', 'POST', '/data/erp_purchase_request_line', { purchase_request: id, quantity: 1, ...values });
    expect(await add({})).toMatchObject({ ok: false, message: expect.stringContaining('choose an item, or describe what you need.') });
    expect(await add({ item: room.idOf('SCREW'), unit: 'box' })).toMatchObject({
      ok: false, message: expect.stringMatching(/^Line 3: box is not the code of a unit\. .* codes: H87, XBX\.$/),
    });
    expect(await patch('employee', 'erp_purchase_request_line', lines[0], { item: null })).toMatchObject({ ok: false });
    const other = await write('employee', []);
    expect(await patch('employee', 'erp_purchase_request_line', lines[0], { purchase_request: other.id })).toMatchObject({
      ok: false, message: 'A line does not move to another request. Delete it here and add it there.',
    });
  });

  it('nobody writes what the actions keep, neither on a new record nor later', async () => {
    const { id, lines } = await write('employee');
    const forbidden = {
      erp_purchase_request: { status: 'submitted', rejection_reason: 'No', last_line_number: 7 },
      erp_purchase_request_line: { line_number: 9, base_units_per_unit: 9, base_quantity: 9, ordered_quantity: 9, open_quantity: 9, search_text: 'Mine' },
    };
    const kept = {
      erp_purchase_request: { status: 'draft', rejection_reason: null },
      erp_purchase_request_line: { base_units_per_unit: null, base_quantity: null, ordered_quantity: null, open_quantity: null, search_text: null },
    };
    const valid = { erp_purchase_request: { note: 'More' }, erp_purchase_request_line: { purchase_request: id, item: room.idOf('DESK'), quantity: 1 } };
    for (const [object, of] of [['erp_purchase_request', id], ['erp_purchase_request_line', lines[0]]] as const) {
      const now = async (record: string) => Object.fromEntries(Object.entries((await room.rows(object, { id: record }))[0]).map(([field, value]) => [field, /_quantity$/.test(field) && value !== null ? Number(value) : value]));
      const before = await now(of);
      await patch('employee', object, of, forbidden[object]);
      expect(await now(of), object).toMatchObject({ ...kept[object], ...(object === 'erp_purchase_request' ? { last_line_number: before.last_line_number } : { line_number: 1 }) });
      const made = await room.call('employee', 'POST', `/data/${object}`, { ...valid[object], ...forbidden[object] });
      expect(made.ok, `${object}, new`).toBe(true);
      expect(await now((made.data.record ?? made.data).id), `${object}, new`).toMatchObject(kept[object]);
    }
    expect((await room.rows('erp_purchase_request_line', { line_number: 9 }))).toEqual([]);
  });

  it.each(['submitted', 'rejected', 'closed'])('a request that is %s cannot be edited, nor its lines, and is not deleted', async (status) => {
    const { id, lines } = await write('purchasing');
    await asSystem('erp_purchase_request', { id, status });
    const answers = [
      await patch('purchasing', 'erp_purchase_request', id, { note: 'Later' }),
      await patch('purchasing', 'erp_purchase_request_line', lines[0], { warehouse: room.idOf('MAIN') }),
      await room.call('purchasing', 'POST', '/data/erp_purchase_request_line', { purchase_request: id, item: room.idOf('DESK'), quantity: 1 }),
      await press('erp_delete_request', id, 'purchasing'),
      await press('erp_delete_request_line', lines[0], 'purchasing'),
    ];
    expect(answers.map(({ ok }) => ok)).toEqual([false, false, false, false, false]);
    expect(answers.slice(3).map(({ code }) => code)).toEqual(Array(2).fill(`REQUEST_IS_${status.toUpperCase()}`));
    expect(await room.rows('erp_purchase_request_line', { purchase_request: id })).toHaveLength(1);
  });

  it.each(ROLES)('%s deletes a draft of their own with its lines, and nobody deletes it for them', async (role) => {
    const mine = await write(role, [{}, {}]);
    for (const other of role === 'purchasing' ? ['clerk'] as const : ['purchasing', ...OTHERS.filter((one) => one !== role).slice(0, 2)] as const) {
      const expected = other === 'purchasing' ? { ok: false, status: 403, code: 'NOT_YOUR_REQUEST' } : { ok: false };
      expect(await press('erp_delete_request', mine.id, other), other).toMatchObject(expected);
      expect(await press('erp_delete_request_line', mine.lines[0], other), other).toMatchObject(expected);
    }
    expect(await press('erp_delete_request_line', mine.lines[0], role)).toMatchObject({ ok: true });
    expect((await room.rows('erp_purchase_request_line', { purchase_request: mine.id })).map(({ id }) => id)).toEqual([mine.lines[1]]);
    expect(await press('erp_delete_request', mine.id, role)).toMatchObject({ ok: true });
    expect([await room.rows('erp_purchase_request'), await room.rows('erp_purchase_request_line')]).toEqual([[], []]);
  });

  it.each(['erp_submit_request', 'erp_withdraw_request'])('%s is for the writer alone', async (action) => {
    const { id } = await write('employee');
    if (action === 'erp_withdraw_request') expect(await press('erp_submit_request', id, 'employee')).toMatchObject({ ok: true });
    expect(await press(action, id, 'purchasing')).toMatchObject({ ok: false, status: 403, code: 'NOT_YOUR_REQUEST' });
    for (const other of OTHERS.filter((role) => role !== 'employee')) expect((await press(action, id, other)).status, other).toBe(READS.includes(other) ? 403 : 404);
    expect(await press(action, id, 'employee')).toMatchObject({ ok: true });
  });

  it('a deletion that names no record deletes nothing', async () => {
    await write('employee');
    for (const [object, action] of [['erp_purchase_request', 'erp_delete_request'], ['erp_purchase_request_line', 'erp_delete_request_line']])
      expect((await room.call('employee', 'POST', `/actions/${object}/${action}`, {})).ok, action).toBe(false);
    expect([await room.rows('erp_purchase_request'), await room.rows('erp_purchase_request_line')].map(({ length }) => length)).toEqual([1, 1]);
  });

  it.each(['draft', 'submitted'])('deleting a sales order line empties the link on a line of a %s request, whose it may be (rule 31)', async (status) => {
    const sold = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2 }] });
    const { id, lines } = await write('purchasing', [{ sales_order_line: sold.lines[0] }]);
    await asSystem('erp_purchase_request', { id, status });
    const before = await line(lines[0]);
    expect(before.sales_order_line).toBe(sold.lines[0]);
    expect(await room.call('sales', 'DELETE', `/data/erp_sales_order_line/${sold.lines[0]}`)).toMatchObject({ ok: true });
    const after = await line(lines[0]);
    expect(after).toEqual({ ...before, sales_order_line: null, updated_at: after.updated_at, updated_by: after.updated_by });
  });

  it('an item that a request names keeps its kind, base unit and decimals, and is not deleted (rule 50)', async () => {
    const item = await room.create('masterData', 'erp_item', { code: 'LAMP', name: 'Lamp', base_unit: UNITS.piece, decimals: 0 });
    const change = (values: Record<string, unknown>) => patch('masterData', 'erp_item', item.id, values);
    expect(await change({ decimals: 1 })).toMatchObject({ ok: true });
    const { id } = await write('employee', [{ item: item.id }]);
    const ordered = 'LAMP is on an order or a purchase request, so its base unit and its decimals cannot change any more.';
    expect(await change({ decimals: 0 })).toMatchObject({ ok: false, message: ordered });
    expect(await change({ base_unit: UNITS.litre })).toMatchObject({ ok: false, message: ordered });
    expect(await change({ kind: 'service' })).toMatchObject({ ok: false, message: expect.stringContaining('cannot change between stock and service') });
    expect(await room.call('masterData', 'DELETE', `/data/erp_item/${item.id}`)).toMatchObject({ ok: false });
    expect(await press('erp_delete_request', id, 'employee')).toMatchObject({ ok: true });
    expect(await room.call('masterData', 'DELETE', `/data/erp_item/${item.id}`)).toMatchObject({ ok: true });
  });

  it('nobody links a purchase order line to a request that is still a draft', async () => {
    const { lines } = await write('employee');
    const order = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 2 }] });
    await patch('purchasing', 'erp_purchase_order_line', order.lines[0], { purchase_request_line: lines[0] });
    expect((await room.rows('erp_purchase_order_line', { id: order.lines[0] }))[0].purchase_request_line).toBeNull();
  });
});
