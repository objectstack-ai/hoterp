import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../../fixtures/stock-company';
import { credit } from '../../money/credit/credit';
import { openBlanketroom, type Blanketroom } from './acts';

/** What a blanket order means for stock, credit and *Order*: rules 323 and 329 of docs/stages/07/design.md. */
describe('A blanket order, what runs low and the credit limit', () => {
  let room: Blanketroom;
  const levels: string[] = [];
  beforeAll(async () => {
    room = await openBlanketroom();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(async () => {
    for (const id of levels.splice(0)) await room.call('manager', 'DELETE', `/data/erp_reorder_level/${id}`);
    await room.addsUp();
    await room.ordersAddUp();
  });
  const level = async (item: string, minimum: number, target: number) => {
    const { id } = await room.create('manager', 'erp_reorder_level', { item: room.idOf(item), warehouse: room.idOf('MAIN'), minimum, target });
    levels.push(id);
    return id;
  };

  it('EX-07-41 it is no demand, no supply and no debt', async () => {
    await room.desks(60);
    const { setCredit } = credit(room);
    await setCredit('NORTH', { credit_limit: 5000 });
    try {
      const desks = await level('DESK', 10, 20);
      const ba = await room.ba();
      await room.blanket('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 500, price: 0.08 }] });
      const checked = async () => {
        const { data } = await room.press('erp_item', 'erp_stock_by_warehouse', room.idOf('DESK'), 'sales');
        const { on_hand, free, projected } = data.stock.find((row: { warehouse: string }) => row.warehouse === 'MAIN');
        // Whether it is low, Order says.
        const { message } = await room.pressTicked('erp_reorder_level', 'erp_order_low_stock', [desks], 'purchasing');
        return { on_hand, free, projected, message };
      };
      const message = expect.stringContaining('Not low, so there is nothing to order');
      expect(await checked()).toEqual({ on_hand: 60, free: 60, projected: 60, message });
      const order = await room.ordered(50);
      expect(await room.costs('sales', order.lines[0])).toMatchObject({ price: 90, amount: 4500 });
      expect(await checked()).toMatchObject({ on_hand: 60, projected: 10, message });
      const more = await room.typed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 6 }] });
      const answer = await room.act('sales', 'confirm', more);
      expect(answer).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(/5,?040\.00/) });
      expect(await room.state('sales', ba)).toEqual({ agreed: 100, taken: 50, left: 50 });
    } finally {
      await setCredit('NORTH', { credit_limit: null });
    }
  });

  it('EX-07-42 Order on what runs low', async () => {
    const screw = room.idOf('SCREW');
    expect(await room.call('masterData', 'PATCH', `/data/erp_item/${screw}`, { preferred_supplier: room.idOf('PAINTCO') })).toMatchObject({ ok: true });
    const { id: offer } = await room.create('purchasing', 'erp_supplier_item', { item: screw, supplier: room.idOf('PAINTCO'), unit: UNITS.piece, price: 0.1, currency: 'USD' });
    const low = await level('SCREW', 10, 3000);
    await room.blanket('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 2000, price: 0.08 }] });
    const paintco = await room.blanket('purchase', { with: 'PAINTCO', lines: [{ item: 'SCREW', quantity: 2500, price: 0.09 }] });
    const pressed = await room.pressTicked('erp_reorder_level', 'erp_order_low_stock', [low], 'purchasing');
    expect(pressed, JSON.stringify(pressed)).toMatchObject({ ok: true });
    const [order] = await room.rows('erp_purchase_order');
    expect(pressed.data.over_blanket).toEqual([{ order: order.order_number, item: 'SCREW', blanket: paintco.number, left: '2500', asked: '3000' }]);
    expect(pressed.data.redirectUrl).toBeUndefined();
    expect(order.supplier).toBe(room.idOf('PAINTCO'));
    const lines = await room.rows('erp_purchase_order_line', { purchase_order: order.id });
    expect(lines.map((line) => [Number(line.quantity), Number(line.price), line.blanket_order_line])).toEqual([[3000, 0.09, paintco.lines[0]]]);
    const draft = { id: order.id as string };
    expect(await room.act('purchase', 'confirm', draft)).toMatchObject({ ok: false, code: 'BLANKET_NOT_ENOUGH' });
    await room.change('purchase', lines[0].id, { quantity: 2500 });
    const added = await room.addOrderLine('purchase', order.id, { item: 'SCREW', quantity: 500, price: null, warehouse: 'MAIN' } as never);
    expect(await room.costs('purchase', (added.data.record ?? added.data).id)).toMatchObject({ price: 0.1, from: null });
    await room.did('purchase', 'confirm', draft);
    expect(await room.state('purchase', paintco)).toEqual({ agreed: 2500, taken: 2500, left: 0 });
    await room.call('purchasing', 'DELETE', `/data/erp_supplier_item/${offer}`);
    await room.call('masterData', 'PATCH', `/data/erp_item/${screw}`, { preferred_supplier: null });
  });
});
