import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer } from '../kit/app';
import { onThisMachine } from '../kit/in-time';
import { runGoods } from '../orders/goods/acts';

const LINES = 500;

/**
 * docs/stages/02/design.md, *Speed*: a delivery of 500 lines posts within 15 seconds, and an issue of 500 for a machine within 6 with the check of rule 42. Beside the costing job and the
 * signature of the audit log a posting takes twice as long and is stopped after 30 seconds (#694), so here, with nothing beside it, goods get 10.
 *
 * Lines that get the same values are written together, so the receipt has another quantity on every line, which takes longest, and the delivery the same on all.
 */
describe(`A document of ${LINES} lines, each of another item`, () => {
  let room: Awaited<ReturnType<typeof runGoods>>;
  let items: string[];
  beforeAll(async () => {
    room = await runGoods();
    // With a currency, what comes in has a cost: a receipt writes its value rows too, and Confirm keeps the cost of every line.
    expect(await room.app.owner.call('PUT', '/../settings/localization', { currency: 'USD' })).toMatchObject({ ok: true }); // outside /api/v1
    items = await many('masterData', 'erp_item', Array.from({ length: LINES }, (_, i) => ({ code: `FAST-${i}`, name: `Fast ${i}`, base_unit: 'H87', decimals: 0 })));
    items.forEach((id, i) => room.know(`FAST-${i}`, id));
  }, 300_000);
  afterAll(() => room?.close());

  const many = async (by: 'masterData' | 'clerk' | 'sales' | 'purchasing' | 'manager', object: string, rows: Record<string, unknown>[]) => {
    const ids: string[] = [];
    for (let i = 0; i < rows.length; i += 100) {
      const operations = rows.slice(i, i + 100).map((data) => ({ object, action: 'create', data }));
      const answer = await room.call(by, 'POST', '/batch', { operations, atomic: true });
      expect(answer).toMatchObject({ ok: true });
      ids.push(...answer.data.results.map((one: { id?: string; data?: { id: string } }) => one.id ?? one.data!.id));
    }
    return ids;
  };
  const timed = async (press: () => Promise<Answer>) => {
    const start = performance.now();
    expect(await press()).toMatchObject({ ok: true });
    return performance.now() - start;
  };

  const received = (i: number) => 5 + i;
  /** Saving the lines of two orders takes longer than what is measured, so it has a time of its own. */
  const ordered = {} as Record<'sales' | 'purchase', { id: string; lines: string[] }>;
  beforeAll(async () => {
    const warehouse = room.idOf('MAIN');
    for (const [side, quantity] of [['purchase', received], ['sales', () => 2]] as const) {
      const { id } = await room.draftOrder(side, { with: side === 'sales' ? 'NORTH' : 'MILL', lines: [] });
      const lines = await many(side === 'sales' ? 'sales' : 'purchasing', `erp_${side}_order_line`, items.map((item, i) => ({ [`${side}_order`]: id, item, warehouse, quantity: quantity(i), price: 1 })));
      ordered[side] = { id, lines };
    }
  }, 300_000);

  it('is received, delivered and issued in time', async () => {
    const goods = async (side: 'sales' | 'purchase', quantity: (i: number) => number) => {
      // The sales order once the goods are there: then all its lines hold a reservation, and the delivery has to work those off too.
      await room.did(side, 'confirm', { id: ordered[side].id });
      const saved = await room.draftGoods(side, { with: side === 'sales' ? 'NORTH' : 'MILL', lines: [] });
      const [object, field] = side === 'sales' ? ['erp_delivery_line', 'delivery'] : ['erp_purchase_receipt_line', 'purchase_receipt'];
      await many('clerk', object, ordered[side].lines.map((order_line, i) => ({ [field]: saved.id, order_line, quantity: quantity(i) })));
      return saved;
    };
    const receipt = await goods('purchase', received);
    const took = { receipt: await timed(() => room.postGoods('purchase', receipt)), delivery: 0, reversal: 0, issue: 0 };
    const delivery = await goods('sales', () => 2);
    expect(await room.rows('erp_sales_order_line', { sales_order: ordered.sales.id, reserved_quantity: 2 })).toHaveLength(LINES);
    took.delivery = await timed(() => room.postGoods('sales', delivery));
    // For a machine, because posting then also writes the date on every line, and the hook of a line has to stay out of that. Any other issue does less.
    const [{ keeper }] = await room.rows('erp_warehouse', { code: 'MAIN' });
    const { id: equipment } = await room.create('maintenanceManager', 'erp_equipment', { code: 'FAST', name: 'Fast', responsible: keeper });
    const issue = await room.draft({ type: 'issue', reason: 'own_use', from: 'MAIN', equipment, lines: [] });
    await many('clerk', 'erp_stock_movement_line', items.map((item) => ({ stock_movement: issue.id, item, quantity: 1 })));
    took.issue = await timed(() => room.post(issue.id));
    took.reversal = await timed(() => room.reverseGoods('sales', delivery));
    // The costing job may run meanwhile, and adds what left at the average.
    expect(await room.rows('erp_value_ledger', { kind: 'price' })).toHaveLength(LINES);
    expect(took.receipt).toBeLessThan(onThisMachine(10_000));
    expect(took.delivery).toBeLessThan(onThisMachine(10_000));
    expect(took.reversal).toBeLessThan(onThisMachine(10_000));
    expect(took.issue).toBeLessThan(onThisMachine(6_000));
    expect((await room.rows('erp_stock_movement_line', { stock_movement: issue.id })).filter(({ machine_date }) => machine_date != null)).toHaveLength(LINES);
    await room.ordersAddUp();
    await room.addsUp();
  }, 300_000);
});
