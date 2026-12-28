import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PurchasingHome } from '../../../src/dashboards/purchasing-home.dashboard';
import { SalesHome } from '../../../src/dashboards/sales-home.dashboard';
import config from '../../fixtures/config';
import { PERMISSION_SETS, type Role } from '../../fixtures/stock-company';
import { openBlanketroom, type Blanketroom } from './acts';
import { BLANKET_BUTTONS, PRESSED } from './who-may-press';

describe('The buttons of blanket orders', () => {
  let room: Blanketroom;
  beforeAll(async () => {
    room = await openBlanketroom();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  const agreed = (side: 'sales' | 'purchase', confirm = true) => room.blanket(side, { with: side === 'sales' ? 'NORTH' : 'MILL', confirm, lines: [{ item: 'DESK', quantity: 10, price: 90 }] });

  it('are these', () => {
    expect(config.actions!.filter(({ objectName }) => objectName?.startsWith('erp_blanket_')).map(({ name }) => name).sort()).toEqual([...BLANKET_BUTTONS].sort());
  });

  it.each(Object.keys(PRESSED))('%s is only for whoever keeps the orders of that side', async (button) => {
    const { on, status, may } = PRESSED[button];
    const side = on.includes('sales') ? 'sales' : 'purchase';
    const blanket = await agreed(side, status === 'confirmed');
    const id = on.endsWith('_line') ? blanket.lines[0] : blanket.id;
    const statusNow = async () => (await room.rows(`erp_blanket_${side}_order`, { id: blanket.id }))[0].status;
    for (const role of (Object.keys(PERMISSION_SETS) as Role[]).filter((role) => role !== may)) {
      expect([role, (await room.press(on, button, id, role)).ok]).toEqual([role, false]);
      expect([role, await statusNow()]).toEqual([role, status]);
    }
    expect(await room.rows(`erp_${side}_order`)).toEqual([]);
    const pressed = await room.press(on, button, id, may);
    expect(pressed, JSON.stringify(pressed)).toMatchObject({ ok: true });
  });

  it.each([['sales', SalesHome], ['purchase', PurchasingHome]] as const)('the overview counts those of %s that were reopened', async (side, home) => {
    const { dataset, values, filter } = home.widgets.find(({ id }) => id === `blanket_${side}_orders_reopened`) as any;
    const counted = async () => {
      const { data } = await room.call('clerk', 'POST', '/analytics/dataset/query', { datasetName: dataset, selection: { dimensions: [], measures: values, runtimeFilter: filter } });
      return Number(data.rows[0]?.[values[0]] ?? 0);
    };
    await agreed(side, false);
    const blanket = await agreed(side);
    expect(await counted()).toBe(0);
    await room.didBlanket(side, 'reopen', blanket);
    expect(await counted()).toBe(1);
    await room.didBlanket(side, 'confirm', blanket);
    expect(await counted()).toBe(0);
  });
});
