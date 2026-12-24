import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../../fixtures/stock-company';
import { openOrderroom } from '../orderroom';
import { delivering } from './acts';

/** docs/stages/02/design.md, *Screens*: a barcode on the line of a receipt or a delivery picks the order line and, as in stage 1, the unit. */
describe('A barcode picks the order line', () => {
  const open = async () => {
    const room = await openOrderroom();
    return { ...room, ...delivering(room) };
  };
  let room: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    room = await open();
    const change = async (object: string, id: string, values: Record<string, unknown>) =>
      expect(await room.call('masterData', 'PATCH', `/data/${object}/${id}`, values)).toMatchObject({ ok: true });
    await change('erp_item', room.idOf('DESK'), { barcode: '111' });
    await change('erp_item', room.idOf('SCREW'), { barcode: '222' });
    const [box] = await room.rows('erp_item_unit', { item: room.idOf('SCREW'), unit: UNITS.box });
    await change('erp_item_unit', box.id, { barcode: '223' });
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(async () => {
    await room.addsUp();
    await room.ordersAddUp();
  });

  const SIDES = [
    { side: 'sales', document: 'erp_delivery', party: 'customer', who: 'NORTH', other: 'SOUTH' },
    { side: 'purchase', document: 'erp_purchase_receipt', party: 'supplier', who: 'MILL', other: 'PAINTCO' },
  ] as const;

  it.each(SIDES)('on the $side side: the first line of the draft with that item, else the first open order line', async ({ side, document, party, who, other }) => {
    const order = (lines: Parameters<typeof room.confirmed>[1]['lines'], whose: string = who) => room.confirmed(side, { with: whose, lines });
    const scan = async (draft: string, values: Record<string, unknown>) =>
      room.call('clerk', 'POST', `/data/${document}_line`, { [document.slice(4)]: draft, quantity: 1, ...values });
    /** The order line and the unit that a barcode brought. */
    const picked = async (draft: string, values: Record<string, unknown>) => {
      const answer = await scan(draft, values);
      expect(answer).toMatchObject({ ok: true });
      const { order_line, unit, item, base_unit, scanned_barcode } = answer.data.record ?? answer.data;
      expect([scanned_barcode ?? null, base_unit]).toEqual([null, UNITS.piece]);
      return [order_line, unit, room.codeOf(item)];
    };
    await order([{ item: 'DESK', quantity: 1 }], other);
    const first = await order([{ item: 'SCREW', quantity: 9 }, { item: 'DESK', quantity: 5, warehouse: 'SHOP' }]);
    const second = await order([{ item: 'DESK', quantity: 5 }, { item: 'DESK', quantity: 6 }, { item: 'SCREW', quantity: 2, unit: UNITS.box }]);
    const draft = (await room.create('clerk', document, { [party]: room.idOf(who), warehouse: room.idOf('MAIN') })).id;

    // Nothing on the draft yet: the first that is open, those for its warehouse before the others.
    expect(await picked(draft, { scanned_barcode: ' 111 ' })).toEqual([second.lines[0], UNITS.piece, 'DESK']);
    expect(await picked(draft, { scanned_barcode: '223' })).toEqual([first.lines[0], UNITS.box, 'SCREW']);
    // Now the draft has the item, on the line that somebody chose.
    const chosen = (await room.create('clerk', document, { [party]: room.idOf(who), warehouse: room.idOf('MAIN') })).id;
    expect(await picked(chosen, { order_line: second.lines[1] })).toEqual([second.lines[1], UNITS.piece, 'DESK']);
    expect(await picked(chosen, { scanned_barcode: '111' })).toEqual([second.lines[1], UNITS.piece, 'DESK']);
    // An order line that is chosen beside the barcode stays when it is for that item, and the unit is that of the barcode.
    expect(await picked(chosen, { scanned_barcode: '111', order_line: second.lines[0] })).toEqual([second.lines[0], UNITS.piece, 'DESK']);
    expect(await picked(chosen, { scanned_barcode: '222', order_line: second.lines[2] })).toEqual([second.lines[2], UNITS.piece, 'SCREW']);
    // Another unit beside the barcode is refused, as in stage 1. The word for its unit is as good as the code.
    expect(await scan(chosen, { scanned_barcode: '223', order_line: second.lines[2], unit: UNITS.piece })).toMatchObject({
      ok: false,
      status: 409,
      message: 'Line 5: 223 is SCREW in XBX, but the line says H87. Enter XBX under Unit, or only the barcode.',
    });
    expect(await picked(chosen, { scanned_barcode: '223', unit: 'box' })).toEqual([second.lines[2], UNITS.box, 'SCREW']);
    // A line that names an order line keeps it: a box scanned over it gives its unit, and one of another item is refused.
    const [, line] = (await room.rows(`${document}_line`, { [document.slice(4)]: draft })).sort((a, b) => a.line_number - b.line_number);
    const over = (values: Record<string, unknown>) => room.call('clerk', 'PATCH', `/data/${document}_line/${line.id}`, values);
    expect(await over({ scanned_barcode: '222' })).toMatchObject({ ok: true });
    const saved = { order_line: first.lines[0], item: room.idOf('SCREW'), unit: UNITS.piece, scanned_barcode: null };
    expect((await room.rows(`${document}_line`, { id: line.id }))[0]).toMatchObject(saved);
    const refused = (number: number, barcode: string, item: string, named: string) => ({
      ok: false,
      status: 409,
      message: `Line ${number}: ${barcode} is ${item}, but this line is for ${named}. Enter the barcode on a new line, without an order line.`,
    });
    expect(await over({ scanned_barcode: '111' })).toMatchObject(refused(2, '111', 'DESK', 'SCREW'));
    expect((await room.rows(`${document}_line`, { id: line.id }))[0]).toMatchObject(saved);
    expect(await scan(chosen, { scanned_barcode: '111', order_line: second.lines[2] })).toMatchObject(refused(6, '111', 'DESK', 'SCREW'));
  });

  it.each(SIDES)('on the $side side: refuses a barcode that nothing has, and goods that the party has not ordered or whose order is not confirmed', async ({ side, document, party, who, other }) => {
    const late = await room.confirmed(side, { with: who, lines: [{ item: 'DESK', quantity: 5 }] });
    await room.did(side, 'reopen', late);
    await room.confirmed(side, { with: other, lines: [{ item: 'DESK', quantity: 5 }] });
    const draft = (await room.create('clerk', document, { [party]: room.idOf(who), warehouse: room.idOf('MAIN') })).id;
    const scan = (barcode: string) => room.call('clerk', 'POST', `/data/${document}_line`, { [document.slice(4)]: draft, quantity: 1, scanned_barcode: barcode });
    expect(await scan('999')).toMatchObject({ ok: false, status: 400, message: 'Line 1: no item or unit has the barcode 999.' });
    expect(await scan('111')).toMatchObject({ ok: false, status: 409, message: `Line 1: ${who} has nothing open with the barcode 111.` });
    expect(await room.rows(`${document}_line`)).toEqual([]);
  });
});
