import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS, day } from '../../fixtures/stock-company';
import { ownerOf } from '../../restored/bin';
import { openBlanketroom, type Blanketroom } from './acts';

/** Rule 25a of docs/stages/01/design.md, with rules 324 and 327 of docs/stages/07/design.md: what comes back from the recycle bin is checked as if it were entered now. */
describe('Blanket orders and the recycle bin', () => {
  let room: Blanketroom;
  let owner: Awaited<ReturnType<typeof ownerOf>>;
  beforeAll(async () => {
    room = await openBlanketroom();
    owner = await ownerOf(room);
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    await room.addsUp();
    await room.ordersAddUp();
  });
  const back = { ok: true };
  const total = async (object: string, id: string) => Number((await owner.one(object, id)).total);

  describe.each([['sales', 'customer', 'NORTH', 'SOUTH'], ['purchase', 'supplier', 'MILL', 'PAINTCO']] as const)('of %s', (side, party, one, other) => {
    const order = `erp_${side}_order`;
    const line = `${order}_line`;
    const blanket = `erp_blanket_${side}_order`;
    const agreed = (others: Record<string, unknown> = {}) => room.blanket(side, { with: one, lines: [{ item: 'DESK', quantity: 100, price: 90, discount: 10 }], ...others });
    const typed = () => room.typed(side, { with: one, lines: [{ item: 'DESK', quantity: 10 }, { item: 'SCREW', quantity: 1, price: 1 }] });

    it(`a line that names the blanket order of another ${party} by now stays away until the ${party} is back`, async () => {
      const from = await agreed();
      const { id, lines } = await typed();
      expect(await total(order, id)).toBe(811);
      await owner.remove(line, lines[0]!);
      await owner.change(order, id, { [party]: room.idOf(other) });
      expect(await owner.restore(line, lines[0]!)).toMatchObject({ ok: false, status: 409, code: 'NOT_FROM_THIS_BLANKET', message: expect.stringContaining(from.number) });
      expect([await owner.one(line, lines[0]!), await total(order, id)]).toEqual([undefined, 1]);

      await owner.change(order, id, { [party]: room.idOf(one) });
      expect(await owner.restore(line, lines[0]!)).toMatchObject(back);
      expect(await room.costs(side, lines[0]!)).toMatchObject({ price: 90, discount: 10, amount: 810, from: from.lines[0] });
      expect(await total(order, id)).toBe(811);
      await room.did(side, 'confirm', { id });
      expect(await room.state(side, from)).toEqual({ agreed: 100, taken: 10, left: 90 });
    });

    it('a line that names none comes back as it was, and a whole draft with its links', async () => {
      const { id, lines } = await typed();
      const from = await agreed();
      await owner.remove(line, lines[0]!);
      expect(await owner.restore(line, lines[0]!)).toMatchObject(back);
      expect(await room.costs(side, lines[0]!)).toMatchObject({ from: null });
      await room.change(side, lines[0]!, { blanket_order_line: from.lines[0] });
      await owner.remove(order, id);
      expect(await owner.restore(order, id)).toMatchObject(back);
      expect(await room.costs(side, lines[0]!)).toMatchObject({ from: from.lines[0] });
    });

    it('a line without a price gets the agreed one, and not that of the price list', async () => {
      // On the day of the order the blanket order does not run yet, and nothing else has a price for GLUE.
      const from = await room.blanket(side, { with: one, from: day(-5), lines: [{ item: 'GLUE', quantity: 100, price: 7, discount: 10 }] });
      const { id, lines } = await room.typed(side, { with: one, order_date: day(-10), lines: [{ item: 'GLUE', quantity: 2 }] });
      await room.change(side, lines[0]!, { blanket_order_line: from.lines[0], price: null });
      expect(await room.costs(side, lines[0]!)).toMatchObject({ price: null, from: from.lines[0] });
      await owner.change(order, id, { order_date: day(0) });
      await owner.remove(line, lines[0]!);
      expect(await owner.restore(line, lines[0]!)).toMatchObject(back);
      expect(await room.costs(side, lines[0]!)).toMatchObject({ price: 7, discount: 10, amount: 12.6 });
      expect(await total(order, id)).toBe(12.6);
    });

    it('every line without a price of a whole draft gets the agreed one and its amount, and Confirm the right total', async () => {
      const from = await room.blanket(side, { with: one, lines: [{ item: 'GLUE', quantity: 100, price: 7 }, { item: 'LEG', quantity: 100, price: 300 }] });
      await room.didBlanket(side, 'reopen', from);
      const { id, lines } = await room.typed(side, { with: one, lines: [{ item: 'GLUE', quantity: 2 }, { item: 'LEG', quantity: 4 }] });
      for (const [index, own] of lines.entries()) await room.change(side, own, { blanket_order_line: from.lines[index], price: null });
      await room.didBlanket(side, 'confirm', from);
      await owner.remove(order, id);
      expect(await owner.restore(order, id)).toMatchObject(back);
      const now = await Promise.all(lines.map((own) => room.costs(side, own)));
      expect(now).toMatchObject([{ price: 7, amount: 14 }, { price: 300, amount: 1200 }]);
      expect(await total(order, id)).toBe(1214);
      await room.did(side, 'confirm', { id });
      expect(await owner.one(order, id)).toMatchObject({ status: 'confirmed', total: 1214 });
      expect(await room.state(side, from, 1)).toEqual({ agreed: 100, taken: 4, left: 96 });
    });

    it('a line that was confirmed comes back as one that never was: for what its unit holds now, and taking nothing', async () => {
      const from = await room.blanket(side, { with: one, lines: [{ item: 'SCREW', quantity: 10, unit: UNITS.box, price: 18 }] });
      const { id, lines } = await room.typed(side, { with: one, lines: [{ item: 'SCREW', quantity: 1, unit: UNITS.box }, { item: 'DESK', quantity: 1, price: 5 }] });
      await room.did(side, 'confirm', { id });
      expect(await owner.one(line, lines[0]!)).toMatchObject({ confirmed: true, confirmed_blanket_order_line: from.lines[0], takes_quantity: 200 });
      // Only a line that takes nothing is deleted, and the price of a confirmed one is emptied only while its blanket order does not run.
      expect(await room.again(side, { id, lines }, 0)).toMatchObject(back);
      await room.did(side, 'reopen', { id });
      await room.didBlanket(side, 'reopen', from);
      await room.change(side, lines[0]!, { price: null, quantity: 1 });
      const [box] = await room.rows('erp_item_unit', { item: room.idOf('SCREW'), unit: UNITS.box });
      await owner.change('erp_item_unit', box!.id, { base_units_per_unit: 240 });
      try {
        await room.didBlanket(side, 'confirm', from);
        await owner.remove(line, lines[0]!);
        expect(await owner.restore(line, lines[0]!)).toMatchObject(back);
        // 18.00 for 200, so 21.60 for the 240 of today, as on a line that is typed now.
        expect(await room.costs(side, lines[0]!)).toMatchObject({ price: 21.6, amount: 21.6, from: from.lines[0] });
        expect(await owner.one(line, lines[0]!)).toMatchObject({ confirmed: false, confirmed_blanket_order_line: null, takes_quantity: 0 });
        await room.did(side, 'confirm', { id });
        expect(await total(order, id)).toBe(26.6);
        expect(await room.takes(side, lines[0]!)).toBe(240);
      } finally {
        await owner.change('erp_item_unit', box!.id, { base_units_per_unit: 200 });
      }
    });

    it(`a draft takes the currency of another ${party} when its lines are gone for good, and not while they can come back`, async () => {
      await owner.change(`erp_${party}`, room.idOf(other), { currency: 'EUR' });
      const draft = await room.blanket(side, { with: one, confirm: false, lines: [{ item: 'DESK', quantity: 1, price: 1 }] });
      const currencyWith = async (code: string, currency: string) => {
        await owner.change(blanket, draft.id, { [party]: room.idOf(code), currency });
        return (await owner.one(blanket, draft.id)).currency;
      };
      await owner.remove(`${blanket}_line`, draft.lines[0]!);
      expect(await currencyWith(other, 'EUR')).toBe('USD');
      await room.stack.kernel.getService<any>('objectql').empty(`${blanket}_line`, { context: { isSystem: true } });
      await owner.change(blanket, draft.id, { [party]: room.idOf(one) });
      expect(await currencyWith(other, 'EUR')).toBe('EUR');
      await owner.change(`erp_${party}`, room.idOf(other), { currency: null });
    });

    it('a line of a blanket order is back in its total, as one that was never confirmed', async () => {
      const from = await room.blanket(side, { with: one, lines: [{ item: 'DESK', quantity: 100, price: 90 }, { item: 'SCREW', quantity: 2, unit: UNITS.box, price: 18 }] });
      await room.didBlanket(side, 'reopen', from);
      await owner.remove(`${blanket}_line`, from.lines[1]!);
      expect(await total(blanket, from.id)).toBe(9000);
      expect(await owner.restore(`${blanket}_line`, from.lines[1]!)).toMatchObject(back);
      expect(await total(blanket, from.id)).toBe(9036);
      expect(await owner.one(`${blanket}_line`, from.lines[1]!)).toMatchObject({ confirmed: false, agreed_quantity: 0, left_quantity: 0, base_quantity: null, document_status: 'draft' });
      await owner.change(`${blanket}_line`, from.lines[1]!, { quantity: 3 });
      await room.didBlanket(side, 'confirm', from);
      expect(await room.state(side, from, 1)).toEqual({ agreed: 600, taken: 0, left: 600 });

      const draft = await room.blanket(side, { with: one, confirm: false, lines: [{ item: 'SCREW', quantity: 2, unit: UNITS.box, price: 18 }] });
      await owner.remove(`${blanket}_line`, draft.lines[0]!);
      const [box] = await room.rows('erp_item_unit', { item: room.idOf('SCREW'), unit: UNITS.box });
      await owner.remove('erp_item_unit', box!.id);
      expect(await owner.restore(`${blanket}_line`, draft.lines[0]!)).toMatchObject({ ok: false, code: 'UNIT_NOT_OF_ITEM' });
      expect(await owner.restore('erp_item_unit', box!.id)).toMatchObject(back);
      expect(await owner.restore(`${blanket}_line`, draft.lines[0]!)).toMatchObject(back);
      expect(await total(blanket, draft.id)).toBe(36);
    });
  });
});
