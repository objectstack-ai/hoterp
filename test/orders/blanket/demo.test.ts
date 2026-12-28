import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../../objectstack.config';
import { openOrderroom } from '../orderroom';
import { blankets } from './acts';

/** The blanket orders of Maple Lane Furniture are data. Here it is seen that they are what the buttons write. */
describe('The blanket orders of the demo company', () => {
  const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
  let room: Awaited<ReturnType<typeof openOrderroom>> & ReturnType<typeof blankets>;
  beforeAll(async () => {
    const opened = await openOrderroom({ ...config, data: [staff, ...config.data!] } as typeof config);
    room = { ...opened, ...blankets(opened as never) };
  });
  afterAll(() => room?.close());

  it.each([['sales', 'maple_lane_bs_shops', [[20, 10, 10], [20, 10, 10]]], ['purchase', 'maple_lane_bp_boards', [[200, 20, 180]]]] as const)('%s: agreed, taken and left, and the same when it is confirmed once more', async (side, id, figures) => {
    const stored = async () => {
      const rows = [...(await room.rows(`erp_blanket_${side}_order`, { id })), ...(await room.rows(`erp_blanket_${side}_order_line`, { [`blanket_${side}_order`]: id })).sort((a, b) => a.line_number - b.line_number)];
      return rows.map(({ updated_at: _, updated_by: __, revision: ___, ...row }) => row as Record<string, any>);
    };
    const before = await stored();
    expect(before.slice(1).map((line) => [line.agreed_quantity, line.taken_quantity, line.left_quantity].map(Number))).toEqual(figures);
    expect(before[1].search_text).toContain(before[0].order_number);
    await room.didBlanket(side, 'reopen', { id });
    await room.didBlanket(side, 'confirm', { id });
    expect(await stored()).toEqual(before);
    await room.ordersAddUp();
  });
});
