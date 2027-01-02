import { beforeAll, describe, expect, it } from 'vitest';
import { billing } from '../costs/suppliers-bills';
import { day } from '../fixtures/stock-company';
import { examples, ok } from './checks';
import type { Conversionroom, Goods } from './conversion-room';

/** Items that become each other, and conversions that are reversed: rules 365, 370 and 371 of docs/stages/07/design.md. The arithmetic of a ring is in test/costs/rings.test.ts. */
describe('What converted items are worth when they are converted back', () => {
  const its = examples();
  let bills: Awaited<ReturnType<typeof billing>>;
  beforeAll(async () => { bills = await billing(its.room); });
  /** `'10 DESK > 10 NEW'`. */
  const convert = (text: string, on = 0, values: Record<string, unknown> = {}) => {
    const [out, into] = text.split(' > ').map((side) => side.split(' + ') as Goods[]);
    return its.room.converted(out, into, { ...(on && { date: day(on) }), ...values });
  };
  const at = (on: number) => ({ date: day(on) });
  const ordered = async (quantity: number, price: number, on: number) => {
    const order = await its.room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity, price }] });
    await its.room.received({ with: 'MILL', date: day(on), lines: [{ for: order.lines[0], quantity }] });
    return order.lines[0];
  };
  const setCost = async (receipt: { id: string }, unit_cost: number) => {
    const [{ id: movement_line }] = await its.room.rows('erp_stock_movement_line', { stock_movement: receipt.id });
    expect(await its.room.postEntry(await its.room.entered({ kind: 'set_cost' }, [{ movement_line, unit_cost }]), 'manager')).toMatchObject(ok);
  };
  /** What the documents of a reason are worth together: 0 when nothing counts as sold. */
  const worthOfReason = async (room: Conversionroom, reason: string) => {
    const ledger = new Set((await room.rows('erp_stock_ledger', { reason })).map(({ id }) => id));
    return (await room.rows('erp_value_ledger')).filter((row) => ledger.has(row.stock_ledger)).reduce((sum, { amount }) => sum + Number(amount), 0);
  };

  it('EX-07-109: a chain on one day', async () => {
    const { room } = its;
    await room.bought('BOARD', 10, 30);
    await convert('10 BOARD > 10 LARGE');
    await convert('10 LARGE > 20 SMALL');
    await room.valued();
    expect(await room.stock('BOARD', 'LARGE', 'SMALL')).toEqual({ BOARD: [0, 0], LARGE: [0, 0], SMALL: [20, 300] });
  });

  it('EX-07-110: half of it back', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100);
    await convert('10 DESK > 10 NEW');
    await convert('4 NEW > 4 DESK');
    await room.valued();
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [4, 400], NEW: [6, 600] });
  });

  it('EX-07-111 and EX-07-112: a ring with stock on both sides, and somebody sells from it', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100, at(-1));
    await room.bought('NEW', 10, 130, at(-1));
    const [there, back] = [await convert('10 DESK > 10 NEW'), await convert('5 NEW > 5 DESK')];
    await room.valued();
    expect([await room.worthOf(there), await room.worthOf(back)]).toEqual([[1060, [1060]], [590, [590]]]);
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [5, 530], NEW: [15, 1770] });
    const sale = await room.sale('DESK', 2);
    await room.valued();
    expect(await room.worth(sale.id, day(0))).toBe(-212);
    expect([await room.worthOf(there), await room.worthOf(back)]).toEqual([[1060, [1060]], [590, [590]]]);
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [3, 318], NEW: [15, 1770] });
  });

  it('EX-07-113: a cent left in a ring', async () => {
    const { room } = its;
    await room.bought('DESK', 1, 100);
    const all = [];
    for (const one of ['1 DESK > 1 NEW', '1 NEW > 1 DESK', '1 DESK > 3 SECOND', '3 SECOND > 3 NEW']) all.push(await convert(one));
    await room.valued();
    expect(await Promise.all(all.map((one) => room.worthOf(one)))).toEqual([[66.67, [66.67]], [33.33, [33.33]], [66.66, [66.66]], [66.66, [66.66]]]);
    expect(await room.stock('DESK', 'NEW', 'SECOND')).toEqual({ DESK: [0, 0], NEW: [3, 100], SECOND: [0, 0] });
  });

  it('EX-07-114: an issue dated back empties the ring', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100, at(-3));
    const [there, back] = [await convert('10 DESK > 10 NEW', -1), await convert('10 NEW > 10 DESK', -1)];
    await room.valued();
    expect((await room.worthWindow(there)).data).not.toHaveProperty('not_known');
    const issue = await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }], { reason: 'own_use', ...at(-3) });
    await room.valued();
    expect(await room.worth(issue.id, day(0))).toBe(-1000);
    expect([await room.worthOf(there), await room.worthOf(back)]).toEqual([[0, [0]], [0, [0]]]);
    for (const one of [there, back]) expect((await room.worthWindow(one)).data).toHaveProperty('not_known');
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [0, 0], NEW: [0, 0] });
  });

  it('EX-07-114, the second case: what was in the ring is lost, and the month says so', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100, at(-3));
    await room.bought('DESK', 5, 100, at(-1));
    const [there, back] = [await convert('15 DESK > 15 NEW', -1), await convert('15 NEW > 10 DESK', -1)];
    await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }], { reason: 'own_use', ...at(-3) });
    await room.valued();
    expect([await room.worthOf(there), await room.worthOf(back)]).toEqual([[500, [0]], [0, [0]]]);
    expect(await room.conversionsInFigures(day(-1))).toBe(-500);
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [0, 0], NEW: [0, 0] });
    const month = await room.call('accounts', 'POST', '/actions/erp_accounts_closing/erp_running_month', { params: {} });
    expect(month).toMatchObject(ok);
    const { from, through, stock } = month.data.figures;
    expect(Number(stock.changes.conversions ?? 0)).toBe(await room.conversionsInFigures(from ?? '2000-01-01', through));
  });

  it('EX-07-114, the third case: another item got a cost from the ring', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100, at(-3));
    await room.bought('DESK', 5, 100, at(-1));
    await convert('15 DESK > 15 NEW', -1);
    await convert('15 NEW > 10 DESK + 5 SECOND', -1, { share_by: 'quantity' });
    await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }], { reason: 'own_use', ...at(-3) });
    await room.valued();
    expect(await room.stock('DESK', 'NEW', 'SECOND')).toEqual({ DESK: [0, 0], NEW: [0, 0], SECOND: [5, 500] });
    expect(await room.conversionsInFigures(day(-1))).toBe(0);
  });

  it.each([false, true])('an empty ring gives nothing to what is left of it once one of its conversions is reversed (the job ran between: %s)', async (between) => {
    const { room } = its;
    await room.bought('DESK', 10, 100, at(-3));
    await room.bought('NEW', 5, 100, at(-1));
    await convert('10 DESK > 10 NEW', -1);
    const second = await convert('15 NEW > 15 SECOND', -1);
    const third = await convert('15 SECOND > 10 DESK', -1);
    if (between) await room.valued();
    await room.issue('MAIN', [{ item: 'DESK', quantity: 10 }], { reason: 'own_use', ...at(-3) });
    if (between) await room.valued();
    await room.bought('DESK', 10, 1);
    await room.undone(third);
    await room.valued();
    expect(await room.worthOf(second)).toEqual([500, [500]]);
    expect(await room.stock('DESK', 'NEW', 'SECOND')).toEqual({ DESK: [0, 0], NEW: [0, 0], SECOND: [15, 500] });
    expect(await room.conversionsInFigures(day(-1), day(0))).toBe(-10);
  });

  it('EX-07-122: ten became a hundred, by mistake', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100, at(-1));
    await room.bought('NEW', 10, 100, at(-1));
    const mistake = await convert('10 DESK > 100 NEW');
    await room.valued();
    await room.undone(mistake);
    await room.valued();
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [10, 1000], NEW: [10, 1000] });
    expect(await room.conversionsInFigures(day(0))).toBe(0);
  });

  it('EX-07-229: reversed days later, and bought dearer since', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100, at(-5));
    const conversion = await convert('10 DESK > 10 NEW', -5);
    await room.bought('NEW', 10, 120, at(-2));
    await room.valued();
    await room.undone(conversion);
    await room.valued();
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [10, 1000], NEW: [10, 1200] });
    expect(await room.conversionsInFigures(day(0))).toBe(0);
  });

  it('EX-07-124: partly sold', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100);
    const conversion = await convert('10 DESK > 10 NEW');
    const sale = await room.sale('NEW', 4);
    const refusal = await room.reverse(conversion);
    expect(refusal.ok).toBe(false);
    expect(refusal.message).toContain('NEW');
    await convert('6 NEW > 6 DESK');
    await room.valued();
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [6, 600], NEW: [0, 0] });
    expect(await room.worth(sale.id, day(0))).toBe(-400);
  });

  it('EX-07-129: goods without a cost in a ring', async () => {
    const { room } = its;
    const receipt = await room.bought('DESK', 5);
    await convert('5 DESK > 5 NEW');
    await convert('2 NEW > 2 DESK');
    await room.valued();
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [2, 0], NEW: [3, 0] });
    expect(await room.withoutCost()).toEqual(['DESK', 'NEW']);
    await setCost(receipt, 80);
    await room.valued();
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [2, 160], NEW: [3, 240] });
    expect(await room.withoutCost()).toEqual([]);
  });

  it('EX-07-129, the other case: goods without a cost come into a ring', async () => {
    const { room } = its;
    await room.bought('BOARD', 6, 20);
    await convert('6 BOARD > 12 SMALL');
    await room.bought('SMALL', 12);
    await convert('24 SMALL > 6 BOARD');
    await room.valued();
    expect(await room.stock('BOARD', 'SMALL')).toEqual({ BOARD: [6, 120], SMALL: [0, 0] });
    expect(await room.withoutCost()).toEqual(['BOARD', 'SMALL']);
  });

  /** Twelve small boards without a price, on a day on which small and large ones become each other. */
  const withoutPrice = async () => {
    const { room } = its;
    await room.bought('BOARD', 6, 20, at(-1));
    await room.bought('SMALL', 10, 2, at(-1));
    await convert('6 BOARD > 12 SMALL');
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SMALL', quantity: 12, price: null }] });
    const receipt = await room.received({ with: 'MILL', date: day(0), lines: [{ for: order.lines[0], quantity: 12 }] });
    await convert('4 SMALL > 3 BOARD');
    return receipt;
  };
  const notBilled = async () => {
    const answer = await its.room.call('accounts', 'POST', '/actions/erp_value_ledger/erp_received_not_billed_on', { params: { day: day(0) } });
    expect(answer.ok, JSON.stringify(answer)).toBe(true);
    return answer.data.total;
  };
  it.each([[false, '24.00 USD'], [true, '20.00 USD']])('goods without a price in a ring are received and not billed at what they came in at (some went back: %s)', async (back, total) => {
    const { room } = its;
    const receipt = await withoutPrice();
    if (back) await room.cameBack('purchase', receipt, { ...room.some(receipt, 2, true), date: day(0) });
    await room.valued();
    expect(await notBilled()).toBe(total);
  });

  it('goods without a price beside a conversion that is no ring', async () => {
    const { room } = its;
    await room.bought('BOARD', 6, 20, at(-1));
    await room.bought('SMALL', 10, 2, at(-1));
    await convert('6 BOARD > 12 SMALL'); // 22 small ones for 140
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SMALL', quantity: 11, price: null }] });
    await room.received({ with: 'MILL', date: day(0), lines: [{ for: order.lines[0], quantity: 11 }] });
    await room.valued();
    expect(await notBilled()).toBe('70.00 USD');
  });

  describe('goods without a price, of which one goes back to the supplier later', () => {
    /** SMALL is received on that day for an order without a price; `on` is when one of the 11 goes back. */
    const received = async (came: number, on: number) => {
      const { room } = its;
      const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SMALL', quantity: 11, price: null }] });
      const receipt = await room.received({ with: 'MILL', date: day(came), lines: [{ for: order.lines[0], quantity: 11 }] });
      return () => room.cameBack('purchase', receipt, { ...room.some(receipt, 1, true), date: day(on) });
    };
    const inStock = async (on: number) => {
      await its.room.bought('BOARD', 6, 20, at(on));
      await its.room.bought('SMALL', 10, 2, at(on));
    };

    it.each([false, true])('beside a conversion whose goods cost more since the bill (the job ran before it: %s)', async (before) => {
      const { room } = its;
      await room.bought('SMALL', 10, 2, at(-5));
      const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'BOARD', quantity: 6, price: 20 }] });
      await room.received({ with: 'MILL', date: day(-5), lines: [{ for: order.lines[0], quantity: 6 }] });
      await convert('6 BOARD > 12 SMALL', -4);
      await (await received(-3, -2))();
      if (before) await room.valued();
      await bills.billed(-1, [{ order_line: order.lines[0], quantity: 6, price: 31 }]);
      await room.valued();
      expect(await notBilled()).toBe('93.64 USD'); // 10 × (20 + 186) ÷ 22
    });

    it('after a ring to which a cost was added', async () => {
      const { room } = its;
      await inStock(-3);
      const conversion = await convert('6 BOARD > 12 SMALL', -2);
      await convert('4 SMALL > 3 BOARD', -2);
      await (await received(-1, 0))();
      const draft = await room.pressed('erp_add_cost_to_conversion', conversion.id, 'accounts');
      expect(await room.call('accounts', 'PATCH', `/data/erp_cost_entry/${draft.data.id}`, { amount: 30, entry_date: day(-1) })).toMatchObject(ok);
      expect(await room.postEntry(draft.data)).toMatchObject(ok);
      await room.valued();
      expect(await notBilled()).toBe('67.24 USD'); // a SMALL is worth 6.7241: 22 of them 20 + 30 + 6 BOARD, 9 BOARD 120 + 4 SMALL
    });

    it.each([
      ['a conversion that is no ring', ['6 BOARD > 12 SMALL'], false, '63.64 USD'],
      ['a ring over a third item', ['6 BOARD > 12 SMALL', '4 SMALL > 4 LARGE', '4 LARGE > 3 BOARD'], false, '20.00 USD'],
      ['a ring that was reversed since', ['6 BOARD > 12 SMALL', '4 SMALL > 3 BOARD'], true, '63.64 USD'],
    ])('on the day of %s', async (_, conversions, reversed, total) => {
      const { room } = its;
      await inStock(-3);
      const back = await received(-2, 0);
      const made = [];
      for (const one of conversions) made.push(await convert(one, -2));
      if (reversed) await room.undone(made.at(-1)!, day(-1));
      await back();
      await room.valued();
      expect(await notBilled()).toBe(total);
    });
  });

  it('goods without a price after an empty ring that began with stock come in at what was known before it', async () => {
    const { room } = its;
    await room.bought('DESK', 15, 100, at(-4));
    await convert('15 DESK > 15 NEW', -2);
    await convert('15 NEW > 5 DESK', -2);
    await room.sale('DESK', 5, day(-3));
    await room.valued();
    await room.earlier(10);
    await room.valued();
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 3, price: null }] });
    await room.received({ with: 'MILL', date: day(-1), lines: [{ for: order.lines[0], quantity: 3 }] });
    await room.valued();
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [3, 300], NEW: [0, 0] });
  });

  it('goods without a price after an empty ring are received and not billed at what was known before it', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100, at(-5));
    await room.bought('DESK', 5, 40, at(-3));
    await convert('15 DESK > 15 NEW', -3);
    await convert('15 NEW > 10 DESK', -3);
    await room.valued();
    await room.sale('DESK', 10, day(-4));
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 3, price: null }] });
    const receipt = await room.received({ with: 'MILL', date: day(-2), lines: [{ for: order.lines[0], quantity: 3 }] });
    await room.cameBack('purchase', receipt, { ...room.some(receipt, 1, true), date: day(-1) });
    await room.valued();
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [2, 200], NEW: [0, 0] });
    expect(await notBilled()).toBe('200.00 USD');
  });

  it('what comes into a ring from an item outside of it', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100);
    await room.bought('CHAIR', 4, 50);
    const [there, back] = [await convert('10 DESK + 4 CHAIR > 10 NEW'), await convert('5 NEW > 5 DESK')];
    await room.valued();
    // With what goes round, x a desk and y a new one: 15x = 1000 + 5y, 10y = 10x + 200.
    expect([await room.worthOf(there), await room.worthOf(back)]).toEqual([[1300, [1300]], [650, [650]]]);
    expect(await room.stock('DESK', 'CHAIR', 'NEW')).toEqual({ DESK: [5, 550], CHAIR: [0, 0], NEW: [5, 650] });
  });

  it('a bill for goods that were converted three times, long after all of it was valued', async () => {
    const { room } = its;
    const line = await ordered(10, 0, -4);
    for (const [i, one] of ['10 DESK > 10 NEW', '10 NEW > 10 SECOND', '10 SECOND > 10 CHAIR'].entries()) await convert(one, i - 3);
    await room.earlier(10);
    await room.valued();
    await room.earlier(10);
    await bills.billed(0, [{ order_line: line, quantity: 10, price: 103 }]);
    await room.valued();
    expect(await room.stock('DESK', 'NEW', 'SECOND', 'CHAIR')).toEqual({ DESK: [0, 0], NEW: [0, 0], SECOND: [0, 0], CHAIR: [10, 1030] });
  });

  it('what the job writes about conversions is nothing new to it', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100, at(-1));
    await convert('10 DESK > 10 NEW');
    await convert('4 NEW > 4 DESK');
    await room.earlier(10);
    await room.valued();
    const looked = async () => (await room.rows('erp_item_cost')).map(({ item, valued_through }) => [room.codeOf(item), String(valued_through)]).sort();
    const before = await looked();
    expect(await room.run()).toBeUndefined();
    expect(await looked()).toEqual(before);
  });

  it('accounts are closed once the items of conversions are valued, and a later bill leaves the closed days as they are', async () => {
    const { room } = its;
    const close = () => room.call('accountsManager', 'POST', '/actions/erp_accounts_closing/erp_close_accounts', { params: { closed_through: day(-2) } });
    try {
      const line = await ordered(10, 100, -4);
      const there = await convert('10 DESK > 10 NEW', -3);
      await convert('4 NEW > 4 DESK', -3);
      await room.closeThrough(day(-2));
      expect(await close()).toMatchObject({ ok: false, code: 'ACCOUNTS_NOT_CLOSED', message: expect.stringMatching(/still being worked out: DESK, NEW\./) });
      await room.valued();
      expect(await close()).toMatchObject({ ok: true, data: { closed: day(-2) } });
      await bills.billed(-1, [{ order_line: line, quantity: 10, price: 110 }]);
      await room.valued();
      expect(await room.worthOf(there, day(-2))).toEqual([1000, [1000]]);
      expect(await room.worthOf(there)).toEqual([1100, [1100]]);
      expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [4, 440], NEW: [6, 660] });
    } finally {
      for (const object of ['erp_accounts_closing', 'erp_stock_closing']) await room.remove(object);
    }
  });

  it.each([false, true])('EX-07-130: a bill for a ring (the job ran before it: %s)', async (before) => {
    const { room } = its;
    const line = await ordered(10, 100, -2);
    await room.bought('NEW', 10, 130, at(-2));
    const [there, back] = [await convert('10 DESK > 10 NEW', -1), await convert('5 NEW > 5 DESK', -1)];
    if (before) await room.valued();
    await bills.billed(0, [{ order_line: line, quantity: 10, price: 103 }]);
    await room.valued();
    expect([await room.worthOf(there, day(-1)), await room.worthOf(back, day(-1))]).toEqual([[1060, [1060]], [590, [590]]]);
    expect([await room.worthOf(there), await room.worthOf(back)]).toEqual([[1084, [1084]], [596, [596]]]);
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [5, 542], NEW: [15, 1788] });
  });

  it('EX-07-131: there and back on two days', async () => {
    const { room } = its;
    const line = await ordered(10, 100, -3);
    const [there, back] = [await convert('10 DESK > 10 NEW', -3), await convert('10 NEW > 10 DESK', -2)];
    await bills.billed(-1, [{ order_line: line, quantity: 10, price: 110 }]);
    await room.valued();
    for (const one of [there, back]) expect([await room.worthOf(one, day(-2)), await room.worthOf(one, day(-1))]).toEqual([[1000, [1000]], [1100, [1100]]]);
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [10, 1100], NEW: [0, 0] });
  });

  it('EX-07-133: reversed, with other stock on its day', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100, at(-5));
    await room.bought('NEW', 10, 130, at(-5));
    const conversion = await convert('10 DESK > 10 NEW', -5);
    await room.valued();
    await room.undone(conversion);
    await room.valued();
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [10, 1000], NEW: [10, 1300] });
    expect(await room.conversionsInFigures(day(0))).toBe(0);
  });

  it('EX-07-230: a ring, and one of its conversions reversed later', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100, at(-2));
    const first = await convert('2 DESK > 3 NEW', -1);
    await convert('5 DESK > 5 NEW', -1);
    await convert('2 NEW > 2 DESK', -1);
    await room.valued();
    expect(await room.worthOf(first, day(-1))).toEqual([195.12, [195.12]]);
    await room.undone(first);
    await room.valued();
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [7, 682.93], NEW: [3, 317.07] });
    expect(await room.conversionsInFigures(day(0))).toBe(0);
  });

  it('EX-07-231: a receipt goes back from an item of a ring', async () => {
    const { room } = its;
    const { lines: [line] } = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
    const receipt = await room.received({ with: 'MILL', date: day(-2), lines: [{ for: line, quantity: 10 }] });
    await room.bought('DESK', 10, 130, at(-1));
    await convert('10 DESK > 10 NEW');
    await convert('5 NEW > 5 DESK');
    await room.cameBack('purchase', receipt, room.some(receipt, 4));
    await room.valued();
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [11, 1306.25], NEW: [5, 593.75] });
    expect(await worthOfReason(room, 'returned_to_supplier')).toBeCloseTo(-400, 5);
  });

  it('goods without a price go back, some on the day they came into a ring and the rest later, and another receipt of that later day is reversed', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100, at(-4));
    await room.bought('NEW', 10, 50, at(-4));
    const { lines: [line] } = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: null }] });
    const receipt = await room.received({ with: 'MILL', date: day(-3), lines: [{ for: line, quantity: 10 }] });
    await convert('2 DESK > 3 NEW', -3);
    await convert('2 NEW > 2 DESK', -3);
    await room.cameBack('purchase', receipt, { ...room.some(receipt, 3, true), date: day(-3) });
    await room.cameBack('purchase', receipt, { ...room.some(receipt, 7, true), date: day(-2) });
    const other = await room.bought('DESK', 1, 100, at(-2));
    // So that the next run finds only the reversal new.
    await room.earlier(10);
    await room.valued();
    // 19 × DESK = 1,700.00 + 2 × NEW and 13 × NEW = 500.00 + 2 × DESK: the first 3 are worth 285.19, and the 7 came in at 700.00.
    expect(await worthOfReason(room, 'returned_to_supplier')).toBeCloseTo(-985.19, 5);
    await room.earlier(10);
    await room.reversedMovement(other);
    await room.valued();
    expect(await worthOfReason(room, 'returned_to_supplier')).toBeCloseTo(-985.19, 5);
  });

  it('EX-07-233: found after a ring', async () => {
    const { room } = its;
    await room.bought('DESK', 1, 100, at(-1));
    for (const how of ['1 DESK > 1 NEW', '1 NEW > 1 DESK', '1 DESK > 3 SMALL', '3 SMALL > 3 NEW']) await convert(how, -1);
    await room.valued();
    await room.receive('MAIN', [{ item: 'DESK', quantity: 30 }], { reason: 'found' });
    await room.valued();
    expect(await room.stock('DESK')).toEqual({ DESK: [30, 1999.95] });
  });

  it('EX-07-237: what came and went on the day of a ring', async () => {
    const { room } = its;
    await room.bought('DESK', 1, 100, at(-1));
    for (const how of ['1 DESK > 1 NEW', '1 NEW > 1 DESK', '1 DESK > 3 SMALL', '3 SMALL > 3 NEW']) await convert(how, -1);
    await room.valued();
    await room.receive('MAIN', [{ item: 'DESK', quantity: 30 }], { reason: 'found' });
    await room.reversedMovement(await room.bought('DESK', 1, 50));
    await room.valued();
    expect(await room.stock('DESK')).toEqual({ DESK: [30, 1999.95] });
  });

  it('EX-07-235: what is left of a ring goes back to the supplier', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100, at(-3));
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
    const receipt = await room.received({ with: 'MILL', date: day(-2), lines: [{ for: order.lines[0], quantity: 10 }] });
    const both = [await convert('20 DESK > 20 NEW'), await convert('20 NEW > 10 DESK')];
    await room.cameBack('purchase', receipt, room.some(receipt, 10));
    await room.valued();
    for (const one of both) {
      expect(await room.worthOf(one)).toEqual([4000, [4000]]);
      expect((await room.worthWindow(one)).data).not.toHaveProperty('not_known');
    }
    expect(await worthOfReason(room, 'returned_to_supplier')).toBeCloseTo(-2000, 5);
    expect(await room.conversionsInFigures(day(0))).toBe(0);
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [0, 0], NEW: [0, 0] });
  });

  it('EX-07-221: undone at once, in a ring', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 1000);
    await convert('10 DESK > 10 NEW');
    await room.undone(await convert('10 NEW > 5 DESK'));
    await convert('10 NEW > 2 DESK');
    await room.valued();
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [2, 10000], NEW: [0, 0] });
    expect(await room.conversionsInFigures(day(0))).toBe(0);
  });

  it('EX-07-222: a receipt undone at once, in a ring', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 1000);
    await room.reversedMovement(await room.bought('DESK', 5, 2000));
    await convert('10 DESK > 10 NEW');
    await convert('10 NEW > 2 DESK');
    await room.valued();
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [2, 10000], NEW: [0, 0] });
  });

  it('EX-07-223: a sale undone at once, in a ring', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 130, at(-1));
    await convert('10 DESK > 2 NEW');
    await convert('2 NEW > 3 DESK');
    await room.reversedMovement(await room.sale('DESK', 3));
    await room.valued();
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [3, 1300], NEW: [0, 0] });
    expect(await worthOfReason(room, 'sale')).toBeCloseTo(0, 5);
  });

  it('EX-07-224: undone, and nothing else there but the ring', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100);
    await room.undone(await convert('2 DESK > 3 NEW'));
    await convert('5 DESK > 5 NEW');
    await convert('2 NEW > 2 DESK');
    await room.valued();
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [7, 700], NEW: [3, 300] });
    expect(await room.conversionsInFigures(day(0))).toBe(0);
  });

  it('EX-07-225: a sale brought back, and the conversion reversed later', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100, at(-1));
    const conversion = await convert('10 DESK > 10 NEW', -1);
    await room.reversedMovement(await room.sale('NEW', 2, day(-1)), day(-1));
    await room.undone(conversion);
    await room.valued();
    expect(await room.stock('DESK', 'NEW')).toEqual({ DESK: [10, 1000], NEW: [0, 0] });
    expect(await worthOfReason(room, 'sale')).toBeCloseTo(0, 5);
    expect(await room.conversionsInFigures(day(0))).toBe(0);
  });

  it('EX-07-226: an offcut goes back into use', async () => {
    const { room } = its;
    await room.bought('BOARD', 10, 30);
    await room.converted(['10 BOARD'], [['4 LARGE', { share: 1 }], ['2 SMALL', { share: 0 }]], { share_by: 'shares' });
    await convert('2 SMALL > 1 BOARD');
    await room.valued();
    expect(await room.stock('LARGE', 'BOARD', 'SMALL')).toEqual({ LARGE: [4, 272.73], BOARD: [1, 27.27], SMALL: [0, 0] });
    expect(await room.withoutCost()).toEqual([]);
  });
});
