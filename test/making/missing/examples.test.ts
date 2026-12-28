import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { FULL } from '../work-orders/jobs';
import { nothing, openMakingMissing, type MakingMissing } from './acts';

/** Rules 127 and 128 of docs/stages/04/design.md, with the numbers of its examples. */
describe('Making what is missing', () => {
  let shop: MakingMissing;
  beforeAll(async () => {
    shop = await openMakingMissing();
  });
  afterAll(() => shop?.close());
  beforeEach(() => shop.begin());
  afterEach(async () => {
    await shop.addsUp();
    await shop.workAddsUp();
    await shop.orders.ordersAddUp();
  });
  const sold = (quantity: number, others = {}) => shop.orders.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity, ...others }] });
  const lineOf = async (order: string, item: string) => (await shop.material(order, item)).id;
  const made = async () => (await shop.drafts()).map(({ makes }) => makes);

  it('EX-04-57 running low', async () => {
    await shop.holds({ ...FULL, LEG: 50 });
    const levels = [await shop.asking.level('LEG', 20, 100), await shop.asking.level('DESK', 2, 10)];
    const { id } = await shop.released('DESK', 10);
    expect(await shop.checked(...levels)).toEqual([[50, 10, true, 90], [0, 10, false, null]]);
    await shop.did(id, 10, 10);
    await shop.did(id, 20, 4);
    expect(await shop.checked(...levels)).toEqual([[10, 10, true, 90], [4, 10, false, null]]);
  });

  it('EX-04-58 make what is missing', async () => {
    await shop.receive('MAIN', [{ item: 'DESK', quantity: 3 }]);
    const { id, number, lines: [line] } = await sold(10, { promised_on: day(9) });
    const answer = await shop.good(shop.makeFor(id));
    const [draft, ...others] = await shop.drafts();
    expect([draft, others]).toMatchObject([{ makes: ['DESK', 7, 'MAIN'], due: day(9), start: null, line }, []]);
    expect(answer).toMatchObject({ made: [{ order: draft.number, item: 'DESK', quantity: 7 }] });
    expect(await shop.of(draft.id, 'base_quantity')).toEqual({ TOP: 1, LEG: 4, SCREW: 16, GLUE: 0.05 });
    expect(await shop.makeFor(id)).toMatchObject(nothing(expect.stringContaining(`These drafts already cover what is missing for ${number}: ${draft.number}.`)));
    await shop.release(draft.id);
    expect(await shop.makeFor(id)).toMatchObject(nothing(expect.stringContaining(`Nothing is missing for ${number}`)));
    expect(await shop.drafts()).toEqual([]);
  });

  it('EX-04-59 one level down', async () => {
    await shop.activeBill({ item: 'TOP', makes: 1, lines: [{ item: 'BOARD', quantity: 2, how_taken: 'when_reported' }], operations: [] });
    await shop.holds({ ...FULL, TOP: 4, BOARD: 12 });
    const desks = await shop.released('DESK', 10, { start_on: day(5) });
    await shop.good(shop.makeUnder(desks.id));
    const [draft, ...others] = await shop.drafts();
    expect([draft, others]).toMatchObject([{ makes: ['TOP', 6, 'MAIN'], due: day(5), line: await lineOf(desks.id, 'TOP') }, []]);
    await shop.release(draft.id);
    await shop.did(draft.id, 10, 6);
    expect(await shop.onHand()).toMatchObject({ 'TOP MAIN': 10 });
    expect((await shop.onHand())['BOARD MAIN'] ?? 0).toBe(0);
    expect(await shop.at(desks.id, 'TOP')).toBe(10);
  });

  it('EX-04-94 made or bought, not both', async () => {
    await shop.receive('MAIN', [{ item: 'DESK', quantity: 3 }]);
    const { id } = await sold(10);
    await shop.good(shop.makeFor(id));
    expect(await made()).toEqual([['DESK', 7, 'MAIN']]);
    expect(await shop.asking.ask('missing', id)).toMatchObject({ ok: false, code: 'NOTHING_TO_REQUEST' });
    expect(await shop.asking.requests()).toEqual([]);
  });
  it('EX-04-94 the other way round: what is requested is not made', async () => {
    const { id } = await sold(10);
    await shop.asking.asks('missing', id);
    const [{ number }] = await shop.asking.requests();
    expect(await shop.makeFor(id)).toMatchObject(nothing(expect.stringContaining(`: ${number}. Release, submit or confirm`)));
    expect(await shop.drafts()).toEqual([]);
  });

  it('EX-04-95 from running low to projected', async () => {
    const level = await shop.asking.level('DESK', 2, 10);
    expect(await shop.checked(level)).toEqual([[0, 0, true, 10]]);
    await shop.good(shop.makeLow([level]));
    const [draft, ...others] = await shop.drafts();
    expect([draft, others]).toMatchObject([{ makes: ['DESK', 10, 'MAIN'], due: null, start: null, line: null }, []]);
    expect(await shop.makeLow([level])).toMatchObject(nothing(expect.stringContaining(`These drafts already ask for DESK @ MAIN: ${draft.number}.`)));
    expect(await shop.asking.orderLow([level], 'MILL')).toMatchObject({ ok: false, code: 'NOTHING_TO_ORDER', message: expect.stringContaining(draft.number) });
    expect([(await shop.drafts()).length, await shop.asking.purchaseOrders()]).toEqual([1, []]);
    await shop.release(draft.id);
    expect(await shop.checked(level)).toEqual([[0, 10, false, null]]);
    expect(await shop.makeLow([level])).toMatchObject(nothing(expect.stringContaining('Not low, so there is nothing to make: DESK @ MAIN.')));
  });

  it('EX-04-143 no bill any more, and a draft already', async () => {
    const { id, number, lines: [line] } = await sold(10);
    await shop.draft('DESK', 4, { sales_order_line: line });
    const [{ number: draft }] = await shop.drafts();
    const [bill] = await shop.rows('erp_bill_of_materials', { status: 'active', item: shop.idOf('DESK') });
    const has = (status: string) => shop.write('erp_bill_of_materials', { id: bill.id, status });
    await has('retired');
    try {
      const { message, ...answer } = await shop.makeFor(id);
      expect(answer).toMatchObject(nothing());
      expect(message).toContain(`No bill of materials is active for what is missing for ${number}: DESK 6.`);
      expect(message).toContain(`These drafts already ask for a part of that: ${draft}.`);
      const level = await shop.asking.level('DESK', 2, 10);
      expect(await shop.makeLow([level])).toMatchObject(nothing(expect.stringContaining('No bill of materials is active for DESK @ MAIN.')));
      expect(await shop.makeLow([level])).toMatchObject(nothing(expect.stringContaining(`These drafts already ask for a part of DESK @ MAIN: ${draft}.`)));
      expect(await shop.good(shop.asking.ask('missing', id))).toMatchObject({ lines: '1', partly: draft });
      expect((await shop.asking.requests()).map(({ lines }) => lines.map((one) => one.slice(0, 3)))).toEqual([[['DESK', 'MAIN', 6]]]);
      expect(await made()).toEqual([['DESK', 4, 'MAIN']]);
    } finally {
      await has('active');
    }
  });

  it('EX-04-106 making six, wanting ten', async () => {
    await shop.released('DESK', 6);
    const level = await shop.asking.level('DESK', 8, 10);
    expect(await shop.checked(level)).toEqual([[0, 6, true, 4]]);
    await shop.good(shop.makeLow([level]));
    const [draft] = await shop.drafts();
    expect(await made()).toEqual([['DESK', 4, 'MAIN']]);
    expect(await shop.remove('erp_work_order', draft.id)).toMatchObject({ ok: true });
    await shop.setItem('DESK', { preferred_supplier: shop.idOf('MILL') });
    expect(await shop.asking.orderLow([level])).toMatchObject({ ok: true });
    expect((await shop.asking.purchaseOrders()).map(({ supplier, lines }) => [supplier, ...lines.map((line) => line.slice(0, 3))])).toEqual([['MILL', ['DESK', 'MAIN', 4]]]);
  });

  it.each([false, true])('EX-04-128 made for a line that changed, the 8 desks reported before: %s', async (reported) => {
    await shop.activeBill({ item: 'LEG', makes: 1, lines: [{ item: 'BOARD', quantity: 1, how_taken: 'when_reported' }], operations: [] });
    const order = await shop.orders.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 8 }] });
    const [line] = order.lines;
    const { id } = await shop.released('DESK', 8, { bill: null, sales_order_line: line });
    expect(await shop.call('sales', 'PATCH', `/data/erp_sales_order_line/${line}`, { item: shop.idOf('LEG'), quantity: 10, price: 5 })).toMatchObject({ ok: true });
    await shop.orders.did('sales', 'confirm', order);
    if (reported) await shop.did(id, 10, 8);
    await shop.good(shop.makeFor(order.id));
    expect(await shop.drafts()).toMatchObject([{ makes: ['LEG', 10, 'MAIN'], line }]);
    expect([(await shop.onHand())['DESK MAIN'] ?? 0, await shop.reservedFor(line)]).toEqual([reported ? 8 : 0, 0]);
  });

  it('EX-04-132 half a desk on a request', async () => {
    const { id, lines: [line] } = await sold(10);
    const { number } = await shop.asking.wanted([['DESK', 2.5, { for: line }]], 'sales');
    const answer = await shop.good(shop.makeFor(id));
    expect(await made()).toEqual([['DESK', 8, 'MAIN']]);
    expect(answer).toMatchObject({ made: [{ item: 'DESK', quantity: 8 }], partly: number });
  });

  it.each(['ordered', 'requested'])('EX-04-129 bought for a line that changed: %s', async (how) => {
    const order = await shop.orders.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 8 }] });
    const [line] = order.lines;
    const bought = how === 'ordered' ? await shop.orders.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 8, sales_order_line: line }] } as never) : null;
    if (!bought) await shop.asking.requested([['DESK', 8, { for: line }]], 'sales');
    expect(await shop.call('sales', 'PATCH', `/data/erp_sales_order_line/${line}`, { item: shop.idOf('LEG'), quantity: 10, price: 5 })).toMatchObject({ ok: true });
    await shop.orders.did('sales', 'confirm', order);
    await shop.asking.asks('missing', order.id);
    expect((await shop.asking.requests()).at(-1)).toMatchObject({ status: 'draft', lines: [['LEG', 'MAIN', 10, 'H87']] });
    if (!bought) return;
    await shop.orders.received({ with: 'MILL', lines: [{ for: bought.lines[0], quantity: 8 }] });
    expect([(await shop.onHand())['DESK MAIN'], await shop.reservedFor(line), await shop.free('DESK')]).toEqual([8, 0, 8]);
  });
});
