import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { countroom } from '../counts/countroom';
import { day, UNITS, type Role } from '../fixtures/stock-company';
import { openStockroom } from '../movements/stockroom';

// Refusals that name several things, which a program would be tempted to put together from words.
describe('What HotERP refuses is said to a Chinese reader in Chinese', () => {
  const open = async () => {
    const stockroom = await openStockroom();
    return { ...countroom(stockroom), stack: stockroom.stack, tokens: stockroom.tokens, empty: stockroom.empty, close: stockroom.close };
  };
  let room: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    room = await open();
    // One moment for the whole file: the counts below need two days.
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(`${day(-1)}T09:00:00Z`) });
  });
  afterAll(async () => {
    vi.useRealTimers();
    await room?.close();
  });

  /** What a person with this language in the browser is told. */
  const told = async (language: string, as: Role, path: string, body: unknown) => {
    const response = await room.stack.raw(`/api/v1${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${room.tokens[as]}`, 'accept-language': language },
      body: JSON.stringify(body),
    });
    const { error, ...rest } = (await response.json()) as Record<string, any>;
    const refusal = typeof error === 'object' ? error : { ...rest, message: rest.userMessage ?? error };
    return { status: response.status, code: refusal.declaredCode ?? refusal.code, message: String(refusal.userMessage ?? refusal.message) };
  };
  /**
   * Refuses the same twice, to an English and to a Chinese reader. Both get the same code, as many lines, and the same names and numbers. Without
   * the names, the Chinese has no word in Latin letters. Answers the Chinese lines.
   */
  const inBoth = async (as: Role, path: string, body: unknown, names: string[]) => {
    const [english, chinese] = [await told('en', as, path, body), await told('zh-CN', as, path, body)];
    expect(english.status).toBeGreaterThanOrEqual(400);
    expect(english.status).toBeLessThan(500);
    expect({ ...chinese, message: '' }).toEqual({ ...english, message: '' });
    const numbers = (message: string) => message.match(/\d+(?:[.-]\d+)*/g)?.sort() ?? [];
    expect(numbers(chinese.message)).toEqual(numbers(english.message));
    let words = chinese.message;
    for (const name of [...names].sort((a, b) => b.length - a.length)) {
      expect(chinese.message.split(name).length, name).toBe(english.message.split(name).length);
      words = words.replaceAll(name, '');
    }
    expect(words).not.toMatch(/[a-z]/i);
    expect(chinese.message.split('\n')).toHaveLength(english.message.split('\n').length);
    return chinese.message.split('\n');
  };
  const post = (movement: string) => `/actions/erp_stock_movement/erp_post_movement/${movement}`;
  const postCount = (count: string) => `/actions/erp_stock_count/erp_post_count/${count}`;

  it('when several goods are missing, now or on a past day', async () => {
    await room.empty();
    await room.batch('GLUE', 'L1');
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }, { item: 'GLUE', batch: 'L1', quantity: 5 }], { date: day(-4) });
    const issue = async (date: string | undefined, desks: number, glue: number) =>
      (await room.draft({ type: 'issue', from: 'MAIN', date, lines: [{ item: 'DESK', quantity: desks }, { item: 'GLUE', batch: 'L1', quantity: glue }] })).id;

    expect(await inBoth('clerk', post(await issue(undefined, 11, 6)), { params: {} }, ['DESK', 'GLUE', 'L1', 'MAIN'])).toEqual([
      'MAIN 的 DESK 库存不足：需要 11，现有 10。', 'MAIN 的 GLUE 批次 L1 库存不足：需要 6.000，现有 5.000。', '本次没有过账。',
    ]);
    const before = day(-6);
    expect(await inBoth('clerk', post(await issue(before, 1, 2)), { params: {} }, ['DESK', 'GLUE', 'L1', 'MAIN'])).toEqual([
      `MAIN 的 DESK 在 ${before} 库存不足：当天结存会变成 -1。`, `MAIN 的 GLUE 批次 L1 在 ${before} 库存不足：当天结存会变成 -2.000。`, '本次没有过账。',
    ]);
  });

  it.each([
    { object: 'erp_sales_order_line', by: 'sales', called: '订单' },
    { object: 'erp_purchase_order_line', by: 'purchasing', called: '订单' },
    { object: 'erp_delivery_line', by: 'clerk', called: '发货单' },
    { object: 'erp_purchase_receipt_line', by: 'clerk', called: '收货单' },
    { object: 'erp_purchase_request_line', by: 'employee', called: '采购申请' },
    { object: 'erp_bill_of_materials_line', by: 'production', called: '物料清单' },
    { object: 'erp_work_order_material', by: 'production', called: '生产工单' },
    { object: 'erp_material_issue_line', by: 'production', called: '领料单或退料单' },
  ] as const)('when a line of $object has no document', async ({ object, by, called }) => {
    expect(await inBoth(by, `/data/${object}`, {}, [])).toEqual([
      `这一行没有${called}。如果是在导入文件，说明这一行的“${called}”一栏是空的，或者文件的各列没有对应上：请先指定每一列对应的字段，再开始导入。`,
    ]);
  });

  it('when more is missing than five lines tell', async () => {
    const codes = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'];
    for (const code of codes) room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: UNITS.piece, decimals: 0 })).id);
    const { id } = await room.draft({ type: 'issue', from: 'SHOP', lines: codes.map((item) => ({ item, quantity: 1 })) });
    const lines = await inBoth('clerk', post(id), { params: {} }, ['SHOP', ...codes.slice(0, 5)]);
    expect(lines.slice(5)).toEqual(['另外还有 2 项。', '本次没有过账。']);
  });

  it('when goods have to be counted again', async () => {
    await room.empty();
    const [counting, earlier] = [day(), day(-5)];
    await room.batch('GLUE', 'L1');
    const goods = (quantity: number) => [{ item: 'DESK', quantity }, { item: 'GLUE', batch: 'L1', quantity }];
    await room.receive('MAIN', goods(100), { date: earlier });
    vi.setSystemTime(Date.parse(`${counting}T10:00:00Z`));
    const counted = await room.startCount();
    await room.add(counted.id, 'DESK', 5);
    await room.add(counted.id, 'GLUE', 5, 'L1');
    vi.setSystemTime(Date.parse(`${counting}T11:00:00Z`));
    await room.issue('MAIN', goods(97));
    const names = ['DESK', 'GLUE', 'L1', 'MAIN'];
    expect(await inBoth('manager', postCount(counted.id), { params: {} }, names)).toEqual([
      '请在 MAIN 重新盘点以下物料，因为盘亏的数量超过了现有库存：DESK, GLUE (L1)。',
    ]);
    vi.setSystemTime(Date.parse(`${counting}T11:00:00Z`) + 86_400_000);
    await room.receive('MAIN', goods(100));
    expect(await inBoth('manager', postCount(counted.id), { params: {} }, names)).toEqual([
      `DESK：盘亏的数量超过了 ${counting} 的结存。`, `GLUE (L1)：盘亏的数量超过了 ${counting} 的结存。`, '请在 MAIN 重新盘点以上物料。',
    ]);
    await room.receive('MAIN', goods(1), { reason: 'found' });
    expect(await inBoth('manager', postCount(counted.id), { params: {} }, names)).toEqual([
      '请在 MAIN 重新盘点以下物料，因为盘点后它们又被盘点或更正过，或补录了更早的出入库：DESK, GLUE (L1)。',
    ]);
  });

  it('when a unit is not one of the item, and when a clerk may not post the reason', async () => {
    const receipt = await room.draft({ type: 'receipt', reason: 'found', to: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }] });
    const line = { stock_movement: receipt.id, item: room.idOf('SCREW'), quantity: 1, unit: 'LTR' };
    expect(await inBoth('clerk', '/data/erp_stock_movement_line', line, ['SCREW', 'LTR', 'H87', 'XBX'])).toEqual([
      '第 2 行：LTR 不是 SCREW 的单位代码。请在“单位”中填写以下代码之一：H87, XBX。如果没有需要的单位，请找基础资料管理员添加。',
    ]);
    expect(await inBoth('clerk', post(receipt.id), { params: {} }, [])).toEqual(['原因为“期初库存”“账外发现”“报废”或“其他”的单据，只有库存主管可以过账。']);
  });
});
