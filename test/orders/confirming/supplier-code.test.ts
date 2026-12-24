import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../../fixtures/stock-company';
import { openConfirming, type Confirming } from './acts';

/** What the supplier calls an item stands on the line of a purchase order and is printed: docs/stages/02/examples.md, *On paper*. */
describe("The supplier's code of an item on a purchase order", () => {
  let room: Confirming;
  beforeAll(async () => {
    room = await openConfirming();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());

  const supplierItem = async (item: string, supplier: string, supplier_code?: string) =>
    (await room.create('purchasing', 'erp_supplier_item', { item: room.idOf(item), supplier: room.idOf(supplier), unit: UNITS.piece, supplier_code })).id as string;
  const change = async (object: string, id: string, values: Record<string, unknown>) =>
    expect(await room.call('purchasing', 'PATCH', `/data/${object}/${id}`, values)).toMatchObject({ ok: true });
  const codes = async (order: { id: string }) =>
    (await room.rows('erp_purchase_order_line', { purchase_order: order.id })).sort((a, b) => a.line_number - b.line_number).map((line) => line.supplier_code ?? null);
  const LINES = [{ item: 'DESK', quantity: 5 }, { item: 'SCREW', quantity: 200 }];

  it('EX-02-122 the supplier gives an item another code', async () => {
    const theirs = await supplierItem('DESK', 'MILL', 'M-100');
    const order = await room.confirmed('purchase', { with: 'MILL', lines: LINES });
    expect(await codes(order)).toEqual(['M-100', null]);
    await change('erp_supplier_item', theirs, { supplier_code: 'M-200' });
    expect(await codes(order)).toEqual(['M-100', null]);
    await room.did('purchase', 'reopen', order);
    expect(await codes(order)).toEqual(['M-100', null]);
    await room.did('purchase', 'confirm', order);
    expect(await codes(order)).toEqual(['M-200', null]);
    expect(await room.head('purchase', order)).toMatchObject({ revision: 2 });
    const { data: copy } = await room.did('purchase', 'copy', order);
    expect(await codes(copy)).toEqual(['M-200', null]);
  });

  it('is there on a draft, and follows the item but not another change of the line', async () => {
    const theirs = await supplierItem('DESK', 'MILL', 'M-100');
    await supplierItem('SCREW', 'PAINTCO', 'P-7'); // of another supplier
    const order = await room.draftOrder('purchase', { with: 'MILL', lines: LINES });
    expect(await codes(order)).toEqual(['M-100', null]);
    await change('erp_supplier_item', theirs, { supplier_code: 'M-200' });
    await room.edit('purchase', order.lines[0], { quantity: 6 });
    expect(await codes(order)).toEqual(['M-100', null]);
    await room.edit('purchase', order.lines[1], { item: room.idOf('DESK') });
    await room.edit('purchase', order.lines[0], { item: room.idOf('SCREW') });
    expect(await codes(order)).toEqual([null, 'M-200']);
  });

  it('is that of the supplier whom the order names when it is confirmed', async () => {
    await supplierItem('DESK', 'MILL', 'M-100');
    await supplierItem('SCREW', 'PAINTCO', 'P-7');
    const order = await room.draftOrder('purchase', { with: 'MILL', lines: LINES });
    await change('erp_purchase_order', order.id, { supplier: room.idOf('PAINTCO') });
    await room.did('purchase', 'confirm', order);
    expect(await codes(order)).toEqual([null, 'P-7']);
  });

  it('goes when the supplier has none any more', async () => {
    const theirs = await supplierItem('DESK', 'MILL', 'M-100');
    const order = await room.confirmed('purchase', { with: 'MILL', lines: LINES });
    await change('erp_supplier_item', theirs, { supplier_code: null });
    await room.did('purchase', 'reopen', order);
    await room.did('purchase', 'confirm', order);
    expect(await codes(order)).toEqual([null, null]);
  });

  it('is not what a person enters on the line', async () => {
    await supplierItem('DESK', 'MILL', 'M-100');
    const order = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 5, supplier_code: 'MINE' } as never] });
    await room.call('purchasing', 'PATCH', `/data/erp_purchase_order_line/${order.lines[0]}`, { supplier_code: 'MINE' });
    expect(await codes(order)).toEqual(['M-100']);
  });

  it('is that of today on a copy', async () => {
    const theirs = await supplierItem('DESK', 'MILL', 'M-100');
    const order = await room.confirmed('purchase', { with: 'MILL', lines: LINES });
    await change('erp_supplier_item', theirs, { supplier_code: 'M-200' });
    const { data } = await room.did('purchase', 'copy', order);
    expect(await codes(data)).toEqual(['M-200', null]);
  });

  it('is seen by who sees no prices', async () => {
    await supplierItem('DESK', 'MILL', 'M-100');
    const { lines: [line] } = await room.confirmed('purchase', { with: 'MILL', lines: LINES });
    const { record } = (await room.call('clerk', 'GET', `/data/erp_purchase_order_line/${line}`)).data;
    expect(record).toMatchObject({ supplier_code: 'M-100' });
    expect(record).not.toHaveProperty('price');
  });
});
