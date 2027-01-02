import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Role } from '../fixtures/stock-company';
import { confirming } from '../orders/confirming/acts';
import { blankets } from '../orders/blanket/acts';
import type { Orderroom } from '../orders/orderroom';
import { openApprovalRoom } from './approval-room';

/** An order that is taken from a blanket order and needs an approval: rules 325 and 326 of docs/stages/07/design.md beside rules 343 to 349. */
describe('Approval of orders from a blanket order', () => {
  const open = async () => {
    const room = await openApprovalRoom();
    const orders = room as unknown as Orderroom; // its `moved` is that of goods, which neither of the two calls
    return { ...confirming(orders), ...blankets(orders), ...room }; // `head` is that of the approvals
  };
  let room: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    room = await open();
    await room.person('BOSS', ['erp_purchasing', 'erp_sales']);
    await room.person('ANNA', ['erp_purchasing', 'erp_sales'], false);
    await room.role('sales');
    await room.role('purchasing');
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.approvalsAreInStep();
    await room.empty();
    await room.rules({ purchase_order: [{ above: 1000, approvers: ['BOSS'] }], sales_order: [{ above: 1000, approvers: ['BOSS'] }] });
  });

  describe.each([['sales', 'NORTH', 'sales_order'], ['purchase', 'MILL', 'purchase_order']] as const)('of %s', (side, party, kind) => {
    const LINE = `erp_${kind}_line`;
    const agreed = (others: object = {}) => room.blanket(side, { with: party, lines: [{ item: 'DESK', quantity: 100, price: 90 }], ...others });
    const typed = (quantity: number) => room.typed(side, { with: party, lines: [{ item: 'DESK', quantity }] });
    const change = (line: string, values: object) => room.call('ANNA' as Role, 'PATCH', `/data/${LINE}/${line}`, values);

    it('takes nothing while it waits, and its pieces once it goes on', async () => {
      const from = await agreed();
      const order = await typed(60);
      expect(await room.pressed(kind, order.id, 'ANNA')).toBe('asks BOSS');
      expect([await room.state(side, from), await room.takes(side, order.lines[0])]).toEqual([{ agreed: 100, taken: 0, left: 100 }, 0]);
      await room.approve(kind, order.id);
      expect(await room.state(side, from)).toEqual({ agreed: 100, taken: 0, left: 100 });
      expect(await room.pressed(kind, order.id, 'ANNA')).toBe('went on');
      expect([await room.state(side, from), await room.takes(side, order.lines[0])]).toEqual([{ agreed: 100, taken: 60, left: 40 }, 60]);
    });

    it('nobody is asked about more than is left, and an approval does not pass over it', async () => {
      const from = await agreed();
      const [first, second] = [await typed(60), await typed(50)];
      expect(await room.pressed(kind, first.id, 'ANNA')).toBe('asks BOSS');
      await room.approve(kind, first.id);
      // Meanwhile the approver confirms another order, which takes 50 of the 100.
      expect(await room.pressed(kind, second.id, 'BOSS')).toBe('went on');
      expect(await room.pressed(kind, first.id, 'ANNA')).toBe('BLANKET_NOT_ENOUGH');
      expect(await room.head(kind, first.id)).toMatchObject({ status: 'draft', approval: 'approved' });
      const third = await typed(51);
      expect(await room.pressed(kind, third.id, 'ANNA')).toBe('BLANKET_NOT_ENOUGH');
      expect(await room.requests(kind, third.id)).toEqual([]);
      expect(await room.state(side, from)).toEqual({ agreed: 100, taken: 50, left: 50 });
      // Less of what was approved goes on with the same approval.
      expect(await change(first.lines[0], { quantity: 50 })).toMatchObject({ ok: true });
      expect(await room.pressed(kind, first.id, 'ANNA')).toBe('went on');
      expect(await room.state(side, from)).toEqual({ agreed: 100, taken: 100, left: 0 });
    });

    it('while it waits nobody changes a line, nor its blanket order line', async () => {
      const [from, other] = [await agreed(), await agreed()];
      const order = await typed(60);
      expect(await room.pressed(kind, order.id, 'ANNA')).toBe('asks BOSS');
      for (const values of [{ quantity: 10 }, { item: room.idOf('LEG') }, { blanket_order_line: null }, { blanket_order_line: other.lines[0] }]) expect(await change(order.lines[0], values)).toMatchObject({ ok: false, code: 'RECORD_LOCKED' });
      const [line] = await room.rows(LINE, { id: order.lines[0] });
      expect([Number(line.quantity), line.item, line.blanket_order_line]).toEqual([60, room.idOf('DESK'), from.lines[0]]);
      await room.answered(kind, order.id, 'BOSS', 'reject', 'Too many');
      expect(await change(order.lines[0], { quantity: 10 })).toMatchObject({ ok: true });
      expect(await room.pressed(kind, order.id, 'ANNA')).toBe('went on');
    });

    it('reopened and made larger, it keeps what it took while it waits', async () => {
      const from = await agreed();
      const order = await typed(60);
      expect(await room.pressed(kind, order.id, 'BOSS')).toBe('went on');
      const { ok } = await room.press(`erp_${kind}`, `erp_reopen_${kind}`, order.id, 'ANNA' as Role);
      expect(ok).toBe(true);
      expect(await change(order.lines[0], { quantity: 80 })).toMatchObject({ ok: true });
      expect(await room.pressed(kind, order.id, 'ANNA')).toBe('asks BOSS');
      expect([await room.state(side, from), await room.takes(side, order.lines[0])]).toEqual([{ agreed: 100, taken: 60, left: 40 }, 60]);
      await room.approve(kind, order.id);
      expect(await room.pressed(kind, order.id, 'ANNA')).toBe('went on');
      expect(await room.state(side, from)).toEqual({ agreed: 100, taken: 80, left: 20 });
    });

    it('whoever presses Call Off has written the draft, and a draft asks nobody', async () => {
      const from = await agreed();
      const by = side === 'sales' ? 'sales' : 'purchasing';
      await room.makeApprover(by);
      await room.changeRow(kind, { approvers: ['BOSS', by] });
      const { ok, data } = await room.press(`erp_blanket_${side}_order`, `erp_call_off_blanket_${side}_order`, from.id, by, {});
      expect([ok, data.made.length]).toEqual([true, 1]);
      const { id } = (await room.rows(`erp_${kind}`, {}))[0];
      expect(await room.head(kind, id)).toMatchObject({ status: 'draft', approval: null, created_by: room.personId(by) });
      // An approver as well, but not for what they made themselves.
      expect(await room.pressed(kind, id, by)).toBe('asks BOSS');
      await room.approve(kind, id);
      expect(await room.pressed(kind, id, by)).toBe('went on');
      expect(await room.state(side, from)).toEqual({ agreed: 100, taken: 100, left: 0 });
    });

    it('another price agreed since the approval asks anew, where it is worse', async () => {
      const from = await agreed();
      const order = await typed(60);
      expect(await room.pressed(kind, order.id, 'ANNA')).toBe('asks BOSS');
      await room.approve(kind, order.id);
      await room.didBlanket(side, 'reopen', from);
      await room.changeBlanket(side, from, { line: { price: side === 'sales' ? 80 : 95 } });
      await room.didBlanket(side, 'confirm', from);
      // The draft keeps its price until somebody empties it (rule 327).
      expect(await change(order.lines[0], { price: null })).toMatchObject({ ok: true });
      expect(await room.costs(side, order.lines[0])).toMatchObject({ price: side === 'sales' ? 80 : 95 });
      expect(await room.pressed(kind, order.id, 'ANNA')).toBe('asks BOSS');
      expect(await room.state(side, from)).toMatchObject({ taken: 0 });
    });
  });
});
