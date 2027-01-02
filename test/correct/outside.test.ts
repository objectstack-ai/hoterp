import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openOutsideCosts, type OutsideCosts } from '../costs/outside-costs-room';
import { correcting } from './acts';

const RECEIPT = 'erp_purchase_receipt';

/** Rule 408 of docs/stages/07/design.md, for a receipt of outside work. */
describe('Correct, on a receipt of outside work', () => {
  let room: OutsideCosts & ReturnType<typeof correcting>;
  beforeAll(async () => {
    const office = await openOutsideCosts();
    room = { ...office, ...correcting(office as never) };
  });
  afterAll(() => room?.close());
  beforeEach(() => room.begin());

  it('its lines stay those of outside work, with what was scrapped, and the work order has the pieces again once it is posted', async () => {
    const work = await room.welded();
    const { lines: [line] } = await room.ordered(work);
    await room.receiveWork([{ for: line!, good: 18, scrapped: 2 }]);
    const [receipt] = await room.rows(RECEIPT, { status: 'posted' });
    const pieces = async () => {
      const { good_quantity, scrapped_quantity } = await room.operation(work, 20);
      return [good_quantity, scrapped_quantity].map(Number);
    };
    expect(await pieces()).toEqual([18, 2]);
    const { draft, lines } = await room.corrected(RECEIPT, receipt as { id: string });
    expect(await pieces()).toEqual([0, 0]);
    expect(lines).toMatchObject([{ outside_work: true, order_line: line, scrapped_quantity: 2, scrap_reason: 'work' }]);
    expect(await room.call('clerk', 'PATCH', `/data/${RECEIPT}_line/${lines[0]!.id}`, { quantity: 19, scrapped_quantity: 1 })).toMatchObject({ ok: true });
    expect(await room.press(RECEIPT, 'erp_post_receipt', draft.id, 'clerk')).toMatchObject({ ok: true });
    expect(await pieces()).toEqual([19, 1]);
  });
});
