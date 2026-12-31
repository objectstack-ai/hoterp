import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../../fixtures/stock-company';
import { FULL } from '../work-orders/jobs';
import type { BillOf } from '../workshop';
import { nothing, openMakingMissing, type MakingMissing } from './acts';

/** What no example of docs/stages/04/examples.md shows of rules 127 and 128, and of rules 36, 47 and 49 of stage 2 where they meet them. */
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
  const TOPS: BillOf = { item: 'TOP', makes: 1, lines: [{ item: 'BOARD', quantity: 2, how_taken: 'when_reported' }], operations: [] };
  const sold = (lines: { item: string; quantity: number; [field: string]: unknown }[], others = {}) => shop.orders.confirmed('sales', { with: 'NORTH', lines, ...others });
  const made = async () => (await shop.drafts()).map(({ makes }) => makes);
  const asked = async () => (await shop.asking.requests()).map(({ lines }) => lines.map((line) => line.slice(0, 3)));

  it('an order that a person makes gets its bill also when it brings the number of its last line', async () => {
    const { id } = await shop.create('production', 'erp_work_order', { product: shop.idOf('DESK'), quantity: 2, last_line_number: 7 });
    expect((await shop.materials(id)).length).toBe(4);
    const { lines: [ofTops] } = await sold([{ item: 'TOP', quantity: 1 }]);
    const wrong = { product: shop.idOf('DESK'), quantity: 1, sales_order_line: ofTops, last_line_number: 7 };
    expect(await shop.call('production', 'POST', '/data/erp_work_order', wrong)).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/^The order makes DESK, but line 1 of .* asks for TOP\.$/) });
  });

  describe('on a sales order', () => {
    it('makes one draft for each line, into its warehouse, and names what has to be bought', async () => {
      await shop.activeBill(TOPS);
      const { id, lines } = await sold([
        { item: 'DESK', quantity: 4, promised_on: day(3) }, { item: 'DESK', quantity: 2, warehouse: 'SHOP' }, { item: 'SCREW', quantity: 30 }, { item: 'ASSEMBLY', quantity: 1 }, { item: 'TOP', quantity: 5 },
      ]);
      expect(await shop.good(shop.makeFor(id))).toMatchObject({ made: [{ item: 'DESK', quantity: 4 }, { item: 'DESK', quantity: 2 }, { item: 'TOP', quantity: 5 }], bought: 'SCREW 30' });
      expect(await shop.drafts()).toMatchObject([
        { makes: ['DESK', 4, 'MAIN'], due: day(3), line: lines[0] }, { makes: ['DESK', 2, 'SHOP'], due: null, line: lines[1] }, { makes: ['TOP', 5, 'MAIN'], line: lines[4] },
      ]);
      expect(await shop.makeFor(id)).toMatchObject(nothing(expect.stringMatching(/^These drafts already cover .*\nNo bill of materials is active for what is missing for .*: SCREW 30\./)));
      await shop.asking.asks('missing', id);
      expect(await asked()).toEqual([[['SCREW', 'MAIN', 30]]]);
    });

    it('beside what is made, names the drafts that ask for a part of what has to be bought', async () => {
      const { id, lines } = await sold([{ item: 'DESK', quantity: 4 }, { item: 'SCREW', quantity: 30 }]);
      await shop.orders.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 10, sales_order_line: lines[1] }] } as never);
      const [{ number }] = await shop.asking.purchaseOrders();
      const answer = await shop.good(shop.makeFor(id));
      expect(answer).toMatchObject({ made: [{ item: 'DESK', quantity: 4 }], bought: 'SCREW 20', bought_in_part: number });
      expect(answer.partly ?? '').toBe('');
    });

    it('takes off what is reserved, free, bought and made, each once', async () => {
      const { id, lines: [line] } = await sold([{ item: 'DESK', quantity: 20 }]);
      await shop.receive('MAIN', [{ item: 'DESK', quantity: 3 }]);
      await shop.orders.did('sales', 'reserve', { id });
      await shop.receive('MAIN', [{ item: 'DESK', quantity: 2 }]);
      const { lines: [bought] } = await shop.asking.requested([['DESK', 4, { for: line }]], 'sales');
      await shop.good(shop.asking.order([bought], 'MILL'));
      const { id: order } = await shop.released('DESK', 5, { sales_order_line: line });
      await shop.good(shop.makeFor(id));
      expect(await made()).toEqual([['DESK', 6, 'MAIN']]);

      // Two of the five come off the bench: they are reserved now, and no longer on their way.
      await shop.holds(FULL);
      await shop.did(order, 10, 5);
      await shop.did(order, 20, 2);
      expect(await shop.makeFor(id)).toMatchObject(nothing());
      const [{ id: draft }] = await shop.drafts();
      await shop.remove('erp_work_order', draft);
      await shop.good(shop.makeFor(id));
      expect(await made()).toEqual([['DESK', 6, 'MAIN']]);
    });

    it('a request and a purchase order for a line that was given another item since count for nothing', async () => {
      const order = await sold([{ item: 'DESK', quantity: 8 }]);
      const [line] = order.lines;
      await shop.asking.requested([['DESK', 5, { for: line }]], 'sales');
      await shop.asking.wanted([['DESK', 3, { for: line }]], 'sales');
      await shop.activeBill(TOPS);
      await shop.orders.did('sales', 'reopen', order);
      expect(await shop.call('sales', 'PATCH', `/data/erp_sales_order_line/${line}`, { item: shop.idOf('TOP') })).toMatchObject({ ok: false }); // a confirmed line keeps its item
      const later = await shop.orders.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 8 }] });
      await shop.asking.requested([['DESK', 5, { for: later.lines[0] }]], 'sales');
      expect(await shop.call('sales', 'PATCH', `/data/erp_sales_order_line/${later.lines[0]}`, { item: shop.idOf('TOP'), quantity: 6, price: 5 })).toMatchObject({ ok: true });
      await shop.orders.did('sales', 'confirm', later);
      await shop.good(shop.makeFor(later.id));
      expect(await made()).toEqual([['TOP', 6, 'MAIN']]);
    });

    it('is refused on an order that is not live, and what is made is again missing once the draft is cancelled or deleted', async () => {
      const draft = await shop.orders.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2 }] });
      expect(await shop.makeFor(draft.id)).toMatchObject({ ok: false, code: 'ORDER_IS_DRAFT' });
      const order = await sold([{ item: 'DESK', quantity: 2 }]);
      await shop.good(shop.makeFor(order.id));
      const [{ id }] = await shop.drafts();
      await shop.release(id);
      expect(await shop.makeFor(order.id)).toMatchObject(nothing());
      await shop.good(shop.tryCancel(id));
      await shop.orders.did('sales', 'reopen', order); // still live, rule 23
      await shop.good(shop.makeFor(order.id));
      expect(await made()).toEqual([['DESK', 2, 'MAIN']]);
      await shop.orders.did('sales', 'confirm', order);
      await shop.orders.did('sales', 'cancel', order);
      expect(await shop.makeFor(order.id)).toMatchObject({ ok: false, code: 'ORDER_IS_CANCELLED' });
    });

    it.each([['make', 'erp_make_missing', 'production'], ['request', 'erp_request_missing', 'sales']] as const)('%s is refused on a sales order that is closed, cancelled or was never confirmed (rules 49 and 128)', async (_, button, by) => {
      const press = (order: { id: string }) => shop.press('erp_sales_order', button, order.id, by);
      const [closed, cancelled, reopened] = [await sold([{ item: 'DESK', quantity: 2 }]), await sold([{ item: 'DESK', quantity: 2 }]), await sold([{ item: 'DESK', quantity: 2 }])];
      await shop.orders.did('sales', 'close', closed);
      await shop.orders.did('sales', 'cancel', cancelled);
      await shop.orders.did('sales', 'reopen', reopened);
      const draft = await shop.orders.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2 }] });
      expect(await press(closed)).toMatchObject({ ok: false, status: 409, code: 'ORDER_IS_CLOSED' });
      expect(await press(cancelled)).toMatchObject({ ok: false, status: 409, code: 'ORDER_IS_CANCELLED' });
      expect(await press(draft)).toMatchObject({ ok: false, status: 409, code: 'ORDER_IS_DRAFT' });
      expect([await made(), await asked()]).toEqual([[], []]);
      await shop.good(press(reopened));
    });

    it.each(['make', 'request'])('EX-04-130 half a desk by hand: %s asks for 8 desks beside a draft for 2.5', async (how) => {
      const { id, lines: [line] } = await sold([{ item: 'DESK', quantity: 10 }]);
      await shop.draft('DESK', 2.5, { sales_order_line: line });
      if (how === 'request') {
        expect(await shop.good(shop.press('erp_sales_order', 'erp_request_missing', id, 'sales'))).toMatchObject({ lines: '1' });
        return expect(await asked()).toEqual([[['DESK', 'MAIN', 8]]]);
      }
      expect(await shop.good(shop.makeFor(id))).toMatchObject({ made: [{ item: 'DESK', quantity: 8 }] });
      expect(await made()).toEqual([['DESK', 2.5, 'MAIN'], ['DESK', 8, 'MAIN']]);
      expect(await shop.makeFor(id)).toMatchObject(nothing());
    });

    it('what is missing beside 2.7 is rounded up, and not to the nearest piece: 8 desks and not 7', async () => {
      const { id, lines: [line] } = await sold([{ item: 'DESK', quantity: 10 }]);
      await shop.draft('DESK', 2.7, { sales_order_line: line });
      expect(await shop.good(shop.makeFor(id))).toMatchObject({ made: [{ item: 'DESK', quantity: 8 }] });
    });

    it('works for a line of half a litre, and two batches of one item', async () => {
      await shop.activeBill({ item: 'PAINT', makes: 10, lines: [{ item: 'BOARD', quantity: 1, how_taken: 'by_hand' }], operations: [] });
      const { id } = await sold([{ item: 'PAINT', quantity: 12.5 }]);
      for (const [batch, quantity, expires] of [['A', 1.25, 9], ['B', 2, 20], ['OLD', 4, -1]] as const) {
        await shop.batch('PAINT', batch, day(expires));
        await shop.receive('MAIN', [{ item: 'PAINT', quantity, batch }]);
      }
      await shop.good(shop.makeFor(id));
      expect(await made()).toEqual([['PAINT', 9.25, 'MAIN']]);
    });
  });

  describe('on a work order', () => {
    it('Request asks for every material that is missing, and says which could be made', async () => {
      await shop.activeBill(TOPS);
      await shop.holds({ SCREW: 1000, GLUE: 100, LEG: 10 });
      const { id } = await shop.released('DESK', 10, { start_on: day(4) });
      expect(await shop.good(shop.requestUnder(id))).toMatchObject({ lines: '2', outcome: 'can_be_made', can_be_made: 'TOP' });
      expect(await asked()).toEqual([[['TOP', 'MAIN', 10], ['LEG', 'MAIN', 30]]]);
      const [{ needed_by, work_order_material }] = await shop.rows('erp_purchase_request_line', { item: shop.idOf('TOP') });
      expect([String(needed_by).slice(0, 10), work_order_material]).toEqual([day(4), (await shop.material(id, 'TOP')).id]);
      expect(await shop.requestUnder(id)).toMatchObject({ ok: false, code: 'NOTHING_TO_REQUEST' });
      expect(await shop.makeUnder(id)).toMatchObject(nothing(expect.stringContaining('These drafts already cover')));
    });

    it.each(['make', 'request'])('%s asks for no part of a piece: 8 tops beside a draft for 2.5', async (how) => {
      await shop.activeBill(TOPS);
      await shop.holds({ SCREW: 1000, GLUE: 100, LEG: 40 });
      const { id } = await shop.released('DESK', 10);
      await shop.draft('TOP', 2.5, { work_order_material: (await shop.material(id, 'TOP')).id });
      if (how === 'make') {
        expect(await shop.good(shop.makeUnder(id))).toMatchObject({ made: [{ item: 'TOP', quantity: 8 }] });
        return expect(await made()).toEqual([['TOP', 2.5, 'MAIN'], ['TOP', 8, 'MAIN']]);
      }
      expect(await shop.good(shop.requestUnder(id))).toMatchObject({ lines: '1' });
      expect(await asked()).toEqual([[['TOP', 'MAIN', 8]]]);
    });

    it('Make first, then Request: each is asked for once, and Production submits the request', async () => {
      await shop.activeBill(TOPS);
      await shop.holds({ SCREW: 1000, GLUE: 100, LEG: 10 });
      const { id, number } = await shop.released('DESK', 10);
      expect(await shop.good(shop.makeUnder(id))).toMatchObject({ made: [{ item: 'TOP', quantity: 10 }], bought: 'LEG 30' });
      const [top] = await shop.drafts();
      expect(await shop.good(shop.requestUnder(id))).toMatchObject({ lines: '1', outcome: 'drafts', drafts: top.number, partly: '' });
      expect(await asked()).toEqual([[['LEG', 'MAIN', 30]]]);
      const [request] = await shop.asking.requests();
      await shop.asking.asks('submit', request.id, {}, 'production');
      expect(await shop.asking.status(request.id)).toBe('submitted');
      expect(await shop.requestUnder(id)).toMatchObject({ ok: false, message: `These drafts already cover what is missing for ${number}: ${top.number}. Release, submit or confirm them.` });
    });

    it.each(['issue', 'delivery'])('a draft %s holds what is free', async (kind) => {
      await shop.activeBill(TOPS);
      await shop.holds({ TOP: 6 });
      const { id } = await shop.released('DESK', 5);
      await shop.good(shop.tryFree(id));
      if (kind === 'issue') {
        const other = await shop.released('DESK', 4);
        await shop.good(shop.tryFree(other.id));
        await shop.issues.draftIssue(other.id, { lines: [{ item: 'TOP', quantity: 4 }] });
      } else {
        const { id: order, lines: [line] } = await sold([{ item: 'TOP', quantity: 4 }]);
        await shop.orders.act('sales', 'release', { id: order });
        await shop.orders.draftGoods('sales', { with: 'NORTH', lines: [{ for: line, quantity: 4 }] });
      }
      await shop.good(shop.makeUnder(id));
      expect(await made()).toEqual([['TOP', 3, 'MAIN']]);
    });
    it('a draft delivery with half a top, which nobody can post, holds nothing', async () => {
      await shop.activeBill(TOPS);
      await shop.holds({ TOP: 6 });
      const { id } = await shop.released('DESK', 5);
      await shop.good(shop.tryFree(id));
      const { id: order, lines: [line] } = await sold([{ item: 'TOP', quantity: 4 }]);
      await shop.orders.act('sales', 'release', { id: order });
      await shop.orders.draftGoods('sales', { with: 'NORTH', lines: [{ for: line, quantity: 2.5 }] });
      expect(await shop.makeUnder(id)).toMatchObject(nothing(expect.not.stringContaining('TOP')));
      expect(await made()).toEqual([]);
    });
    it('half a top on a draft order for the material: the rest is made whole, and both buttons name that order', async () => {
      await shop.activeBill(TOPS);
      const { id } = await shop.released('DESK', 10);
      const material = (await shop.material(id, 'TOP')).id;
      await shop.orders.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'TOP', quantity: 2.5, work_order_material: material }] } as never);
      const [{ number }] = await shop.asking.purchaseOrders();
      expect(await shop.good(shop.makeUnder(id))).toMatchObject({ made: [{ item: 'TOP', quantity: 8 }], partly: number });
      const [top] = await shop.drafts();
      expect((await shop.good(shop.requestUnder(id))).drafts).toBe(`${top.number}, ${number}`);
    });

    it('Request names the drafts that cover other lines apart from those that ask for a part, and one with half a piece has to be put right', async () => {
      await shop.activeBill(TOPS);
      await shop.holds({ SCREW: 1000, GLUE: 100 });
      const { id, number } = await shop.released('DESK', 10);
      await shop.good(shop.makeUnder(id)); // 10 tops. 40 legs are missing
      const [top] = await shop.drafts();
      const leg = (await shop.material(id, 'LEG')).id;
      const { lines: [half] } = await shop.orders.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'LEG', quantity: 2.5, work_order_material: leg }] } as never);
      const [bought] = await shop.asking.purchaseOrders();
      expect(await shop.good(shop.requestUnder(id))).toMatchObject({ lines: '1', outcome: 'drafts_and_partly', drafts: top.number, partly: bought.number });
      expect(await asked()).toEqual([[['LEG', 'MAIN', 38]]]);

      const [request] = await shop.asking.requests();
      const covered = `These drafts already cover what is missing for ${number}: ${top.number}, ${request.number}, ${bought.number}. Release, submit or confirm them.`;
      const putRight = `Put the quantity right first, because it cannot be released, submitted or confirmed as it is: ${bought.number}.`;
      for (const [press, said] of [[shop.requestUnder, 'Nothing was requested.'], [shop.makeUnder, 'No work order was made.']] as const) {
        const { ok, message } = (await press(id)) as { ok: boolean; message?: string };
        expect([ok, message?.split('\n').filter((line) => line !== said)]).toEqual([false, [covered, putRight]]);
      }
      await shop.orders.edit('purchase', half, { quantity: 3 });
      expect(await shop.requestUnder(id)).toMatchObject({ ok: false, message: covered });
    });
    it('a draft issue of its own does not: what it holds is for this order', async () => {
      await shop.activeBill(TOPS);
      await shop.holds({ TOP: 6 });
      const { id } = await shop.released('DESK', 8);
      await shop.good(shop.tryFree(id));
      await shop.issues.draftIssue(id, { lines: [{ item: 'TOP', quantity: 5 }] });
      await shop.good(shop.makeUnder(id));
      expect(await made()).toEqual([['TOP', 2, 'MAIN']]);
    });
    it('a draft issue holds what is free on a sales order too', async () => {
      await shop.holds({ ...FULL, TOP: 6 });
      await shop.activeBill(TOPS);
      const { id: other } = await shop.released('DESK', 4);
      await shop.good(shop.tryFree(other));
      await shop.issues.draftIssue(other, { lines: [{ item: 'TOP', quantity: 4 }] });
      const { id } = await sold([{ item: 'TOP', quantity: 5 }]);
      await shop.orders.did('sales', 'release', { id }); // Confirm has reserved
      await shop.good(shop.makeFor(id));
      expect(await made()).toEqual([['TOP', 3, 'MAIN']]);
    });

    it('two materials of one item share what is free, in the order of their lines', async () => {
      await shop.activeBill(TOPS);
      await shop.holds({ TOP: 7 });
      const order = await shop.draft('PAINT', 1, { bill: null, lines: [{ item: 'TOP', base_quantity: 5 }, { item: 'TOP', base_quantity: 6 }] });
      await shop.release(order.id);
      await shop.good(shop.tryFree(order.id));
      await shop.good(shop.makeUnder(order.id));
      const second = (await shop.materials(order.id))[1].id;
      expect(await shop.drafts()).toMatchObject([{ makes: ['TOP', 4, 'MAIN'], line: second }]);
    });

    it('a material keeps from the next one what its draft holds or what it is given here, whichever is more, and not both', async () => {
      await shop.activeBill(TOPS);
      await shop.holds({ TOP: 7 });
      const order = await shop.draft('PAINT', 1, { bill: null, lines: [{ item: 'TOP', base_quantity: 5 }, { item: 'TOP', base_quantity: 6 }] });
      await shop.release(order.id);
      await shop.good(shop.tryFree(order.id));
      const [first, second] = await shop.materials(order.id);
      const issue = await shop.issues.draftIssue(order.id, { lines: [{ material: 1, quantity: 3 }] });
      expect(await shop.rows('erp_material_issue_line', { material_issue: issue })).toMatchObject([{ material: first.id }]);
      await shop.good(shop.makeUnder(order.id));
      expect(await shop.drafts()).toMatchObject([{ makes: ['TOP', 4, 'MAIN'], line: second.id }]);
    });

    it('is refused on an order that is not live, and names nobody\'s bill when nothing is missing', async () => {
      const draft = await shop.draft('DESK', 3);
      for (const press of [shop.makeUnder, shop.requestUnder]) expect(await press(draft.id)).toMatchObject({ ok: false, code: 'WORK_ORDER_IS_DRAFT' });
      await shop.holds(FULL);
      await shop.release(draft.id);
      expect(await shop.makeUnder(draft.id)).toMatchObject(nothing(expect.stringContaining('Nothing is missing')));
      await shop.reopen(draft.id); // still live
      expect(await shop.makeUnder(draft.id)).toMatchObject(nothing());
      await shop.release(draft.id);
      await shop.finish(draft.id, true);
      for (const press of [shop.makeUnder, shop.requestUnder]) expect(await press(draft.id)).toMatchObject({ ok: false, code: 'WORK_ORDER_IS_FINISHED' });
    });
    it('names what has no active bill when nothing else is missing', async () => {
      const { id } = await shop.released('DESK', 1);
      expect(await shop.makeUnder(id)).toMatchObject(nothing(expect.stringMatching(/No bill of materials is active for what is missing for .*: TOP 1, LEG 4, SCREW 17, GLUE 0\.05\./)));
    });
  });

  describe('two drafts for 1.00001 and 0.99999 boxes of 2.5, together exactly 5 pieces', () => {
    const boxes = async (item: string) => {
      const box = { item: shop.idOf(item), unit: 'XBX' };
      if (!(await shop.rows('erp_item_unit', box)).length) await shop.create('masterData', 'erp_item_unit', { ...box, base_units_per_unit: 2.5 });
    };
    const HALVES = [1.00001, 0.99999];

    it.each(['make', 'request'])('for a line of a sales order: %s asks for 5', async (how) => {
      await boxes('DESK');
      const { id, lines: [line] } = await sold([{ item: 'DESK', quantity: 10 }]);
      for (const quantity of HALVES) await shop.asking.wanted([['DESK', quantity, { unit: 'XBX', for: line }]], 'sales');
      if (how === 'make') {
        await shop.good(shop.makeFor(id));
        return expect(await made()).toEqual([['DESK', 5, 'MAIN']]);
      }
      await shop.asking.asks('missing', id);
      expect((await asked()).at(-1)).toEqual([['DESK', 'MAIN', 5]]);
    });

    it.each(['make', 'request'])('for a material of a work order: %s asks for 5', async (how) => {
      await boxes('TOP');
      await shop.activeBill(TOPS);
      await shop.holds({ SCREW: 1000, GLUE: 100, LEG: 1000 });
      const { id } = await shop.released('DESK', 10);
      const work_order_material = (await shop.material(id, 'TOP')).id;
      for (const quantity of HALVES) await shop.orders.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'TOP', quantity, unit: 'XBX', work_order_material }] } as never);
      await shop.good(how === 'make' ? shop.makeUnder(id) : shop.requestUnder(id));
      expect(how === 'make' ? await made() : (await asked())[0]).toEqual([['TOP', 5, 'MAIN']].map(([item, quantity, place]) => (how === 'make' ? [item, quantity, place] : [item, place, quantity])));
    });

    it('on a level: Make makes 5', async () => {
      await boxes('DESK');
      const desks = await shop.asking.level('DESK', 5, 10);
      for (const quantity of HALVES) await shop.asking.wanted([['DESK', quantity, { unit: 'XBX' }]]);
      await shop.good(shop.makeLow([desks]));
      expect(await made()).toEqual([['DESK', 5, 'MAIN']]);
    });

    it('on draft issues, which nobody can post, they hold nothing: Issue Materials offers all', async () => {
      await boxes('TOP');
      await shop.holds({ TOP: 10 });
      const { id } = await shop.released('DESK', 10, { bill: null, lines: [{ item: 'TOP', base_quantity: 1, how_taken: 'by_hand' }] });
      for (const quantity of HALVES) await shop.issues.draftIssue(id, { lines: [{ item: 'TOP', quantity, unit: 'XBX' }] });
      const { id: draft } = await shop.issues.issueMaterials(id);
      expect(await shop.issues.linesOf(draft)).toEqual([[1, 'TOP', null, 10]]);
    });
  });

  describe('on reorder levels', () => {
    const level = (item: string, minimum: number, target: number, warehouse?: string) => shop.asking.level(item, minimum, target, warehouse);

    it('makes one draft for each level, into its warehouse, and says why it leaves others out', async () => {
      await shop.activeBill(TOPS);
      await shop.holds({ LEG: 500 });
      await shop.draft('TOP', 20);
      const levels = [await level('DESK', 2, 10), await level('DESK', 1, 3, 'SHOP'), await level('TOP', 5, 20), await level('SCREW', 5, 20), await level('LEG', 5, 20)];
      expect(await shop.good(shop.makeLow(levels))).toMatchObject({
        made: [{ item: 'DESK', quantity: 10 }, { item: 'DESK', quantity: 3 }], on_drafts: [{ item: 'TOP', warehouse: 'MAIN' }], no_bill: 'SCREW @ MAIN', not_low: 'LEG @ MAIN',
      });
      expect(await made()).toEqual([['TOP', 20, 'MAIN'], ['DESK', 10, 'MAIN'], ['DESK', 3, 'SHOP']]);
      expect(await shop.makeLow(levels.slice(3))).toMatchObject(nothing('Not low, so there is nothing to make: LEG @ MAIN.\nNo bill of materials is active for SCREW @ MAIN. Activate one, or order these items.\nNo work order was made.'));
    });

    it('takes off what drafts ask for already: a request, a purchase order and a work order', async () => {
      const tops = await level('DESK', 5, 30);
      await shop.asking.wanted([['DESK', 4]]);
      await shop.orders.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 5 }] });
      await shop.draft('DESK', 6);
      await shop.good(shop.makeLow([tops]));
      expect(await made()).toEqual([['DESK', 6, 'MAIN'], ['DESK', 15, 'MAIN']]);
      expect(await shop.asking.requestLow([tops])).toMatchObject({ ok: false, code: 'NOTHING_TO_REQUEST' });
    });

    it('beside what is made, names the drafts that ask for a part of what has no bill', async () => {
      const levels = [await level('DESK', 5, 10), await level('SCREW', 5, 30)];
      const { number } = await shop.asking.wanted([['SCREW', 10]]);
      const answer = await shop.good(shop.makeLow(levels));
      expect(answer).toMatchObject({ made: [{ item: 'DESK', quantity: 10 }], no_bill: 'SCREW @ MAIN', part_on_drafts: [{ item: 'SCREW', warehouse: 'MAIN', drafts: number }] });
      expect(answer.partly ?? []).toEqual([]);
    });

    it('half a desk on a draft request: the rest is made whole, and the answer names the request', async () => {
      const desks = await level('DESK', 5, 10);
      const { number } = await shop.asking.wanted([['DESK', 2.5]]);
      expect(await shop.good(shop.makeLow([desks]))).toMatchObject({ made: [{ item: 'DESK', quantity: 8 }], partly: [{ item: 'DESK', warehouse: 'MAIN', drafts: number }] });
      expect(await made()).toEqual([['DESK', 8, 'MAIN']]);
    });

    it('*Request* and *Order* take off a draft work order, but not one that was released before', async () => {
      const desks = await level('DESK', 5, 10);
      const { id } = await shop.draft('DESK', 4);
      expect(await shop.asking.requestLow([desks])).toMatchObject({ ok: true });
      expect(await asked()).toEqual([[['DESK', 'MAIN', 6]]]);
      await shop.release(id);
      await shop.reopen(id); // open on a live order: in projected, and not on a draft
      expect(await shop.checked(desks)).toEqual([[0, 4, true, 6]]);
      expect(await shop.makeLow([desks])).toMatchObject(nothing());
    });

    it('projected takes off what a live order still needs, wherever it takes it from', async () => {
      await shop.holds({ LEG: 100 });
      await shop.receive('SHOP', [{ item: 'LEG', quantity: 10 }]);
      const levels = [await level('LEG', 20, 50), await level('LEG', 5, 50, 'SHOP')];
      await shop.draft('DESK', 90);
      const { id } = await shop.released('DESK', 10, { bill: null, lines: [{ item: 'LEG', base_quantity: 4, how_taken: 'by_hand' }] });
      expect(await shop.checked(...levels)).toEqual([[100, 60, false, null], [10, 10, false, null]]);
      await shop.issues.issued(id, [{ item: 'LEG', quantity: 15 }]);
      expect(await shop.checked(...levels)).toEqual([[85, 60, false, null], [10, 10, false, null]]);
      await shop.finish(id, true);
      expect(await shop.checked(...levels)).toEqual([[85, 85, false, null], [10, 10, false, null]]);
    });

    it.each(['make', 'request', 'order'])('%s asks for no part of a piece where a draft that somebody wrote does: 8 desks beside 2.5', async (how) => {
      const desks = await level('DESK', 5, 10);
      await shop.draft('DESK', 2.5);
      if (how === 'make') {
        await shop.good(shop.makeLow([desks]));
        return expect(await made()).toEqual([['DESK', 2.5, 'MAIN'], ['DESK', 8, 'MAIN']]);
      }
      if (how === 'request') {
        await shop.good(shop.asking.requestLow([desks]));
        return expect(await asked()).toEqual([[['DESK', 'MAIN', 8]]]);
      }
      await shop.good(shop.asking.orderLow([desks], 'MILL'));
      expect((await shop.rows('erp_purchase_order_line')).map((line) => [shop.codeOf(line.item), Number(line.quantity)])).toEqual([['DESK', 8]]);
    });

    it('makes nothing of an item that is not active, and up to its decimals', async () => {
      const paint = await level('PAINT', 1, 2.5);
      const desk = await level('DESK', 1, 2.5);
      await shop.activeBill({ item: 'PAINT', makes: 10, lines: [{ item: 'BOARD', quantity: 1, how_taken: 'by_hand' }], operations: [] });
      await shop.good(shop.makeLow([paint, desk]));
      expect(await made()).toEqual([['DESK', 3, 'MAIN'], ['PAINT', 2.5, 'MAIN']]);
    });
  });

  describe('an item that is planned by need is passed over (rule 251 of docs/stages/05/design.md)', () => {
    const plan = async (values: Record<string, unknown>, ...items: string[]) => {
      for (const item of items) await shop.good(shop.call('production', 'PATCH', `/data/erp_item/${shop.idOf(item)}`, values));
    };
    afterEach(() => plan({ planned_by: 'level' }, 'DESK', 'TOP', 'LEG'));

    it('EX-05-70 The buttons for one order', async () => {
      await shop.activeBill(TOPS);
      await plan({ planned_by: 'need', get_it_by: 'making' }, 'DESK');
      const { id } = await sold([{ item: 'DESK', quantity: 26, promised_on: day(20) }]);
      expect(await shop.makeFor(id)).toMatchObject(nothing(expect.stringContaining('Planned by need, so the plan says what to make: DESK. See Suggestions, view To Make.')));
      expect(await shop.asking.ask('missing', id)).toMatchObject({ ok: false, code: 'NOTHING_TO_REQUEST', message: expect.stringContaining('because they are planned by need') });
      expect([await made(), await asked()]).toEqual([[], []]);
      // The other lines of the same order go on, and the answer names what was left out.
      const both = await sold([{ item: 'DESK', quantity: 1 }, { item: 'TOP', quantity: 2 }, { item: 'LEG', quantity: 3 }]);
      expect(await shop.good(shop.makeFor(both.id))).toMatchObject({ made: [{ item: 'TOP', quantity: 2 }], bought: 'LEG 3', planned: 'DESK' });
    });

    it('on a work order, and nothing is said of what is all reserved', async () => {
      await shop.activeBill(TOPS);
      await plan({ planned_by: 'need', get_it_by: 'buying' }, 'LEG');
      await shop.holds({ SCREW: 1000, GLUE: 100 });
      const { id } = await shop.released('DESK', 10);
      expect(await shop.good(shop.requestUnder(id))).toMatchObject({ outcome: 'can_be_made_and_planned', can_be_made: 'TOP', planned: 'LEG', lines: '1' });
      expect(await asked()).toEqual([[['TOP', 'MAIN', 10]]]);
      expect(await shop.makeUnder(id)).toMatchObject(nothing(expect.stringMatching(/These drafts already cover.*\nPlanned by need, .*: LEG\./)));
      await shop.holds({ LEG: 40 });
      const again = await shop.released('DESK', 10);
      expect((await shop.good(shop.requestUnder(again.id))).planned).toBe('');
    });

    it('Make on a level', async () => {
      await plan({ planned_by: 'need', get_it_by: 'making' }, 'DESK');
      await shop.activeBill(TOPS);
      const levels = [await shop.asking.level('DESK', 2, 10), await shop.asking.level('TOP', 2, 10)];
      expect(await shop.good(shop.makeLow(levels))).toMatchObject({ made: [{ item: 'TOP', quantity: 10 }], planned: 'DESK @ MAIN' });
      expect(await shop.makeLow(levels.slice(0, 1))).toMatchObject(nothing(expect.stringContaining('Planned by need, so the plan says what to make: DESK @ MAIN.')));
    });
  });

  describe('who may', () => {
    it('Production writes and withdraws its own requests, and nobody else makes what is missing', async () => {
      const { id } = await sold([{ item: 'DESK', quantity: 2 }]);
      const level = await shop.asking.level('DESK', 2, 10);
      const work = await shop.released('DESK', 1);
      for (const role of ['sales', 'shopFloor', 'purchasing', 'manager', 'employee'] as const) {
        for (const answer of [await shop.makeFor(id, role), await shop.makeLow([level], role), await shop.makeUnder(work.id, role), await shop.requestUnder(work.id, role)])
          expect([role, answer.ok, [403, 404].includes(answer.status)]).toEqual([role, false, true]);
      }
      expect([await shop.drafts(), await shop.asking.requests()]).toEqual([[], []]);
      const request = await shop.asking.requested([['LEG', 4]], 'production');
      await shop.asking.asks('withdraw', request.id, {}, 'production');
      expect(await shop.call('production', 'PATCH', `/data/erp_purchase_request_line/${request.lines[0]}`, { quantity: 5 })).toMatchObject({ ok: true });
      await shop.asking.asks('delete', request.id, {}, 'production');
      expect(await shop.asking.requests()).toEqual([]);
    });
  });
  it('counts a box as what it holds', async () => {
    const { id, lines: [line] } = await sold([{ item: 'SCREW', quantity: 1, unit: UNITS.box }]);
    await shop.activeBill({ item: 'SCREW', makes: 1, lines: [{ item: 'BOARD', quantity: 1, how_taken: 'by_hand' }], operations: [] });
    await shop.asking.wanted([['SCREW', 60, { for: line }]], 'sales');
    await shop.good(shop.makeFor(id));
    expect(await made()).toEqual([['SCREW', 140, 'MAIN']]);
  });
});
