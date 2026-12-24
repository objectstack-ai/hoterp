import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadTrail, loadVolume, loadWorkOrders } from '../../fixtures/volume';
import type { User } from '../../kit/app';
import { runWorkshop } from '../../making/workshop';

const WAREHOUSE = 'volume-w1';

// How long the writes of a report and of an issue, the lists and the trail take on the loaded ledger with 10,000 work orders. Measured with the probes. The targets
// are those of docs/stages/04/design.md; what came out is in docs/stages/04/trials.md.
describe('production at 1,000,000 ledger rows and 10,000 work orders', () => {
  let room: Awaited<ReturnType<typeof runWorkshop>>;
  let volume: Awaited<ReturnType<typeof loadVolume>>;
  let next = 5_001; // V05001 to V09999 are of no work order that is open

  beforeAll(async () => {
    room = await runWorkshop('test/trials/making/objectstack.config.ts');
    volume = await loadVolume(room.app);
    await loadWorkOrders(room.app);
    await loadTrail(room.app);
  }, 400_000);
  afterAll(() => room?.close());

  const timed = async <T>(work: () => Promise<T>): Promise<[number, T]> => {
    const start = performance.now();
    const answer = await work();
    return [Math.round(performance.now() - start), answer];
  };
  const median = (times: number[]) => [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)];
  const load = async (object: string, rows: object[], by: User = room.users.production) => {
    const answer = await by.call('POST', `/data/${object}/import`, { format: 'json', writeMode: 'insert', rows });
    expect(answer.data?.created, JSON.stringify(answer).slice(0, 500)).toBe(rows.length);
  };
  const orderOf = async (materials: string[], how_taken: 'when_reported' | 'by_hand') => {
    const { id } = await room.create('production', 'erp_work_order', { product: volume.item(`V0${next++}`), quantity: 10, material_warehouse: WAREHOUSE, product_warehouse: 'volume-w2' });
    const step = await room.create('production', 'erp_work_order_operation', { work_order: id, operation_number: 10, name: 'Make', reported: true });
    await load('erp_work_order_material', materials.map((item) => ({ work_order: id, item, base_quantity: 1, how_taken, warehouse: WAREHOUSE })));
    const released = await room.press('erp_work_order', 'probe_release', id, 'production');
    expect(released.ok, `${released.code} ${released.message}`).toBe(true);
    return { id, step: step.id };
  };
  const items = (count: number) => Array.from({ length: count }, () => volume.item(`V0${next++}`));

  it.each([
    { materials: 1, target: 1_000 },
    { materials: 20, target: 1_000 },
    { materials: 100, target: 3_000 },
    { materials: 200, target: 6_000 },
  ])('a report that takes $materials materials, within $target ms', async ({ materials, target }) => {
    const { step } = await orderOf(items(materials), 'when_reported');
    const times: number[] = [];
    for (let i = 0; i < 4; i++) {
      const [took, answer] = await timed(() => room.press('erp_work_order_operation', 'probe_report', step, 'shopFloor', { good_quantity: 2 }));
      expect(answer.ok, `${answer.code} ${answer.message}`).toBe(true);
      expect(answer.data.taken).toBe(materials);
      times.push(took);
    }
    console.log(`report, ${materials} materials: ${times.join(', ')} ms`);
    expect(median(times)).toBeLessThan(target);
  }, 120_000);

  it('an issue of 200 lines, within 6,000 ms', async () => {
    const of = items(200);
    const { id } = await orderOf(of, 'by_hand');
    const materials = await room.rows('erp_work_order_material', { work_order: id });
    const times: number[] = [];
    for (let i = 0; i < 3; i++) {
      const issue = await room.create('clerk', 'erp_material_issue', { kind: 'issue', work_order: id, warehouse: WAREHOUSE });
      await load('erp_material_issue_line', materials.map((material) => ({ material_issue: issue.id, material: material.id, item: material.item, quantity: 2, unit: 'H87' })), room.users.clerk);
      const [took, answer] = await timed(() => room.press('erp_material_issue', 'probe_post_issue', issue.id, 'clerk'));
      expect(answer.ok, `${answer.code} ${answer.message}`).toBe(true);
      expect(answer.data.lines).toBe(200);
      times.push(took);
    }
    console.log(`issue, 200 lines: ${times.join(', ')} ms`);
    expect(median(times)).toBeLessThan(6_000);
  }, 300_000); // importing the lines is what takes long

  // As the lists of src/views/work-order-operation.view.ts and work-order.view.ts ask for them.
  it.each([
    { list: 'To Do', object: 'erp_work_order_operation', filter: { reported: true, ready_quantity: { $gt: 0 }, left_to_do_quantity: { $gt: 0 } }, sort: 'due_on', expand: 'product,work_center,work_order', total: 500 },
    { list: 'To Do of one work center', object: 'erp_work_order_operation', filter: { reported: true, ready_quantity: { $gt: 0 }, work_center: 'volume-wc-3' }, sort: 'due_on', expand: 'product,work_center,work_order', total: 50 },
    { list: 'released work orders', object: 'erp_work_order', filter: { status: 'released' }, sort: 'due_on', expand: 'product', total: 500 },
    { list: 'all work orders', object: 'erp_work_order', filter: {}, sort: '-order_number', expand: 'product', total: 11_000 },
  ])('the list $list of 10,000 orders, within 2,000 ms', async ({ list, object, filter, sort, expand, total }) => {
    const times: number[] = [];
    for (let i = 0; i < 4; i++) {
      const query = new URLSearchParams({ filter: JSON.stringify(filter), sort, expand, top: '50', count: 'true' });
      const [took, answer] = await timed(() => room.call('shopFloor', 'GET', `/data/${object}?${query}`));
      expect(answer.ok, `${answer.code} ${answer.message}`).toBe(true);
      expect(answer.data.records).toHaveLength(50);
      expect(answer.data.total).toBeGreaterThanOrEqual(total); // the orders of the trials above are among them
      times.push(took);
    }
    console.log(`${list}: ${times.join(', ')} ms`);
    expect(median(times)).toBeLessThan(2_000);
  });

  it('Where Did It Go through 1,000 batches in 6 levels, within 3,000 ms', async () => {
    for (const batch of ['volume-tb-1', 'volume-tb-2']) {
      const times: number[] = [];
      for (let i = 0; i < 4; i++) {
        const [took, answer] = await timed(() => room.press('erp_batch', 'probe_trail', batch, 'production'));
        expect(answer.ok, `${answer.code} ${answer.message}`).toBe(true);
        if (!i) console.log(`trail of ${batch}: ${answer.data.batches} batches, ${answer.data.levels} levels, ${answer.data.rows.length} rows`);
        times.push(took);
      }
      console.log(`trail of ${batch}: ${times.join(', ')} ms`);
      expect(median(times)).toBeLessThan(3_000);
    }
  });
});
