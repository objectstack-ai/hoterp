import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openHeldRoom, type Decision, type HeldRoom } from './held-room';

// Rules 213, 214 and 216 of docs/stages/06-quality/design.md.
describe('Held goods', () => {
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
    const document = { object: 'erp_stock_movement' as const, id: receipt.id, number: receipt.number, line: receipt.lines[0] };
    return { receipt, ...(await room.finished(document, 'PANEL', quantity, rejected, { supplier: room.idOf('BOARDMILL') })) };
  };
  /** The same for an order, which may be for a sales order. */
  const ordered = async (quantity: number, rejected: number, sales_order_line?: string) => {
    const order = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'PANEL', quantity, ...(sales_order_line ? { sales_order_line } : {}) }] });
    const receipt = await room.received({ with: 'BOARDMILL', lines: [{ for: order.lines[0], quantity }] });
    const document = { object: 'erp_purchase_receipt' as const, id: receipt.id, number: receipt.number, line: receipt.lines[0] };
    return { order, line: order.lines[0], receipt, ...(await room.finished(document, 'PANEL', quantity, rejected, { supplier: room.idOf('BOARDMILL') })) };
  };
  const reserved = async (line: string) => (await room.line('sales', line)).reserved;

  it('every kind of decision (EX-06-122)', async () => {
    const { hold, inspection } = await inspected(100, 20);
    const steps: [Decision, number, Record<string, unknown>, number[]][] = [
      ['good', 5, {}, [100, 0, 15, 85, 15]],
      ['use', 4, { note: 'For the back of a desk' }, [100, 0, 11, 89, 11]],
      ['scrap', 3, {}, [97, 0, 8, 89, 8]],
      ['again', 6, {}, [97, 6, 2, 89, 2]],
    ];
    for (const [decision, quantity, params, [on_hand, waiting, held, usable, left]] of steps) {
      const answer = await room.decide(hold, decision, quantity, params);
      expect(answer.ok, `${decision}: ${answer.message}`).toBe(true);
      expect(await room.at('PANEL'), decision).toMatchObject({ on_hand, waiting, held, usable });
      expect((await room.heldAs(hold)).left, decision).toBe(left);
    }
    const { hold_number } = await room.heldAs(hold);
    expect(await room.decide(hold, 'scrap', 3)).toMatchObject(refused('HOLD_HAS_LESS', 'Only 2 PANEL-18 are left on', hold_number));
    expect(await room.quantities()).toEqual([100, -3]);
    expect(await room.decisionsOn(hold)).toMatchObject([
      { decision: 'good_after_all', quantity: 5, decided_on: day(), decided_by: room.people.Ana, note: null, document_record: null },
      { decision: 'use_as_is', quantity: 4, note: 'For the back of a desk' },
      { decision: 'scrap', quantity: 3, document_object: 'erp_stock_movement', document_number: expect.stringMatching(/^SM-/) },
      { decision: 'inspect_again', quantity: 6, inspection: expect.any(String) },
    ]);
    // Rule 219: only what was good after all.
    expect(await room.heldAs(hold)).toMatchObject({ status: 'open', not_ok: 15 });
    expect(Number((await room.rows('erp_inspection', { id: inspection }))[0].not_ok_quantity)).toBe(15);
    const [second] = await room.rows('erp_inspection', { hold });
    expect(second).toMatchObject({ status: 'open', kind: 'received', plan: room.idOf('LOOK'), supplier: room.idOf('BOARDMILL'), source_object: 'erp_stock_movement' });
  });
});
