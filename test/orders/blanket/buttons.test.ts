import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PurchasingHome } from '../../../src/dashboards/purchasing-home.dashboard';
import { SalesHome } from '../../../src/dashboards/sales-home.dashboard';
import config from '../../fixtures/config';
import { PERMISSION_SETS, UNITS, type Role } from '../../fixtures/stock-company';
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

  it.each([['sales', 'delivered'], ['purchase', 'received']] as const)('What Has Come of It tells whoever reads the blanket order of %s, and nobody else', async (side, moves) => {
    const [party, quantity] = [side === 'sales' ? 'NORTH' : 'MILL', 10];
    const blanket = await room.blanket(side, { with: party, lines: [{ item: 'DESK', quantity: 10, price: 90 }, { item: 'SCREW', quantity: 10, unit: UNITS.box, price: 24 }] });
    const order = await room.confirmed(side, { with: party, lines: [{ item: 'DESK', quantity: 6, price: null }] } as never);
    const goods = await room[moves]({ with: party, lines: [{ for: order.lines[0], quantity: 4 }] });
    await room.cameBack(side, goods, room.some(goods, 1));
    if (side === 'sales') {
      const bill = await room.draftSalesBill({ lines: [{ order_line: order.lines[0], quantity: 2, price: 90 }] });
      expect(await room.press('erp_sales_bill', 'erp_post_sales_bill', bill.id, 'accounts')).toMatchObject({ ok: true });
    }
    await room.typed(side, { with: party, lines: [{ item: 'SCREW', quantity: 300 }] });
    const object = `erp_blanket_${side}_order`;
    const told = {
      lines: [
        { line: '1', item: 'DESK', agreed: String(quantity), taken: '6', left: '4', delivered: '3', billed: side === 'sales' ? '2' : '0', on_drafts: '0' },
        { line: '2', item: 'SCREW', agreed: '2000', taken: '0', left: '2000', delivered: '0', billed: '0', on_drafts: '300' },
      ],
    };
    for (const role of Object.keys(PERMISSION_SETS) as Role[]) {
      const reads = (await room.call(role, 'GET', `/data/${object}/${blanket.id}`)).ok;
      const { ok, data } = await room.press(object, `erp_what_has_come_of_blanket_${side}_order`, blanket.id, role);
      expect([role, ok]).toEqual([role, reads]);
      if (ok) expect([role, data]).toEqual([role, told]);
    }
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
