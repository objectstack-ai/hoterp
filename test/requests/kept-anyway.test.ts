import { afterAll, beforeAll, expect, it, describe } from 'vitest';
import type { Role } from '../fixtures/stock-company';
import { openOrderroom } from '../orders/orderroom';
import { requesting } from './acts';

type Row = Record<string, any>;
/** Who reads purchase orders and may not open somebody else's request, and who may: Production reads orders because part 4B of stage 4 is installed here. */
const WITHOUT: Role[] = ['sales', 'clerk', 'manager', 'accounts', 'accountsManager'];
const WITH: Role[] = ['purchasing', 'production'];

/** Rule 46 of docs/stages/02/design.md, and *Who may do what* of stages 2, 3 and 4 (part 4B). */
describe('EX-02-156 confirmed anyway: what the order keeps, and who reads it', () => {
  const open = async () => {
    const room = await openOrderroom();
    return { ...room, ...requesting(room) };
  };
  let room: Awaited<ReturnType<typeof open>>;
  let request: { id: string; number: string; lines: string[] };
  let [a, b, c] = [] as unknown as { id: string; number: string; lines: string[] }[];
  const confirm = (order: typeof a, params: Row = {}) => room.press('erp_purchase_order', 'erp_confirm_purchase_order', order.id, 'purchasing', params);
  const orderOf = (lines: [item: string, quantity: number, line: string][]) =>
    room.draftOrder('purchase', { with: 'MILL', lines: lines.map(([item, quantity, purchase_request_line]) => ({ item, quantity, purchase_request_line })) } as never);

  beforeAll(async () => {
    room = await open();
    await room.empty();
    room.know('CHAIR', (await room.create('masterData', 'erp_item', { code: 'CHAIR', name: 'Chair', base_unit: 'H87', decimals: 0 })).id);
    // No number of one kind is part of another one's, so what is looked for below is the request.
    for (let i = 0; i < 6; i++) await room.wanted([['DESK', 1]]);
    request = await room.requested([['DESK', 10], ['CHAIR', 6]]);
    const [desks, chairs] = request.lines;
    a = await orderOf([['DESK', 10, desks]]);
    expect(await confirm(a)).toMatchObject({ ok: true });
    b = await orderOf([['DESK', 8, desks], ['CHAIR', 6, chairs], ['DESK', 4, desks]]);
    c = await orderOf([['DESK', 5, desks]]);
    // Somebody takes the request off line 2 and puts it back: the history of the line has both.
    for (const purchase_request_line of [null, chairs]) expect(await room.call('purchasing', 'PATCH', `/data/erp_purchase_order_line/${b.lines[1]}`, { purchase_request_line })).toMatchObject({ ok: true });
  });
  afterAll(() => room?.close());

  it('rows 1 and 2: the message names the request and the lines of the order, and Confirm Anyway confirms it', async () => {
    const answer = await confirm(b);
    expect(answer).toMatchObject({ ok: false, status: 409, code: 'ORDERED_TWICE' });
    expect(answer.message).toBe([
      `Line 1 of ${request.number} asks for 10 DESK (piece). Ordered already: ${a.number}: 10. This order asks for 12 (its lines: 1, 3). These drafts ask for it too: ${c.number}: 5.`,
      'Nothing was confirmed. Lower the quantity or take the request off the line. If all of it is wanted all the same, tick Confirm Anyway.',
    ].join('\n'));
    const inChinese = await room.stack.raw(`/api/v1/actions/erp_purchase_order/erp_confirm_purchase_order/${b.id}`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${room.tokens.purchasing}`, 'accept-language': 'zh-Hans' }, body: JSON.stringify({ params: {} }),
    });
    expect(await inChinese.text()).toContain(`${request.number} 第 1 行申请 10 DESK（件）。已经订购：${a.number}: 10。这张订单要订 12（第 1, 3 行）。这些草稿也要为它订购：${c.number}: 5。`);
    expect(await confirm(b, { confirm_anyway: true })).toMatchObject({ ok: true });
    expect(await Promise.all(request.lines.map(room.stillAsked))).toEqual([[22, 0], [6, 0]]);
  });

  it.each([...WITHOUT, ...WITH])('rows 3 to 5: %s reads what the order keeps, by its own lines', async (by) => {
    const { data: { record } } = await room.call(by, 'GET', `/data/erp_purchase_order/${b.id}`);
    expect(record).toMatchObject({ ordered_already: `1, 3 · DESK: ${a.number}: 10`, drafts_asking_too: `1, 3 · DESK: ${c.number}: 5` });
    const [{ id: purchaser }] = await room.rows('sys_user', { email: 'purchasing@example.com' });
    expect(record.confirmed_anyway_by?.id ?? record.confirmed_anyway_by).toBe(purchaser);
    expect(record.confirmed_anyway_at).toBeTruthy();
  });

  it.each([...WITHOUT, ...WITH])('rows 4 and 5: whether %s gets from the line to the request', async (by) => {
    for (const [i, line] of [request.lines[0], request.lines[1], request.lines[0]].entries()) {
      const { data: { record } } = await room.call(by, 'GET', `/data/erp_purchase_order_line/${b.lines[i]}`);
      expect(record.purchase_request_line?.id ?? record.purchase_request_line).toBe(line);
      expect((await room.call(by, 'GET', `/data/erp_purchase_request_line/${line}`)).ok).toBe(WITH.includes(by));
    }
  });

  it.each(WITHOUT)('row 4: the number of the request stands nowhere for %s', async (by) => {
    const filter = (values: unknown) => encodeURIComponent(JSON.stringify(values));
    const read = async (path: string) => {
      const { ok, status, data } = await room.call(by, 'GET', path);
      expect(ok, `${path}: ${status}`).toBe(true);
      return JSON.stringify(data);
    };
    const order = await read(`/data/erp_purchase_order/${b.id}`);
    const lines = await read(`/data/erp_purchase_order_line?filter=${filter({ purchase_order: b.id })}`);
    const history = await read(`/data/sys_activity?limit=500&filter=${filter({ record_id: b.id })}`);
    expect(history).toContain('confirmed_anyway_at'); // it is the history of that Confirm
    const ofLines = await read(`/data/sys_activity?limit=500&filter=${filter({ record_id: { $in: b.lines } })}`);
    const linked = await read('/data/erp_purchase_order_line?expand=purchase_request_line');
    for (const said of [order, lines, history, ofLines, linked]) expect(said).not.toContain(request.number);
    expect((await room.call(by, 'GET', `/search?q=${request.number}`)).data).toMatchObject({ hits: [] });
    for (const field of ['ordered_already', 'drafts_asking_too']) {
      const { data } = await room.call(by, 'GET', `/data/erp_purchase_order?filter=${filter({ [field]: { $contains: request.number } })}`);
      expect(data.records, field).toEqual([]);
    }
    const { data } = await room.call(by, 'GET', `/data/erp_purchase_order?filter=${filter({ ordered_already: { $contains: a.number } })}`);
    expect((data.records as Row[]).map(({ id }) => id)).toEqual([b.id]);
  });

  it('row 4: nor in the exports of the stock manager', async () => {
    const exported = async (object: string) => {
      const response = await room.stack.apiAs(room.tokens.manager, 'GET', `/data/${object}/export?format=csv`);
      expect(response.status).toBe(200);
      return response.text();
    };
    const [orders, lines] = [await exported('erp_purchase_order'), await exported('erp_purchase_order_line')];
    expect(orders).toContain(`1, 3 · DESK: ${a.number}: 10`);
    expect(lines).toContain('DESK');
    for (const file of [orders, lines]) expect(file).not.toContain(request.number);
  });

  it('several orders stand behind one another, and each line of a request on a line of its own, by the lines of the order', async () => {
    const wanted = await room.requested([['DESK', 10], ['CHAIR', 6]]);
    const [desks, chairs] = wanted.lines;
    const first = await orderOf([['DESK', 10, desks], ['CHAIR', 6, chairs]]);
    expect(await confirm(first)).toMatchObject({ ok: true });
    const second = await orderOf([['DESK', 2, desks]]);
    expect(await confirm(second, { confirm_anyway: true })).toMatchObject({ ok: true });
    const drafts = [await orderOf([['DESK', 5, desks]]), await orderOf([['DESK', 3, desks], ['CHAIR', 1, chairs]])];
    const last = await orderOf([['CHAIR', 2, chairs], ['DESK', 1, desks], ['DESK', 4, desks]]);
    expect(await confirm(last, { confirm_anyway: true })).toMatchObject({ ok: true });
    const { data: { record } } = await room.call('sales', 'GET', `/data/erp_purchase_order/${last.id}`);
    expect(record.ordered_already).toBe(`1 · CHAIR: ${first.number}: 6\n2, 3 · DESK: ${first.number}: 10, ${second.number}: 2`);
    expect(record.drafts_asking_too).toBe(`1 · CHAIR: ${drafts[1]!.number}: 1\n2, 3 · DESK: ${drafts[0]!.number}: 5, ${drafts[1]!.number}: 3`);
  });
});
