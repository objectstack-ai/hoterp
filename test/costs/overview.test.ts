import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AccountsHome } from '../../src/dashboards/accounts-home.dashboard';
import { day } from '../fixtures/stock-company';
import { openCosting, type Costingroom } from './costing-room';
import { billing } from './suppliers-bills';

/** The numbers about costs of *Accounts Overview*, asked for as the page asks: docs/stages/03/design.md, *Screens*. The others are in test/money/overview.test.ts. */
describe('What Accounts Overview counts about costs', () => {
  let room: Costingroom;
  beforeAll(async () => {
    room = await openCosting();
    await room.currency('USD');
    await room.start();
  });
  afterAll(() => room?.close());

  const counted = () =>
    Promise.all(['costs_missing', 'added_to_gone', 'credited_short'].map(async (name) => {
      const { dataset, values, filter } = AccountsHome.widgets.find(({ id }) => id === name)!;
      const answer = await room.call('accounts', 'POST', '/analytics/dataset/query', { datasetName: dataset, selection: { dimensions: [], measures: values, runtimeFilter: filter } });
      expect(answer.ok, answer.message).toBe(true);
      return Number(answer.data.rows[0]?.[values![0]] ?? 0);
    }));

  it('items with a cost missing, costs added to goods that are gone, and lines credited short', async () => {
    const bills = await billing(room);
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 100 }] });
    const receipt = await room.received({ with: 'MILL', date: day(-9), lines: [{ for: order.lines[0], quantity: 10 }] });
    const bill = await bills.billed(-8, [{ order_line: order.lines[0], quantity: 10, price: 100 }]);
    const [{ id: receipt_line }] = await room.rows('erp_purchase_receipt_line', { purchase_receipt: receipt.id });
    expect(await room.postEntry(await room.entered({ kind: 'added_cost', entry_date: day(-8), amount: 50 }, [{ receipt_line }]))).toMatchObject({ ok: true });
    expect(await room.run()).toBeUndefined();
    expect(await counted()).toEqual([0, 0, 0]);

    await room.receive('MAIN', [{ item: 'SCREW', quantity: 5 }], { date: day(-8) });
    expect(await room.run()).toBeUndefined();
    expect(await counted()).toEqual([1, 0, 0]);
    await room.cameBack('purchase', receipt, { ...room.some(receipt, 10, false), date: day(-7) });
    expect(await counted()).toEqual([1, 1, 0]);
    await bills.credited(-6, [{ credited_line: bill.lines[0], quantity: 10, amount: 940 }]);
    expect(await counted()).toEqual([1, 1, 1]);
    await bills.credited(-5, [{ credited_line: bill.lines[0], price: 60, price_only: true }]);
    expect(await counted()).toEqual([1, 1, 0]);
  });
});
