import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadVolume, loadWorkOrders } from '../../fixtures/volume';
import { runShop } from '../../outside/shop';

const WAREHOUSE = 'volume-w1';

// How long a receipt of outside work takes on the loaded ledger, and what the lists may filter on. The writes are the probes'. The target is that of
// docs/stages/05/design.md; what came out is in docs/stages/05/trials.md.
describe('outside work at 1,000,000 ledger rows and 10,000 work orders', () => {
  let room: Awaited<ReturnType<typeof runShop>>;
  let volume: Awaited<ReturnType<typeof loadVolume>>;
  let next = 5_001; // V05001 and on are of no work order that is open
  const item = () => volume.item(`V0${next++}`);
  beforeAll(async () => {
    room = await runShop('test/trials/outside/objectstack.config.ts');
    await room.prepare();
    volume = await loadVolume(room.app);
    await loadWorkOrders(room.app);
  }, 400_000);
  afterAll(() => room?.close());

  /** A released order whose one operation is done outside and takes these materials when it is reported. */
  const orderOf = async (materials: number) => {
    const { id } = await room.create('production', 'erp_work_order', { product: item(), quantity: 10, material_warehouse: WAREHOUSE, product_warehouse: 'volume-w2' });
    const { id: step } = await room.create('production', 'erp_work_order_operation', { work_order: id, operation_number: 10, name: 'Coat', service: room.idOf('COATING'), work_center: room.idOf('COATER') });
    for (let i = 0; i < materials; i++) await room.create('production', 'erp_work_order_material', { work_order: id, item: item(), base_quantity: 1, how_taken: 'when_reported', warehouse: WAREHOUSE });
    await room.good(room.release(id));
    return step as string;
  };
  it.each([[1, 5, 3_000], [10, 5, 3_000], [20, 5, 6_000]])('a receipt for %i outside operations with %i materials each', async (count, materials, target) => {
    const { id: purchase_order } = await room.create('purchasing', 'erp_purchase_order', { supplier: room.idOf('Bright Coating'), currency: 'USD' });
    const lines: string[] = [];
    for (const work_order_operation of await Promise.all(Array.from({ length: count }, () => orderOf(materials))))
      lines.push((await room.create('purchasing', 'erp_purchase_order_line', { purchase_order, item: room.idOf('COATING'), quantity: 10, price: 6, warehouse: 'volume-w2', work_order_operation })).id);
    const start = performance.now();
    await room.good(room.press('erp_purchase_order', 'erp_confirm_purchase_order', purchase_order, 'purchasing'));
    const confirmed = Math.round(performance.now() - start);
    const times: number[] = [];
    for (let round = 0; round < 3; round++) {
      const { id } = await room.create('clerk', 'erp_purchase_receipt', { supplier: room.idOf('Bright Coating'), warehouse: 'volume-w2' });
      for (const order_line of lines) await room.create('clerk', 'erp_purchase_receipt_line', { purchase_receipt: id, order_line, quantity: 2 });
      const begun = performance.now();
      await room.good(room.press('erp_purchase_receipt', 'erp_post_receipt', id, 'clerk'));
      times.push(Math.round(performance.now() - begun));
    }
    console.log(`receipt, ${count} outside operations with ${materials} materials each: ${times.join(', ')} ms; Confirm of their order: ${confirmed} ms`);
    expect.soft([...times].sort((a, b) => a - b)[1]).toBeLessThan(target);
  }, 300_000);

  it('Order Outside Work for 100 operations', async () => {
    const steps: string[] = [];
    for (let i = 0; i < 10; i++) steps.push(...(await Promise.all(Array.from({ length: 10 }, () => orderOf(0)))));
    const start = performance.now();
    const answer = await room.pressTicked('erp_work_order_operation', 'erp_order_outside_work', steps, 'purchasing');
    console.log(`Order Outside Work, 100 operations of 100 work orders: ${Math.round(performance.now() - start)} ms`);
    expect(answer, answer.message).toMatchObject({ ok: true });
  }, 300_000);

  it('what a list may filter on', async () => {
    const [{ count }] = await room.app.database.query<{ count: string }>('select count(*) from erp_work_order_operation where left_to_do_quantity > on_order_quantity');
    console.log(`more left to do than on order, by the database: ${count}`);
    const asks: Record<string, object> = {
      'the four lists': { $and: [{ service: { $ne: null } }, { released: true }, { left_to_do_quantity: { $gt: 0 } }] },
      'a field against a field': { left_to_do_quantity: { $gt: { $field: 'on_order_quantity' } } },
      'a formula of two fields': { probe_to_order: { $gt: 0 } },
    };
    for (const [what, filter] of Object.entries(asks)) {
      const start = performance.now();
      const answer = await room.call('production', 'GET', `/data/erp_work_order_operation?limit=50&count=true&filter=${encodeURIComponent(JSON.stringify(filter))}`);
      console.log(`${what}: ${Math.round(performance.now() - start)} ms, ${answer.ok ? `${answer.data.total} rows` : `${answer.status} ${answer.code} ${answer.message}`}`);
    }
  });
});
