import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { countroom } from '../counts/countroom';
import { openCosts } from './costs-office';

/** Rule 77 of docs/stages/03/design.md: *Reverse* of a receipt says on which day the right one belongs, when goods have left since and there was nothing else of them on that day. */
describe('Reverse of a receipt that was a mistake', () => {
  const open = async () => {
    const room = await openCosts();
    return { ...room, ...countroom(room) };
  };
  let room: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    room = await open();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    await room.addsUp();
    await room.valuesAddUp();
  });

  const desks = (quantity: number, unit_cost?: number) => [{ item: 'DESK', quantity, ...(unit_cost && { unit_cost }) }];
  const came = (ago: number, quantity = 10, more: Record<string, unknown> = {}) => room.receive('MAIN', desks(quantity, 20), { date: day(-ago), ...more });
  const left = (ago: number, quantity = 4) => room.issue('MAIN', desks(quantity), { date: day(-ago) });
  const reverse = async ({ id }: { id: string }) => {
    const answer = await room.press('erp_stock_movement', 'erp_reverse_movement', id, 'manager');
    expect(answer).toMatchObject({ ok: true });
    const { outcome, right_date, left_since } = answer.data;
    return outcome && [outcome, right_date, left_since];
  };
  const SAID = ['date', day(-9), 'DESK'];

  it.each([[6, SAID], [9, undefined]] as const)('EX-03-273: the right receipt is dated %d days ago', async (ago, said) => {
    const wrong = await came(9);
    await left(8);
    await came(ago);
    expect(await reverse(wrong)).toEqual(said);
  });

  it('EX-03-273 for an order', async () => {
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 20, price: 20 }] });
    const receive = (ago: number) => room.received({ with: 'MILL', date: day(-ago), lines: [{ for: order.lines[0], quantity: 10 }] });
    const wrong = await receive(9);
    await left(8);
    await receive(6);
    expect(await room.reversed('purchase', wrong)).toMatchObject({ outcome: 'date', right_date: day(-9), left_since: 'DESK' });
  });

  it('says it once for each item of which it is so, and not for the others', async () => {
    await room.receive('MAIN', [{ item: 'OIL', quantity: 5 }], { date: day(-12) });
    const wrong = await room.receive('MAIN', [...desks(5), ...desks(5), { item: 'SCREW', quantity: 10 }, { item: 'OIL', quantity: 5 }], { date: day(-9) });
    for (const item of ['DESK', 'OIL']) await room.issue('MAIN', [{ item, quantity: 1 }], { date: day(-8) });
    await room.receive('MAIN', [...desks(10), { item: 'SCREW', quantity: 10 }, { item: 'OIL', quantity: 5 }], { date: day(-6) });
    expect(await reverse(wrong)).toEqual(SAID);
  });

  it('says it when they left on the day itself, and when what else was there had left before', async () => {
    await came(12, 4);
    await left(11);
    const wrong = await came(9);
    await left(9);
    await came(6);
    expect(await reverse(wrong)).toEqual(SAID);
  });

  it('says nothing when nothing has left, or what left was reversed, or was moved to another warehouse', async () => {
    const wrong = await came(9);
    await left(8).then(reverse);
    for (const [from, to, ago] of [['MAIN', 'SHOP', 8], ['SHOP', 'MAIN', 7]] as const) {
      const moved = await room.draft({ type: 'transfer', from, to, date: day(-ago), lines: desks(4) });
      expect(await room.post(moved.id)).toMatchObject({ ok: true });
    }
    expect(await reverse(wrong)).toBeUndefined();
  });

  it('does not take a receipt of that day that was reversed for something else that was there', async () => {
    const [wrong, other] = [await came(9), await came(9)];
    await left(8);
    await came(6);
    expect(await reverse(other)).toBeUndefined();
    expect(await reverse(wrong)).toEqual(SAID);
  });

  it.each([[9, SAID], [11, undefined]] as const)('goods that came back on that day, of an issue %d days ago', async (ago, said) => {
    if (ago > 9) await came(12, 4);
    const wrong = await came(9);
    const issue = await left(ago);
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', issue.id, 'manager', { movement_date: day(-9) })).toMatchObject({ ok: true });
    await left(8);
    await came(6);
    expect(await reverse(wrong)).toEqual(said);
  });

  it('says it beside the goods to count again', async () => {
    const wrong = await came(9);
    await left(8);
    await came(6);
    const count = await room.loaded();
    await room.enter(count.id, 'DESK', 16);
    expect(await room.postCount(count.id)).toMatchObject({ ok: true });
    const { data } = await room.press('erp_stock_movement', 'erp_reverse_movement', wrong.id, 'manager');
    expect(data).toMatchObject({ outcome: 'count_again_and_date', count_again: `DESK @ MAIN (${count.number})`, right_date: day(-9), left_since: 'DESK' });
  });

  it('says nothing for an issue that is reversed', async () => {
    await came(9);
    const issue = await left(8);
    await left(7);
    expect(await reverse(issue)).toBeUndefined();
  });
});
