import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { blankets } from '../orders/blanket/acts';
import { runGoods } from '../orders/goods/acts';
import { runOrderroom } from '../orders/orderroom';

/** Blanket orders with several people at once, and over the ways that only the running app has: part 7B of docs/stages/07/design.md. */
describe('Blanket orders on the running app', () => {
  const open = async () => {
    const goods = await runGoods();
    return { ...goods, ...blankets(goods as unknown as Awaited<ReturnType<typeof runOrderroom>>) };
  };
  let room: Awaited<ReturnType<typeof open>>;
  let sellers: User[];
  beforeAll(async () => {
    room = await open();
    sellers = await room.app.users(20, 'erp_sales');
  });
  afterAll(() => room?.close());
  afterEach(() => room.ordersAddUp());

  it('EX-07-43 two orders for the last pieces', async () => {
    for (let round = 0; round < 5; round++) {
      const ba = await room.ba();
      await room.ordered(90);
      const orders = [await room.typed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 10 }] }), await room.typed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 10 }] })];
      expect((await room.costs('sales', orders[1].lines[0])).from).toBe(ba.lines[0]);
      const answers = await allAtOnce(sellers.slice(0, 2), (seller, i) => room.act('sales', 'confirm', orders[i], {}, seller));
      expect(outcomes(answers)).toEqual({ ok: 1, BLANKET_NOT_ENOUGH: 1 });
      expect(answers.find(({ ok }) => !ok)!.message).toContain(`${ba.number} has 0 DESK left of the 100 agreed, and the order would take 10 more.`);
      expect(await room.state('sales', ba)).toEqual({ agreed: 100, taken: 100, left: 0 });
      await room.didBlanket('sales', 'close', ba);
    }
  });

  it('Call Off pressed at the same moment, on the blanket order and on its line, makes one draft', async () => {
    for (let round = 0; round < 5; round++) {
      const ba = await room.ba();
      await room.ordered(55);
      const answers = await allAtOnce(sellers.slice(0, 4), (seller, i) => (i % 2
        ? room.press('erp_blanket_sales_order_line', 'erp_call_off_blanket_sales_order_lines', ba.lines[0], seller, { _selectedIds: ba.lines })
        : room.press('erp_blanket_sales_order', 'erp_call_off_blanket_sales_order', ba.id, seller)));
      expect(outcomes(answers)).toEqual({ ok: 1, NOTHING_TO_CALL_OFF: 3 });
      const [line, ...more] = (await room.rows('erp_sales_order_line', { blanket_order_line: ba.lines[0] })).filter(({ confirmed }) => !confirmed);
      expect([Number(line.quantity), Number(line.price), more]).toEqual([45, 90, []]);
      await room.did('sales', 'confirm', { id: line.sales_order });
      expect(await room.state('sales', ba)).toEqual({ agreed: 100, taken: 100, left: 0 });
      await room.didBlanket('sales', 'close', ba);
    }
  });

  it('twenty people confirm, close and cancel orders of two blanket orders, each naming both in another order, while these are reopened and confirmed', async () => {
    const pair = [await room.ba({ lines: [{ item: 'DESK', quantity: 1000, price: 90 }] }), await room.ba({ lines: [{ item: 'SCREW', quantity: 1000, price: 1 }] })];
    const orders: { id: string; number: string; lines: string[] }[] = [];
    for (let i = 0; i < 20; i++) orders.push(await room.typed('sales', { with: 'NORTH', lines: (i % 2 ? ['DESK', 'SCREW'] : ['SCREW', 'DESK']).map((item) => ({ item, quantity: 5 })) }));
    const refused = new Set(['BLANKET_NOT_ENOUGH', 'DOCUMENT_BUSY']);
    const all = (button: (i: number) => 'confirm' | 'close' | 'cancel') => Promise.all([
      ...sellers.map((seller, i) => room.act('sales', button(i), orders[i], {}, seller)),
      (async () => { for (const press of ['reopen', 'confirm'] as const) expect(await room.pressBlanket('sales', press, pair[0])).toMatchObject({ ok: true }); return { ok: true, status: 200 }; })(),
    ]);
    for (const answer of await all(() => 'confirm')) if (!answer.ok) expect(refused, JSON.stringify(answer)).toContain((answer as { code?: string }).code);
    await room.ordersAddUp();
    // Those that were refused while it was being changed.
    for (const { id } of await room.rows('erp_sales_order', { status: 'draft' })) if (orders.some((order) => order.id === id)) expect(await room.act('sales', 'confirm', { id })).toMatchObject({ ok: true });
    for (const answer of await all((i) => (i % 3 ? 'close' : 'cancel'))) expect(answer, JSON.stringify(answer)).toMatchObject({ ok: true });
    for (const blanket of pair) expect(await room.state('sales', blanket)).toEqual({ agreed: 1000, taken: 0, left: 1000 });
  });

  it('EX-07-46 a contract is not told to a clerk by the running app: API, download, search, audit log, export and MCP', async () => {
    const ask = async (user: User, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const { token } = user as unknown as { token: string };
      const response = await fetch(new URL(path.startsWith('http') || path.startsWith('/api') ? path : `/api/v1${path}`, room.app.origin), {
        method, headers: { 'content-type': 'application/json', origin: room.app.origin, authorization: `Bearer ${token}`, ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      });
      return { status: response.status, text: await response.text() };
    };
    const { sales, clerk, manager, purchasing } = room.users;
    const [name, words] = ['secret-terms-83917.pdf', 'The rebate is 83917'];
    const { data } = JSON.parse((await ask(sales, 'POST', '/storage/upload/presigned', { filename: name, mimeType: 'application/pdf', size: words.length })).text);
    expect((await ask(sales, data.method, data.uploadUrl, words, data.headers)).status).toBeLessThan(300);
    expect((await ask(sales, 'POST', '/storage/upload/complete', { fileId: data.fileId })).status).toBe(200);
    const ba = await room.ba();
    const { id } = await room.create('sales', 'erp_blanket_sales_order_contract', { blanket_sales_order: ba.id, file: data.fileId, note: words });

    const CONTRACT = 'erp_blanket_sales_order_contract';
    const rpc = (tool: string, args: object) => ['POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } }, { accept: 'application/json, text/event-stream' }] as const;
    const file = `/storage/files/${data.fileId}`;
    const asked: Record<string, readonly [string, string, unknown?, Record<string, string>?]> = {
      list: ['GET', `/data/${CONTRACT}`], record: ['GET', `/data/${CONTRACT}/${id}`], download: ['GET', file], address: ['GET', `${file}/url`], preview: ['GET', `${file}/preview`],
      search: ['GET', '/search?q=secret-terms'], 'audit log': ['GET', '/data/sys_audit_log?limit=500'], activity: ['GET', '/data/sys_activity?limit=500'], files: ['GET', '/data/sys_file?limit=500'],
      export: ['GET', `/data/${CONTRACT}/export?format=csv`], 'MCP, the record': rpc('get_record', { objectName: CONTRACT, recordId: id }), 'MCP, a query': rpc('query_records', { objectName: CONTRACT, limit: 20 }),
      'MCP, the blanket order': rpc('get_record', { objectName: 'erp_blanket_sales_order', recordId: ba.id, expand: [CONTRACT] }),
    };
    const table: Record<string, Record<string, string>> = {};
    for (const [what, request] of Object.entries(asked))
      for (const [who, user] of Object.entries({ sales, clerk, manager, purchasing })) {
        const { status, text } = await ask(user, ...request);
        const told = status < 400 && (text.includes(name) || text.includes('83917') || (!what.startsWith('MCP') && text.includes(id)));
        (table[what] ??= {})[who] = `${told ? 'TOLD' : 'nothing'} (${status})`;
      }
    if (process.env.TRIALS) console.table(table);
    for (const [what, answers] of Object.entries(table)) for (const who of ['clerk', 'manager', 'purchasing']) expect([what, who, answers[who]]).toEqual([what, who, expect.stringContaining('nothing')]);
    for (const what of ['list', 'record', 'download', 'MCP, the record']) expect([what, table[what].sales]).toEqual([what, expect.stringContaining('TOLD')]);
    // The address that a download gets works for nobody else for long, and is not given to the clerk at all.
    expect((await ask(clerk, 'GET', `${file}/url`)).status).toBeGreaterThanOrEqual(400);
  });

  it('EX-07-33 one that ended yesterday is not found', async () => {
    const ba = await room.ba({ through: day(-1) });
    const { lines: [today] } = await room.typed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1 }] });
    const { lines: [then] } = await room.typed('sales', { with: 'NORTH', order_date: day(-1), lines: [{ item: 'DESK', quantity: 1 }] });
    expect((await room.costs('sales', today)).from).not.toBe(ba.lines[0]);
    expect((await room.costs('sales', then)).from).toBe(ba.lines[0]);
    await room.didBlanket('sales', 'close', ba);
  });
});
