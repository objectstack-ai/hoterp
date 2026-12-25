import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openHeldRoom, type Decision, type HeldRoom } from './held-room';
import { workThatNeeds } from './work-for';

// Rules 214 and 216 of docs/stages/06-quality/design.md.
describe('Reversing what brought or took held goods', () => {
  let room: HeldRoom;
  beforeAll(async () => {
    room = await openHeldRoom();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(async () => {
    await room.addsUp();
    await room.heldAddsUp();
    await room.ordersAddUp();
  });

  const refused = (code: string, ...says: string[]) => ({ ok: false, code, message: expect.stringMatching(new RegExp(says.join('.*') || '.')) });
  /** A receipt of PANEL from Board Mill without an order, finished with some of it rejected. */
  const inspected = async (quantity: number, rejected: number) => {
    const receipt = await room.receive('MAIN', [{ item: 'PANEL', quantity }], { supplier: room.idOf('BOARDMILL') });
    return { receipt, ...(await room.finishedOf(receipt.lines[0], rejected)) };
  };
  /** The same for an order, which may be for a sales order. */
  const ordered = async (quantity: number, rejected: number, sales_order_line?: string) => {
    const order = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'PANEL', quantity, ...(sales_order_line ? { sales_order_line } : {}) }] });
    const receipt = await room.received({ with: 'BOARDMILL', lines: [{ for: order.lines[0], quantity }] });
    return { order, line: order.lines[0], receipt, ...(await room.finishedOf(receipt.lines[0], rejected)) };
  };
  const reserved = async (line: string) => (await room.line('sales', line)).reserved;

  it('they would not take them (EX-06-126)', async () => {
    const { hold, line } = await ordered(100, 8);
    const back = await room.decide(hold, 'back', undefined, { replacement: true });
    expect(await room.postGoods('purchase', back.data)).toMatchObject({ ok: true });
    await room.reversed('purchase', back.data);
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 100, held: 8, usable: 92 });
    expect((await room.line('purchase', line)).open).toBe(0);
    expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 8 });
    expect(await room.decisionsOn(hold)).toMatchObject([{ quantity: 8, taken_back: true }]);
  });

  it('the wrong receipt, inspected already (EX-06-137)', async () => {
    const { receipt, hold, inspection } = await inspected(100, 8);
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', receipt.id, 'manager')).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 0, waiting: 0, held: 0 });
    expect(await room.heldAs(hold)).toMatchObject({ status: 'cancelled', left: 0, not_ok: 8 });
    expect((await room.rows('erp_inspection', { id: inspection }))[0]).toMatchObject({ status: 'done', source_reversed: true });
    expect(await room.decide(hold, 'scrap')).toMatchObject(refused('HOLD_CLOSED', 'is cancelled'));

    const other = await inspected(100, 8);
    await room.issue('MAIN', [{ item: 'PANEL', quantity: 1 }]);
    expect((await room.press('erp_stock_movement', 'erp_reverse_movement', other.receipt.id, 'manager')).code).toBe('NOT_ENOUGH_STOCK');
    expect(await room.heldAs(other.hold)).toMatchObject({ status: 'open', left: 8 });
  });

  describe('what is missing for a reversal is told without what the reversal itself ends', () => {
    const refusalOf = async (receipt: { id: string }) => (await room.press('erp_stock_movement', 'erp_reverse_movement', receipt.id, 'manager')).message;

    it('its holds, but the holds of others are named', async () => {
      const { receipt } = await inspected(100, 8);
      await room.issue('MAIN', [{ item: 'PANEL', quantity: 1 }]);
      expect(await refusalOf(receipt)).toContain('Not enough PANEL-18 in MAIN: 100 asked, 99 on hand.');
      const { data: other } = await room.hold('PANEL', 5);
      expect(await refusalOf(receipt)).toContain(`100 asked, 99 on hand, and 5 of them are held (${other.hold_number}, ask `);
    });

    it('its inspections', async () => {
      const receipt = await room.receipt('PANEL', 50);
      const [{ id }] = await room.inspections({ source_record: receipt.id });
      expect(await room.split(id, 20)).toMatchObject({ ok: true });
      await room.finished(id);
      await room.issue('MAIN', [{ item: 'PANEL', quantity: 10 }]);
      expect(await refusalOf(receipt)).toContain('Not enough PANEL-18 in MAIN: 50 asked, 40 on hand.');
    });
  });

  // Whoever reverses the receipt takes it first. A decision that comes in between sees that before it reads the hold.
  it('nothing is decided any more once what the goods came with is reversed, though the hold is still open', async () => {
    const { receipt, hold } = await inspected(20, 8);
    const saysThat = (status: string) => room.asSystem('erp_stock_movement', { id: receipt.id, status });
    await saysThat('reversed');
    for (const decision of ['good', 'use', 'again', 'scrap', 'back'] as const)
      expect(await room.decide(hold, decision, 1, { note: 'Too late' }), decision).toMatchObject(refused('HOLD_CLOSED', 'is cancelled'));
    await saysThat('posted');
    expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 8 });
    expect(await room.decisionsOn(hold)).toEqual([]);
  });

  it('a part inspected, then the receipt reversed (EX-06-160)', async () => {
    const receipt = await room.receipt('PANEL', 100);
    const [whole] = await room.inspections();
    expect((await room.split(whole.id, 0.5)).code).toBe('QUANTITY_NOT_POSSIBLE');
    expect(await room.split(whole.id, 20)).toMatchObject({ ok: true });
    const [part] = await room.inspections({ quantity: 20 });
    const { hold_id: hold } = await room.finished(part.id, 5);
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 100, waiting: 80, held: 5, usable: 15 });
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', receipt.id, 'manager')).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 0, waiting: 0, held: 0, usable: 0 });
    expect((await room.heldAs(hold as string)).status).toBe('cancelled');
    expect((await room.inspections()).map(({ quantity, status }) => [quantity, status]).sort()).toEqual([[20, 'done'], [80, 'cancelled']]);
  });

  it('the wrong receipt (EX-06-136)', async () => {
    const receipt = await room.receipt('PANEL', 100);
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', receipt.id, 'manager')).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 0, waiting: 0, held: 0 });
    const [{ id, status }] = await room.inspections();
    expect(status).toBe('cancelled');
    expect((await room.start(id)).code).toBe('INSPECTION_CLOSED');
  });

  it('reversed after some were scrapped (EX-06-138)', async () => {
    const { receipt, hold } = await inspected(100, 8);
    const scrap = await room.decide(hold, 'scrap', 3);
    const reverse = (id: string) => room.press('erp_stock_movement', 'erp_reverse_movement', id, 'manager');
    expect(await reverse(receipt.id)).toMatchObject(refused('HELD_GOODS_TAKEN', scrap.data.movement_number, 'has taken goods from', 'Reverse it first'));
    expect(await reverse(scrap.data.id)).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 100, held: 8 });
    expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 8 });
    expect(await reverse(receipt.id)).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 0, held: 0 });
  });

  it('a return for an order that is taken back reserves nothing (EX-06-157)', async () => {
    const sales = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'PANEL', quantity: 6 }] });
    const { hold } = await ordered(6, 2, sales.lines[0]);
    const now = async () => ({ ...(await room.at('PANEL')), reserved: await reserved(sales.lines[0]) });
    expect(await now()).toMatchObject({ on_hand: 6, held: 2, usable: 4, reserved: 4 });
    const back = await room.decide(hold, 'back');
    expect(await room.postGoods('purchase', back.data)).toMatchObject({ ok: true });
    expect(await now()).toMatchObject({ on_hand: 4, held: 0, usable: 4, reserved: 4 });
    await room.reversed('purchase', back.data);
    expect(await now()).toMatchObject({ on_hand: 6, held: 2, usable: 4, reserved: 4 });
    expect(await room.decide(hold, 'good')).toMatchObject({ ok: true });
    expect(await now()).toMatchObject({ on_hand: 6, held: 0, usable: 6, reserved: 6 });
  });

  it('the same for what was bought for a work order, and reversing the receipt gives it all back', async () => {
    const work = await workThatNeeds(room, 'PANEL');
    const order = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'PANEL', quantity: 6, work_order_material: work.material }] });
    const receipt = await room.received({ with: 'BOARDMILL', lines: [{ for: order.lines[0], quantity: 6 }] });
    const { hold } = await room.finishedOf(receipt.lines[0], 2);
    const now = async () => ({ ...(await room.at('PANEL')), reserved: await work.reserved() });
    expect(await now()).toMatchObject({ on_hand: 6, held: 2, usable: 4, reserved: 4 });
    const back = await room.decide(hold, 'back');
    expect(await room.postGoods('purchase', back.data)).toMatchObject({ ok: true });
    expect(await now()).toMatchObject({ on_hand: 4, held: 0, usable: 4, reserved: 4 });
    await room.reversed('purchase', back.data);
    expect(await now()).toMatchObject({ on_hand: 6, held: 2, usable: 4, reserved: 4 });
    expect(await room.decide(hold, 'use', 1, { note: 'Good enough' })).toMatchObject({ ok: true });
    expect(await now()).toMatchObject({ on_hand: 6, held: 1, usable: 5, reserved: 5 });
    await room.reversed('purchase', receipt);
    expect(await now()).toMatchObject({ on_hand: 0, held: 0, usable: 0, reserved: 0 });
  });

  it('scrapped, and found to be good (EX-06-159)', async () => {
    const { hold } = await inspected(100, 8);
    const scrap = await room.decide(hold, 'scrap', 3);
    expect(await room.decide(hold, 'good', 5)).toMatchObject({ ok: true });
    expect(await room.heldAs(hold)).toMatchObject({ status: 'decided', left: 0 });
    expect(await room.decide(hold, 'good', 1)).toMatchObject(refused('HOLD_CLOSED', 'Nothing is left on'));
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', scrap.data.id, 'manager')).toMatchObject({ ok: true });
    expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 3, not_ok: 3 });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 100, held: 3, usable: 97 });
  });

  it('inspected three times, then reversed (EX-06-158)', async () => {
    const { receipt, hold } = await inspected(100, 20);
    expect(await room.decide(hold, 'good', 5)).toMatchObject({ ok: true });
    expect(await room.decide(hold, 'use', 4, { note: 'Good enough' })).toMatchObject({ ok: true });
    const scrap = await room.decide(hold, 'scrap', 3);
    expect(await room.decide(hold, 'again', 6)).toMatchObject({ ok: true });
    // One of the six is rejected again.
    const [second] = await room.rows('erp_inspection', { hold });
    await room.finished(second.id, 1);
    const other = await room.holdOf(second.id);
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 97, waiting: 0, held: 3 });

    expect(await room.decide(other.id, 'again', 1)).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 97, waiting: 1, held: 2, usable: 94 });
    const reverse = (id: string) => room.press('erp_stock_movement', 'erp_reverse_movement', id, 'manager');
    expect(await reverse(receipt.id)).toMatchObject(refused('HELD_GOODS_TAKEN', scrap.data.movement_number));
    expect(await reverse(scrap.data.id)).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 100, waiting: 1, held: 5, usable: 94 });
    expect(await reverse(receipt.id)).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 0, waiting: 0, held: 0, usable: 0 });
    for (const id of [hold, other.id]) expect((await room.heldAs(id)).status).toBe('cancelled');
    expect((await room.rows('erp_inspection')).map(({ status, source_reversed }) => [status, Boolean(source_reversed)]).sort()).toEqual([['cancelled', true], ['done', true], ['done', true]]);
  });

  it('reversing a receipt ends what came of each of its lines, and a draft for one of its holds is not posted', async () => {
    await room.batch('GLUE', 'L1', day(-1));
    await room.batch('GLUE', 'L2');
    const receipt = await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 5 }, { item: 'GLUE', batch: 'L2', quantity: 7 }, { item: 'LEG', quantity: 3 }], { supplier: room.idOf('MILL'), date: day(-2) });
    const holds: string[] = [];
    for (const [i, line] of receipt.lines.slice(0, 2).entries()) {
      const [{ id }] = await room.inspections({ source_line: line });
      expect(await room.split(id, 3)).toMatchObject({ ok: true });
      const [part] = await room.inspections({ source_line: line, quantity: 3 });
      holds.push((await room.finished(part.id, 2 + i)).hold_id as string);
    }
    // An expired batch is scrapped and returned all the same (rule 16).
    const scrap = await room.decide(holds[0], 'scrap', 0.5);
    expect(scrap).toMatchObject({ ok: true });
    const draft = await room.decide(holds[0], 'back');
    const reverse = (id: string) => room.press('erp_stock_movement', 'erp_reverse_movement', id, 'manager');
    expect(await reverse(scrap.data.id)).toMatchObject({ ok: true });
    expect(await reverse(receipt.id)).toMatchObject({ ok: true });
    for (const batch of ['L1', 'L2']) expect(await room.at('GLUE', 'MAIN', batch)).toMatchObject({ on_hand: 0, waiting: 0, held: 0 });
    expect(await room.post(draft.data.id)).toMatchObject(refused('HELD_GOODS_GONE', 'is cancelled', 'Delete the line'));
  });

  it("reversing a customer's return ends what came of it", async () => {
    await room.desks(3);
    const { line } = await room.sold(3);
    const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: line, quantity: 3 }] });
    const back = await room.cameBack('sales', delivery);
    const { hold } = await room.finishedOf(back.lines[0], 1);
    // *Inspect Again* has the kind and the customer of the first, and the hold does not know them.
    expect(await room.decide(hold, 'again')).toMatchObject({ ok: true });
    expect(await room.rows('erp_inspection', { hold })).toMatchObject([{ kind: 'returned_by_customer', customer: room.idOf('NORTH') }]);
    await room.reversed('sales', back);
    expect(await room.at('DESK')).toMatchObject({ on_hand: 0, waiting: 0, held: 0 });
    expect((await room.heldAs(hold)).status).toBe('cancelled');
  });
});
