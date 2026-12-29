import { beforeAll, describe, expect, it } from 'vitest';
import { billing } from '../costs/suppliers-bills';
import { day } from '../fixtures/stock-company';
import { examples, ok } from './checks';

/** Rule 372 of docs/stages/07/design.md. */
describe('Conversion Costs', () => {
  const its = examples();
  let bills: Awaited<ReturnType<typeof billing>>;
  beforeAll(async () => { bills = await billing(its.room); });

  it('EX-07-227: what conversions cost', async () => {
    const { room } = its;
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
    // One day earlier than the example, because nothing can be reversed on a day that is yet to come.
    const [before, on] = [day(-2), day(-1)];
    await room.received({ with: 'MILL', date: before, lines: [{ for: order.lines[0], quantity: 10 }] });
    await room.bought('CHAIR', 10, 40, { date: before });
    const all = [];
    for (const [out, into] of [['1 DESK', '1 CHAIR'], ['2 DESK', '4 CHAIR'], ['4 DESK', '5 CHAIR'], ['1 DESK', '6 CHAIR'], ['1 DESK', '1 NEW']]) all.push(await room.converted([out], [into], { date: on }));
    all.push(await room.converted(['1 DESK'], [['2 CHAIR', { share: 0 }], ['1 OLD', { share: 1 }]], { date: on, share_by: 'shares' }));
    const [one, two, four, six, fresh, offcut] = all.map(({ number }) => number);
    const opened = async (from = on, to = from) => {
      const report = await room.costsReport({ from_date: from, to_date: to });
      expect(report).toMatchObject(ok);
      return report.data;
    };
    const compared = ({ compared }: { compared: Record<string, unknown>[] }) => compared.map(({ conversion, item, came_in_at, worth_before, times_before }) => [conversion, item, came_in_at, worth_before, times_before]);
    const others = ({ others }: { others: Record<string, unknown>[] }) => others.map(({ conversion, item, came_in_at }) => [conversion, item, came_in_at]);

    expect(await opened()).toMatchObject({ not_valued: 7, compared: [], others: [] });
    await room.valued();
    const first = await opened();
    expect(first).not.toHaveProperty('not_valued');
    expect(compared(first)).toEqual([[one, 'CHAIR', 100, 40, 2.5], [six, 'CHAIR', 16.66667, 40, 0.42], [four, 'CHAIR', 80, 40, 2], [two, 'CHAIR', 50, 40, 1.25], [offcut, 'CHAIR', 0, 40, 0]]);
    expect(others(first)).toEqual([[fresh, 'NEW', 100], [offcut, 'OLD', 100]]);

    await bills.billed(-2, [{ order_line: order.lines[0], quantity: 10, price: 130 }]);
    await room.valued();
    const second = await opened();
    expect(compared(second)).toEqual([[one, 'CHAIR', 130, 40, 3.25], [four, 'CHAIR', 104, 40, 2.6], [six, 'CHAIR', 21.66667, 40, 0.54], [two, 'CHAIR', 65, 40, 1.63], [offcut, 'CHAIR', 0, 40, 0]]);
    expect(others(second)).toEqual([[fresh, 'NEW', 130], [offcut, 'OLD', 130]]);

    await room.undone(all[0], day(0));
    await room.valued();
    for (const report of [await opened(), await opened(day(0)), await opened(on, day(0))]) {
      expect(JSON.stringify(report)).not.toContain(one);
      expect(report).not.toHaveProperty('not_valued');
    }
    expect(compared(await opened()).map(([number]) => number)).toEqual([four, six, two, offcut]);
    expect(compared((await room.costsReport({ from_date: on, item: room.idOf('CHAIR') })).data)).toHaveLength(4);
    expect((await room.costsReport({ from_date: day(0), to_date: on })).code).toBe('PERIOD_BACKWARDS');
  });

  it('worth before is the last known cost when nothing was left, and nothing of the day itself', async () => {
    const { room } = its;
    await room.bought('CHAIR', 4, 40, { date: day(-5) });
    await room.sale('CHAIR', 4, day(-4));
    await room.bought('DESK', 5, 100, { date: day(-2) });
    await room.bought('CHAIR', 1, 500, { date: day(-1) });
    await room.converted(['1 DESK'], ['1 CHAIR'], { date: day(-1) });
    await room.valued();
    const { data } = await room.costsReport({ from_date: day(-1), to_date: day(-1) });
    expect(data.compared).toMatchObject([{ item: 'CHAIR', came_in_at: 100, worth_before: 40, times_before: 2.5 }]);
  });

  it('worth before is what was known before a ring that is empty', async () => {
    const { room } = its;
    await room.bought('DESK', 10, 100, { date: day(-5) });
    await room.reversedMovement(await room.bought('DESK', 1, 70, { date: day(-5) }), day(-4));
    await room.bought('DESK', 5, 40, { date: day(-3) });
    await room.converted(['15 DESK'], ['15 NEW'], { date: day(-3) });
    await room.converted(['15 NEW'], ['10 DESK'], { date: day(-3) });
    await room.sale('DESK', 10, day(-4));
    await room.bought('CHAIR', 1, 60, { date: day(-2) });
    await room.converted(['1 CHAIR'], ['1 DESK'], { date: day(-1) });
    await room.valued();
    const { data } = await room.costsReport({ from_date: day(-1), to_date: day(-1) });
    expect(data.compared).toMatchObject([{ item: 'DESK', came_in_at: 60, worth_before: 100 }]);
    // An item that a version before valued is valued once more, and not at every run of the job.
    for (const { id } of await room.rows('erp_item_cost')) await room.write('erp_item_cost', { id, returns_counted: null });
    await room.valued();
    expect((await room.rows('erp_item_cost')).filter(({ returns_counted }) => !returns_counted)).toEqual([]);
  });

  it('worth before on each of two days', async () => {
    const { room } = its;
    await room.bought('CHAIR', 10, 40, { date: day(-4) });
    await room.bought('DESK', 5, 100, { date: day(-4) });
    for (const on of [-2, -1]) await room.converted(['1 DESK'], ['1 CHAIR'], { date: day(on) });
    await room.valued();
    const { data } = await room.costsReport({ from_date: day(-2), to_date: day(-1) });
    expect(data.compared.map(({ worth_before }: Record<string, unknown>) => worth_before)).toEqual([40, 45.45455]);
  });

  it('EX-07-227: who may open it', async () => {
    const { room } = its;
    expect((await room.costsReport({}, 'clerk')).ok).toBe(false);
    expect((await room.costsReport({}, 'purchasing')).ok).toBe(false);
    // Somebody who keeps stock and buys as well sees no costs either, on the screen or by calling the action.
    const email = 'both@example.com';
    (room.tokens as Record<string, string>)[email] = await room.stack.signUp(email);
    const [{ id: user_id }] = await room.stack.rows('sys_user', { email });
    for (const permission_set of ['erp_stock_clerk', 'erp_purchasing']) await room.stack.seed('sys_user_permission_set', [{ user_id, permission_set }]);
    const both = email as 'clerk';
    expect((await room.costsReport({}, both)).ok).toBe(false);
    const { id } = await room.drafted(['1 DESK'], ['1 CHAIR'], {}, both);
    expect((await room.worthWindow({ id }, both)).ok).toBe(false);
    for (const by of ['manager', 'seesCosts', 'accountsManager'] as const) expect(await room.costsReport({}, by)).toMatchObject(ok);
  });
});
