import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import type { User } from '../../kit/app';
import { day, UNITS } from '../../fixtures/stock-company';
import { runOrderroom } from '../../orders/orderroom';

const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

// The other questions under *To try in the skeleton PR* of docs/stages/02/design.md. What came out is in docs/stages/02/trials.md.
describe('orders on the running app', () => {
  let room: Awaited<ReturnType<typeof runOrderroom>>;
  beforeAll(async () => {
    room = await runOrderroom();
  });
  afterAll(() => room?.close());

  /** What a request answered, as text: also a file, which is no JSON. */
  const textOf = async (by: User, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const { token } = by as unknown as { token: string };
    const response = await fetch(`${room.app.origin}/api/v1${path}`, {
      method, headers: { 'content-type': 'application/json', origin: room.app.origin, authorization: `Bearer ${token}`, ...headers }, body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, text: await response.text() };
  };

  it('a clerk and a stock manager see no price of a sales order anywhere, and who sells does', async () => {
    // Numbers that nothing else in an answer can be.
    const order = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2, price: 7341.25 }] });
    await room.call('sales', 'PATCH', `/data/erp_sales_order_line/${order.lines[0]}`, { price: 8462.75, discount: 13.5, note: undefined });
    expect(await room.press('erp_sales_order', 'erp_confirm_sales_order', order.id, 'sales')).toMatchObject({ ok: true });
    const secret = /7341|8462|13\.5|73.?41|84.?62/;
    const line = order.lines[0];
    const filter = encodeURIComponent(JSON.stringify({ id: line }));
    const rpc = (method: string, params: object) => ['POST', '/mcp', { jsonrpc: '2.0', id: 1, method, params }, { accept: 'application/json, text/event-stream' }] as const;
    const asked = {
      order: ['GET', `/data/erp_sales_order/${order.id}`],
      line: ['GET', `/data/erp_sales_order_line/${line}`],
      'fields named': ['GET', `/data/erp_sales_order_line?select=id,price,discount,amount&filter=${filter}`],
      'sorted by price': ['GET', '/data/erp_sales_order_line?sort=price'],
      'filtered by price': ['GET', `/data/erp_sales_order_line?filter=${encodeURIComponent(JSON.stringify({ price: { $gt: 8000 } }))}`],
      'summed up': ['POST', '/data/erp_sales_order_line/aggregate', { aggregations: [{ function: 'sum', field: 'price', alias: 'sum' }] }],
      'export of lines': ['GET', `/data/erp_sales_order_line/export?format=csv&fields=line_number,quantity,price,amount`],
      'export of all fields': ['GET', '/data/erp_sales_order_line/export?format=json'],
      'audit log': ['GET', `/data/sys_audit_log?limit=200`],
      activity: ['GET', `/data/sys_activity?limit=200`],
      'history of the line': ['GET', `/data/erp_sales_order_line/${line}/history`],
      'MCP, the record': rpc('tools/call', { name: 'get_record', arguments: { objectName: 'erp_sales_order_line', recordId: line } }),
      'MCP, a query': rpc('tools/call', { name: 'query_records', arguments: { objectName: 'erp_sales_order_line', limit: 20 } }),
      'MCP, a sum': rpc('tools/call', { name: 'aggregate_records', arguments: { objectName: 'erp_sales_order_line', aggregations: [{ function: 'sum', field: 'price', alias: 'sum' }] } }),
    } as unknown as Record<string, [string, string, unknown?, Record<string, string>?]>;
    const table: Record<string, Record<string, string>> = {};
    for (const [what, request] of Object.entries(asked))
      for (const role of ['sales', 'clerk', 'manager', 'employee'] as const) {
        const { status, text } = await textOf(room.users[role], ...request);
        const refused = status >= 400 || /"isError":\s*true/.test(text);
        (table[what] ??= {})[role] = `${secret.test(text) ? 'PRICE' : 'no price'}${refused ? `, refused (${status} ${text.match(/"code":\s*"?([A-Z_]+|-?\d+)/)?.[1] ?? text.slice(0, 80)})` : ''}`;
      }
    console.table(table);
    for (const [what, seen] of Object.entries(table)) for (const role of ['clerk', 'manager', 'employee']) expect(seen[role], `${role}, ${what}`).not.toContain('PRICE');
    expect(table.line.sales).toContain('PRICE');
  });

  it('a line hook tells what a person saves from what an action writes', async () => {
    // A purchase order may be confirmed without a price (rule 28), and Change Dates writes a line of a confirmed order.
    const { id, lines: [line] } = await room.draftOrder('purchase', { with: 'PAINTCO', lines: [{ item: 'OIL', quantity: 2, price: null }] });
    const press = (button: string) => room.press('erp_purchase_order', button, id, 'purchasing');
    expect(await press('erp_confirm_purchase_order')).toMatchObject({ ok: true });
    await room.create('purchasing', 'erp_supplier_item', { item: room.idOf('OIL'), supplier: room.idOf('PAINTCO'), unit: UNITS.litre, price: 2.5, currency: 'USD' });
    expect(await room.pressTicked('erp_purchase_order_line', 'erp_change_purchase_dates', [line], 'purchasing', { expected_on: day(3) })).toMatchObject({ ok: true });
    const [written] = await room.rows('erp_purchase_order_line', { id: line });
    expect(new Intl.DateTimeFormat('en-CA').format(written.expected_on)).toBe(day(3));
    expect(written.price).toBeNull();
    expect(await press('erp_reopen_purchase_order')).toMatchObject({ ok: true });
    expect(await room.call('purchasing', 'PATCH', `/data/erp_purchase_order_line/${line}`, { quantity: 3 })).toMatchObject({ ok: true });
    expect(Number((await room.rows('erp_purchase_order_line', { id: line }))[0].price)).toBe(2.5);
  });

  it('deleting a sales order line that a purchase order line names', async () => {
    const seller = (await room.app.users(1, 'erp_sales'))[0];
    // Someone who holds both sets. They too may not change a line of a confirmed order.
    const [both] = await room.app.users(1, 'erp_sales');
    const [{ id: user_id }] = await room.app.database.query<{ id: string }>(`select id from sys_user where email = '${both.email}'`);
    const granted = await room.app.owner.call('POST', '/data/sys_user_permission_set', { user_id, permission_set: 'erp_purchasing', valid_until: `${day(30)}T00:00:00Z`, reason: 'Both sides' });
    expect(granted.ok, `${granted.code} ${granted.message}`).toBe(true);
    for (const [who, by] of [['Sales', seller], ['Sales and Purchasing', both]] as const)
      for (const status of ['draft', 'confirmed']) {
        const sold = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2 }] }, by);
        const bought = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 2, sales_order_line: sold.lines[0] }] });
        if (status === 'confirmed') expect(await room.press('erp_purchase_order', 'erp_confirm_purchase_order', bought.id, 'purchasing')).toMatchObject({ ok: true });
        const deleted = await by.call('DELETE', `/data/erp_sales_order_line/${sold.lines[0]}`);
        const [line] = await room.rows('erp_purchase_order_line', { id: bought.lines[0] });
        console.log(`${who}, a ${status} purchase order names it: ${deleted.ok ? 'deleted' : `${deleted.status} ${deleted.code} ${deleted.message}`}; its link is ${line.sales_order_line === null ? 'empty' : 'kept'}`);
        expect([deleted.ok, line.sales_order_line]).toEqual([true, null]);
      }
  });

  it.each([10, 40])('Confirm that waits %s seconds for someone else', async (seconds) => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    const order = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2 }] });
    const holder = new Client({ connectionString: room.app.database.url });
    await holder.connect();
    await holder.query('begin');
    await holder.query(`update erp_stock_balance set on_hand = on_hand where item = '${room.idOf('DESK')}'`);
    const start = performance.now();
    const waited = () => `${Math.round((performance.now() - start) / 100) / 10} s`;
    const pressed = room.press('erp_sales_order', 'erp_confirm_sales_order', order.id, 'sales').then((answer) => ({ answer, after: waited() }));
    await later(seconds * 1_000);
    await holder.query('rollback');
    await holder.end();
    const { answer, after } = await pressed;
    await later(1_000);
    const [{ status }] = await room.rows('erp_sales_order', { id: order.id });
    console.log(`waited for ${seconds} s, answered after ${after}: ${answer.status} ${answer.code ?? 'ok'} ${answer.message ?? ''}. The order is ${status}`);
    expect(status).toBe(answer.ok ? 'confirmed' : 'draft');
    if (!answer.ok) expect(await room.press('erp_sales_order', 'erp_confirm_sales_order', order.id, 'sales')).toMatchObject({ ok: true });
  }, 180_000);

  it('the day of an order is the day where the organization is', async () => {
    for (const timezone of ['Etc/GMT-14', 'Etc/GMT+12']) {
      const { token } = room.app.owner as unknown as { token: string };
      const set = await fetch(`${room.app.origin}/api/settings/localization`, {
        method: 'PUT', headers: { 'content-type': 'application/json', origin: room.app.origin, authorization: `Bearer ${token}` }, body: JSON.stringify({ timezone }),
      });
      expect(set.status, await set.text()).toBe(200);
      const { id } = await room.create('sales', 'erp_sales_order', { customer: room.idOf('NORTH'), currency: 'USD' });
      const { data } = await room.call('sales', 'GET', `/data/erp_sales_order/${id}`);
      const { today, order_date } = data.record ?? data;
      const there = new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(Date.now());
      expect([timezone, String(today).slice(0, 10), String(order_date).slice(0, 10)]).toEqual([timezone, there, there]);
    }
  });

  it("the company's own header on a print survives an upgrade", async () => {
    const { owner, origin } = room.app;
    const app = 'app.objectstack.hoterp';
    const pair = await owner.call('POST', `/packages/${app}/ensure-customization`, {});
    expect(pair.ok, `${pair.status} ${pair.code} ${pair.message}`).toBe(true);
    const page = async (from: string, name: string) => {
      const { token } = owner as unknown as { token: string };
      const json = await (await fetch(`${from}/api/v1/meta/page/${name}`, { headers: { authorization: `Bearer ${token}` } })).json();
      return (json.data ?? json).item ?? json.data ?? json;
    };
    const print = await page(origin, 'erp_sales_order_print');
    const changed = JSON.parse(JSON.stringify(print).replace('Your company, street, postcode and city', 'Maple Lane Furniture, 12 Maple Lane'));
    const saved = await owner.call('PUT', `/meta/page/erp_sales_order_print?package=${app}.custom`, { ...changed, overrides: { package: app, basedOn: '0.1.0' } });
    console.log('header saved:', saved.ok ? 'ok' : `${saved.status} ${saved.code} ${saved.message}`);
    expect(saved.ok).toBe(true);
    const upgraded = await room.app.startAnother('test/trials/orders/next-version/objectstack.config.ts');
    const now = { own: await page(upgraded, 'erp_sales_order_print'), other: await page(upgraded, 'erp_picking_slip') };
    console.log(`after the upgrade: ${now.own.label} / ${now.other.label}`);
    expect(JSON.stringify(now.own)).toContain('12 Maple Lane');
    expect(now.other.label).toContain('next version');
  }, 180_000);
});
