import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { chooseDollars, MONEY_RECORDS } from '../money/accounts-office';
import { openHeldRoom, type HeldRoom } from './held-room';

// The last sentence of rule 218 of docs/stages/06-quality/design.md.
describe('Bill names what waits for inspection or is held, and makes its draft all the same', () => {
  let room: HeldRoom;
  beforeAll(async () => {
    room = await openHeldRoom();
    await chooseDollars(room);
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    const engine = room.stack.kernel.getService<any>('objectql');
    for (const object of MONEY_RECORDS) await engine.delete(object, { where: { id: { $ne: '' } }, multi: true, context: { isSystem: true } });
    await room.empty();
  });
  afterEach(async () => {
    await room.addsUp();
    await room.heldAddsUp();
  });

  /** Two items with a plan and one without, 5 of each received. */
  const received = async () => {
    const { lines, id } = await room.confirmed('purchase', { with: 'BOARDMILL', lines: ['PANEL', 'GLUE', 'SCREW'].map((item) => ({ item, quantity: 5 })) });
    await room.batch('GLUE', 'L1');
    const receipt = await room.received({ with: 'BOARDMILL', lines: lines.map((line, i) => ({ for: line, quantity: 5, ...(i === 1 ? { batch: 'L1' } : {}) })) });
    const [{ order_number }] = await room.rows('erp_purchase_order', { id });
    return { id, lines, receipt, order_number };
  };
  const bill = async (object: string, action: string, id: string, params = {}, by: 'accounts' | 'accountsManager' = 'accounts') => {
    const answer = await room.press(object, action, id, by, params);
    expect(answer.ok, answer.message).toBe(true);
    const lines = await room.rows('erp_purchase_bill_line', { purchase_bill: answer.data.drafts[0].id });
    return { data: answer.data, quantities: lines.sort((a, b) => a.line_number - b.line_number).map(({ quantity }) => Number(quantity)) };
  };
  const billed = async (order: string) => {
    const { data, quantities } = await bill('erp_purchase_order', 'erp_bill_purchase_orders', order);
    // So that the next one has everything on it again.
    expect(await room.call('accounts', 'DELETE', `/data/erp_purchase_bill/${data.drafts[0].id}`)).toMatchObject({ ok: true });
    expect(quantities).toEqual([5, 5, 5]);
    return data.not_settled;
  };

  it('from an order: what waits, then what is held, until somebody has decided', async () => {
    const { id, receipt, order_number } = await received();
    const numbers = await Promise.all(receipt.lines.slice(0, 2).map(async (line: string) => (await room.inspections({ source_line: line }))[0].inspection_number));
    expect(await billed(id)).toEqual([
      { document: order_number, line: 1, item: 'PANEL-18', open: numbers[0] },
      { document: order_number, line: 2, item: 'GLUE', open: numbers[1] },
    ]);

    const { hold } = await room.finishedOf(receipt.lines[0], 2);
    await room.finishedOf(receipt.lines[1], 0);
    expect(await billed(id)).toEqual([{ document: order_number, line: 1, item: 'PANEL-18', open: (await room.heldAs(hold)).hold_number }]);

    expect(await room.decide(hold, 'use', undefined, { note: 'Good enough' })).toMatchObject({ ok: true });
    expect(await billed(id)).toBeUndefined();
  });

  it('from a receipt, from lines, and for Settled Outside', async () => {
    const { lines, receipt } = await received();
    const ofPanel = [expect.objectContaining({ line: 1, item: 'PANEL-18' })];
    await room.finishedOf(receipt.lines[1], 0);
    const { data } = await bill('erp_purchase_receipt', 'erp_bill_receipts', receipt.id);
    expect(data.not_settled).toEqual(ofPanel);
    expect(data).not.toHaveProperty('redirectUrl'); // the dialog has to be read
    await room.call('accounts', 'DELETE', `/data/erp_purchase_bill/${data.drafts[0].id}`);
    expect((await bill('erp_purchase_order_line', 'erp_bill_purchase_lines', lines[1])).data.not_settled).toBeUndefined();
    expect((await bill('erp_purchase_order_line', 'erp_settle_purchase_lines', lines[0], { note: 'A gift' }, 'accountsManager')).data.not_settled).toEqual(ofPanel);
  });

  it('a line that is on another draft already is not named again', async () => {
    const { id, lines } = await received();
    await bill('erp_purchase_order_line', 'erp_bill_purchase_lines', lines[0]);
    const { data } = await bill('erp_purchase_order', 'erp_bill_purchase_orders', id);
    expect(data.not_settled).toEqual([expect.objectContaining({ line: 2 })]);
  });

  it('goods that were bought without an order', async () => {
    const movement = await room.receipt('PANEL', 5);
    const [{ movement_number }] = await room.rows('erp_stock_movement', { id: movement.id });
    const [{ inspection_number }] = await room.inspections();
    const { data, quantities } = await bill('erp_stock_movement', 'erp_bill_bought_goods', movement.id);
    expect(quantities).toEqual([5]);
    expect(data.not_settled).toEqual([{ document: movement_number, line: 1, item: 'PANEL-18', open: inspection_number }]);
  });
});
