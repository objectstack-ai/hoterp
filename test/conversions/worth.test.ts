import { beforeAll, describe, expect, it } from 'vitest';
import { billing } from '../costs/suppliers-bills';
import { day } from '../fixtures/stock-company';
import { examples, ok, refused } from './checks';
import type { Goods } from './conversion-room';

const shares = { share_by: 'shares' } as const;
const quantity = { share_by: 'quantity' } as const;

describe('What converted items are worth', () => {
  const its = examples();
  let bills: Awaited<ReturnType<typeof billing>>;
  beforeAll(async () => { bills = await billing(its.room); });
  const cut = async (into: Goods[], values: Record<string, unknown>) => {
    await its.room.bought('BOARD', 10, 30);
    const conversion = await its.room.converted(['10 BOARD'], into, values);
    await its.room.valued();
    return conversion;
  };
  const addedCost = async (conversion: { id: string }, amount: number) => {
    const { room } = its;
    const draft = await room.pressed('erp_add_cost_to_conversion', conversion.id, 'accounts');
    expect(draft).toMatchObject(ok);
    expect(await room.call('accounts', 'PATCH', `/data/erp_cost_entry/${draft.data.id}`, { amount })).toMatchObject(ok);
    expect(await room.postEntry(draft.data)).toMatchObject(ok);
    return draft.data as { id: string };
  };

  it('EX-07-102: a new code', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100);
    await room.converted(['10 DESK'], ['10 NEW']);
    await room.valued();
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [0, 0], NEW: [10, 1000] });
  });

  it.each([[3, 1], [75, 25]])('EX-07-103: cut by the shares %i and %i', async (large, small) => {
    const { room } = its;
    const conversion = await cut([['10 LARGE', { share: large }], ['20 SMALL', { share: small }]], shares);
    expect(await room.worthOf(conversion)).toEqual([300, [225, 75]]);
    const page = await room.call('clerk', 'POST', '/data/erp_conversion_line/query', { where: { conversion: conversion.id, side: 'in' }, orderBy: [{ field: 'line_number', order: 'asc' }] });
    expect(page.data.records.map(({ share_percentage }: { share_percentage: unknown }) => Number(share_percentage))).toEqual([75, 25]);
  });

  it('EX-07-104: cut by quantity', async () => {
    expect(await its.room.worthOf(await cut(['10 LARGE', '20 SMALL'], quantity))).toEqual([300, [100, 200]]);
  });

  it('EX-07-106: offcuts for nothing', async () => {
    const { room } = its;
    expect(await room.worthOf(await cut([['10 LARGE', { share: 1 }], ['20 SMALL', { share: 0 }]], shares))).toEqual([300, [300, 0]]);
    expect(await room.stock('LARGE', 'SMALL')).toEqual({ LARGE: [10, 300], SMALL: [20, 0] });
    expect(await room.withoutCost()).toEqual([]);
  });

  it('EX-07-107: a cent that does not divide', async () => {
    const { room } = its;
    await room.bought('BOARD', 1, 100);
    const conversion = await room.converted(['1 BOARD'], ['1 LARGE', '1 SMALL', '1 SECOND'], quantity);
    await room.valued();
    expect(await room.worthOf(conversion)).toEqual([100, [33.33, 33.34, 33.33]]);
  });

  it.each([false, true])('EX-07-108: the bill comes later (the job ran before it: %s)', async (before) => {
    const { room } = its;
    const { line } = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 100 }] }).then((order) => ({ line: order.lines[0] }));
    await room.received({ with: 'MILL', date: day(-5), lines: [{ for: line, quantity: 10 }] });
    const conversion = await room.converted(['10 DESK'], ['10 NEW'], { date: day(-3) });
    const sale = await room.sale('NEW', 4, day(-2));
    if (before) await room.valued();
    await bills.billed(-1, [{ order_line: line, quantity: 10, price: 110 }]);
    await room.valued();
    expect([await room.worthOf(conversion, day(-3)), await room.worthOf(conversion, day(-2)), await room.worthOf(conversion, day(-1))]).toEqual([[1000, [1000]], [1000, [1000]], [1100, [1100]]]);
    expect([await room.worth(sale.id, day(-2)), await room.worth(sale.id, day(-1))]).toEqual([-400, -440]);
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [0, 0], NEW: [6, 660] });
    // DESK on each day from the conversion on.
    const rows = await room.rows('erp_stock_ledger', { item: room.idOf('DESK') });
    const values = (await room.rows('erp_value_ledger')).filter((row) => rows.some(({ id }) => id === row.stock_ledger));
    for (const on of [-3, -2, -1, 0]) expect(values.filter((row) => String(row.value_date).slice(0, 10) <= day(on)).reduce((sum, { amount }) => sum + Number(amount), 0)).toBeCloseTo(0, 5);
  });

  it('EX-07-115: a cost that is missing', async () => {
    const { room } = its;
    const receipt = await room.bought('DESK', 5);
    await room.converted(['5 DESK'], ['5 NEW']);
    await room.valued();
    expect(await room.withoutCost()).toEqual(['DESK', 'NEW']);
    const [{ id: movement_line }] = await room.rows('erp_stock_movement_line', { stock_movement: receipt.id });
    expect(await room.postEntry(await room.entered({ kind: 'set_cost' }, [{ movement_line, unit_cost: 80 }]), 'manager')).toMatchObject(ok);
    await room.valued();
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [0, 0], NEW: [5, 400] });
    expect(await room.withoutCost()).toEqual([]);
  });

  it('what came in for nothing from goods without a cost lacks none', async () => {
    const { room } = its;
    await room.bought('BOARD', 10);
    await room.converted(['10 BOARD'], [['10 LARGE', { share: 1 }], ['20 SMALL', { share: 0 }]], shares);
    await room.valued();
    expect(await room.withoutCost()).toEqual(['BOARD', 'LARGE']);
  });

  it.each([false, true])('EX-07-121 and EX-07-135: work to be paid, and the conversion reversed after it (the job ran between: %s)', async (between) => {
    const { room } = its;
    const conversion = await cut([['10 LARGE', { share: 3 }], ['20 SMALL', { share: 1 }]], shares);
    const entry = await addedCost(conversion, 30);
    expect(await room.shares(entry)).toEqual([22.5, 7.5]);
    if (between) {
      await room.valued();
      expect(await room.stock('LARGE', 'SMALL')).toEqual({ LARGE: [10, 247.5], SMALL: [20, 82.5] });
      expect((await room.worthWindow(conversion)).data.in.map(({ value, extra }: Record<string, string>) => [value, extra])).toEqual([[expect.stringContaining('225.00'), expect.stringContaining('22.50')], [expect.stringContaining('75.00'), expect.stringContaining('7.50')]]);
    }
    await room.undone(conversion);
    await room.valued();
    expect(await room.stock('BOARD', 'LARGE', 'SMALL')).toEqual({ BOARD: [10, 300], LARGE: [0, 0], SMALL: [0, 0] });
    const gone = await room.rows('erp_cost_entry_line', { goods_gone: true });
    expect(gone.map(({ share }) => Number(share)).sort()).toEqual([22.5, 7.5]);
    expect(await room.pressed('erp_add_cost_to_conversion', conversion.id, 'accounts')).toMatchObject(refused('CONVERSION_NOT_IN_FORCE', conversion.number));
  });

  it.each([['and a later bill changes what went out', 110, true], ['and nothing changes', 100, false]])('the window of a reversed conversion, %s (rule 370)', async (_, price, says) => {
    const { room } = its;
    const { lines: [line] } = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
    await room.received({ with: 'MILL', date: day(-5), lines: [{ for: line, quantity: 10 }] });
    const conversion = await room.converted(['10 DESK'], ['10 NEW'], { date: day(-3) });
    await room.valued();
    await room.undone(conversion, day(-2));
    await room.valued();
    await bills.billed(-1, [{ order_line: line, quantity: 10, price }]);
    await room.valued();
    const { data } = await room.worthWindow(conversion);
    expect('stays' in data).toBe(says);
    expect(data.went_out === data.came_in).toBe(!says);
    expect(data.came_in).toContain('1,000.00');
  });

  it('an added cost that is reversed takes back what each line got', async () => {
    const { room } = its;
    const conversion = await cut([['10 LARGE', { share: 3 }], ['20 SMALL', { share: 1 }]], shares);
    const entry = await addedCost(conversion, 30);
    await room.valued();
    expect(await room.reverseEntry(entry)).toMatchObject(ok);
    await room.valued();
    expect(await room.stock('LARGE', 'SMALL')).toEqual({ LARGE: [10, 225], SMALL: [20, 75] });
  });
});
