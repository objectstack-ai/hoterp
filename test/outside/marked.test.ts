import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { UNITS } from '../fixtures/stock-company';
import { ownerOf } from '../restored/bin';
import { ordering } from './ordering';
import { receiving } from './receiving';
import { openShop, type Shop } from './shop';

const ORDER = 'erp_purchase_order_line';
const RECEIPT = 'erp_purchase_receipt_line';

/** The fields of outside work show on a line that is marked as such, for everybody who reads the line: also for Accounts, who may not open the operation, and for quality, who may not open the order (#894). */
describe('A line for outside work is marked', () => {
  let room: Shop;
  let acts: ReturnType<typeof ordering> & ReturnType<typeof receiving>;
  let owner: Awaited<ReturnType<typeof ownerOf>>;
  beforeAll(async () => {
    vi.stubEnv('OS_AUTOMATION_SCHEDULED_WORK_ENABLED', 'true');
    room = await openShop();
    acts = { ...ordering(room), ...receiving(room) };
    owner = await ownerOf(room);
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await room?.close();
  });
  beforeEach(async () => {
    await room.empty();
    await room.ready();
    await room.receive('MAIN', [{ item: 'TUBE', quantity: 1000 }]);
  });
  const HANGERS = { item: 'HANGER', quantity: 4, price: 1 };
  const isMarked = async (object: string, id: string) => Boolean((await room.rows(object, { id }))[0]!.outside_work);
  const linesOf = async (receipt: string) => (await room.rows(RECEIPT, { purchase_receipt: receipt })).sort((a, b) => a.line_number - b.line_number);
  /** The marks as somebody reads them. */
  const read = async (by: Parameters<Shop['call']>[0], object: string, ids: string[]) => {
    const all: boolean[] = [];
    for (const id of ids) { const { data } = await room.call(by, 'GET', `/data/${object}/${id}`); all.push(Boolean((data.record ?? data).outside_work)); }
    return all;
  };

  it('when Purchasing chooses the operation, chooses none any more, or orders none of it, whatever else is sent', async () => {
    const { id: work } = await room.usualOrder();
    const { lines } = await acts.purchase('Bright Coating', [{ for: [work], quantity: 20 }, HANGERS, { for: [work], quantity: 0 }]);
    expect(await Promise.all(lines.map((id) => isMarked(ORDER, id)))).toEqual([true, false, true]);
    await room.good(acts.editLine(lines[0]!, { outside_work: false }));
    await room.good(acts.editLine(lines[1]!, { outside_work: true }));
    expect(await Promise.all(lines.map((id) => isMarked(ORDER, id)))).toEqual([true, false, true]);
    await room.good(acts.editLine(lines[0]!, { work_order_operation: null }));
    await room.good(acts.editLine(lines[1]!, { work_order_operation: (await room.operation(work, 20)).id }));
    expect(await Promise.all(lines.map((id) => isMarked(ORDER, id)))).toEqual([false, true, true]);
  });

  it('by Order Outside Work, on its receipt, and on the reversal of that, for everybody who reads them', async () => {
    const { id: work } = await room.usualOrder();
    const { drafts } = await acts.orderOutside([work]);
    await room.good(acts.confirmOrder(drafts[0]!.id));
    const [ordered] = await room.rows(ORDER, { purchase_order: drafts[0]!.id });
    const goods = await acts.confirmedPurchase('Bright Coating', [{ ...HANGERS, warehouse: room.idOf('MAIN') }]);
    expect(await read('accounts', ORDER, [ordered!.id, goods.lines[0]!])).toEqual([true, false]);

    const received = async (order: string, line: string) => {
      await room.good(room.press('erp_purchase_order', 'erp_receive', order, 'clerk'));
      return (await room.rows(RECEIPT, { order_line: line }))[0]!;
    };
    const [first, other] = [await received(drafts[0]!.id, ordered!.id), await received(goods.id, goods.lines[0]!)];
    const typed = await linesOf((await acts.draftReceipt([{ for: goods.lines[0]!, good: 1 }, { for: ordered!.id, good: 1 }])).id);
    for (const by of ['accounts', 'inspector'] as const) expect(await read(by, RECEIPT, [first.id, other.id, ...typed.map(({ id }) => id)])).toEqual([true, false, false, true]);
    // Another order line on the same line of the draft.
    await room.good(room.call('clerk', 'PATCH', `/data/${RECEIPT}/${typed[1]!.id}`, { order_line: goods.lines[0]! }));
    expect(await isMarked(RECEIPT, typed[1]!.id)).toBe(false);

    for (const { purchase_receipt } of [first, other, typed[0]!]) await room.good(room.call('clerk', 'DELETE', `/data/erp_purchase_receipt/${purchase_receipt}`));
    const { id } = await acts.receiveWork([{ for: ordered!.id, good: 5, scrapped: 1 }]);
    const back = await acts.reverseReceipt(id);
    expect((await linesOf(back.id)).map(({ outside_work }) => outside_work)).toEqual([true]);
  });

  it('on a receipt by nobody who only says so: scrap stays refused on a line of goods', async () => {
    const goods = await acts.confirmedPurchase('Bright Coating', [{ ...HANGERS, warehouse: room.idOf('MAIN') }]);
    const { id: receipt } = await acts.draftReceipt([{ for: goods.lines[0]!, good: 1 }]);
    const [line] = await linesOf(receipt);
    const scrap = { scrapped_quantity: 1, scrap_reason: 'work' };
    const refused = { ok: false, status: 400, message: expect.stringContaining('HANGER is not outside work for a work order') };
    await room.good(room.call('clerk', 'PATCH', `/data/${RECEIPT}/${line!.id}`, { outside_work: true }));
    expect(await isMarked(RECEIPT, line!.id)).toBe(false);
    for (const sent of [scrap, { outside_work: true, ...scrap }]) {
      expect(await room.call('clerk', 'PATCH', `/data/${RECEIPT}/${line!.id}`, sent)).toMatchObject(refused);
      expect(await room.call('clerk', 'POST', `/data/${RECEIPT}`, { purchase_receipt: receipt, order_line: goods.lines[0]!, quantity: 1, ...sent })).toMatchObject(refused);
    }
    expect((await linesOf(receipt)).map(({ outside_work, scrapped_quantity }) => [Boolean(outside_work), Number(scrapped_quantity ?? 0)])).toEqual([[false, 0]]);
  });

  it('also when it comes back from the recycle bin, and was deleted before there was a mark', async () => {
    const { id: work } = await room.usualOrder();
    const order = await acts.purchase('Bright Coating', [HANGERS, { for: [work], quantity: 20 }, { for: [work], quantity: 0 }]);
    await room.stack.kernel.getService<any>('objectql').update(ORDER, { outside_work: null }, { multi: true, where: { outside_work: true }, context: { isSystem: true } });
    await owner.remove(ORDER, order.lines[1]!);
    expect(await owner.restore(ORDER, order.lines[1]!)).toMatchObject({ ok: true });
    expect(await isMarked(ORDER, order.lines[1]!)).toBe(true);
    await owner.remove('erp_purchase_order', order.id);
    expect(await owner.restore('erp_purchase_order', order.id)).toMatchObject({ ok: true });
    expect(await Promise.all(order.lines.map((id) => isMarked(ORDER, id)))).toEqual([false, true, true]);
  });

  it('after an update by the job, which writes nothing else and finds nothing the second time', async () => {
    const { id: work } = await room.usualOrder();
    const order = await acts.confirmedPurchase('Bright Coating', [{ for: [work], quantity: 12 }, { ...HANGERS, warehouse: room.idOf('MAIN') }, { for: [work], quantity: 8 }]);
    const lines = [{ for: order.lines[0]!, good: 5, scrapped: 1 }, { for: order.lines[1]!, good: 2 }, { for: order.lines[2]!, good: 3 }];
    await acts.receiveWork(lines);
    await acts.draftReceipt(lines);
    const gone = await room.usualOrder();
    const cancelled = await acts.confirmedPurchase('Bright Coating', [{ for: [gone.id], quantity: 20 }]);
    await room.good(acts.cancelOrder(cancelled.id));
    // Two reopened orders, for services that are counted in pieces and in kilograms: of all lines that the job writes at once, none may get the unit of another one (#768).
    const kilograms = { base_unit: UNITS.kilogram, decimals: 3, batch_tracked: false };
    for (const [code, values] of Object.entries({ POWDER: kilograms, MILLING: { kind: 'service', ...kilograms } })) room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, ...values })).id);
    const milling = { operation_number: 10, name: 'Mill', service: room.idOf('MILLING'), work_center: room.idOf('JOINER') };
    await room.good(room.activate((await room.bill('POWDER', [milling], [['TUBE', 1, 'by_hand', 10]])).id));
    const powder = await room.draftWorkOrder({ product: 'POWDER', quantity: 6 });
    await room.good(room.release(powder.id));
    const pieces = await acts.confirmedPurchase('Bright Coating', [{ for: [(await room.usualOrder()).id], quantity: 8 }]);
    const milled = await acts.confirmedPurchase('Oak Works', [{ for: [powder.id, 10], quantity: 5 }]);
    for (const { id } of [pieces, milled]) await room.good(acts.reopenOrder(id));
    expect(await Promise.all([pieces, milled].map(async ({ lines }) => (await room.rows(ORDER, { id: lines[0]! }))[0]!.unit))).toEqual([UNITS.piece, UNITS.kilogram]);
    const engine = room.stack.kernel.getService<any>('objectql');
    await engine.update(ORDER, { id: cancelled.lines[0]!, work_order_operation: null }, { context: { isSystem: true } });

    const now = async () => (await Promise.all([ORDER, RECEIPT].map((object) => room.rows(object)))).flat().map(({ updated_at: _at, updated_by: _by, ...line }) => line).sort((a, b) => (a.id < b.id ? -1 : 1));
    const before = await now();
    expect(before.filter(({ outside_work }) => outside_work)).toHaveLength(9);
    for (const object of [ORDER, RECEIPT]) await engine.update(object, { outside_work: null }, { multi: true, where: { outside_work: true }, context: { isSystem: true } });
    const job = async () => {
      await room.stack.kernel.getService<any>('job').trigger('erp_fill_in_orders');
      expect((await room.rows('sys_job_run', { job_name: 'erp_fill_in_orders' })).filter(({ status }) => status !== 'success')).toEqual([]);
      return now();
    };
    const plain = (lines: Record<string, any>[]) => lines.map((line) => ({ ...line, outside_work: Boolean(line.outside_work) }));
    const filled = await job();
    expect(plain(filled)).toEqual(plain(before));
    const written = await room.rows(ORDER);
    expect(await job()).toEqual(filled);
    expect(await room.rows(ORDER)).toEqual(written);
  });
});
