import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer } from '../../kit/app';
import { loadInspections, loadVolume } from '../../fixtures/volume';
import { runProbes, type Probes } from './room';

const W1 = 'volume-w1';

// How long a receipt of inspected goods for orders, its reversal, Accept, Start, Finish and the lists take on the loaded ledger with 100,000 inspections. What is
// not built yet is written by the probes. The targets are those of docs/stages/06-quality/design.md.
describe('quality at 1,000,000 ledger rows and 100,000 inspections', () => {
  let room: Probes;
  let volume: Awaited<ReturnType<typeof loadVolume>>;
  // V05001 and on have nothing open.
  let next = 5001;
  beforeAll(async () => {
    room = await runProbes();
    volume = await loadVolume(room.app);
    await loadInspections(room.app);
  }, 400_000);
  afterAll(() => room?.close());

  const timed = async (what: string, target: number, rounds: number, work: (round: number) => Promise<Answer>) => {
    const times: number[] = [];
    let last!: Answer;
    for (let round = 0; round < rounds; round++) {
      const start = performance.now();
      last = await work(round);
      times.push(Math.round(performance.now() - start));
      expect(last.ok, `${last.code} ${last.message}`).toBe(true);
    }
    console.log(`${what}: ${times.join(', ')} ms`);
    expect.soft(times.sort((a, b) => a - b)[Math.floor(rounds / 2)], what).toBeLessThan(target);
    return last;
  };
  const lines = async (by: 'sales' | 'purchasing' | 'clerk', object: string, rows: object[]) => {
    for (let i = 0; i < rows.length; i += 250) {
      const answer = await room.call(by, 'POST', `/data/${object}/import`, { format: 'json', writeMode: 'insert', rows: rows.slice(i, i + 250) });
      expect(answer.data?.errors, JSON.stringify(answer).slice(0, 500)).toBe(0);
    }
  };
  const inOrder = (object: string, where: Record<string, string>) => room.rows(object, where).then((rows) => rows.sort((a, b) => a.line_number - b.line_number));

  /** Goods that a sales order waits for, bought for its lines: Confirm reserves the 100 on hand, and 50 more come. */
  const receiptOf = async (count: number, inspected = true) => {
    const items = Array.from({ length: count }, () => volume.item(`V${next++}`));
    if (inspected) await room.app.database.query(`update erp_item set inspect_when_received = '${room.idOf('LOOK')}' where id in (${items.map((id) => `'${id}'`).join()})`);
    const { id: sales_order } = await room.create('sales', 'erp_sales_order', { customer: room.idOf('NORTH'), currency: 'USD', warehouse: W1 });
    await lines('sales', 'erp_sales_order_line', items.map((item) => ({ sales_order, item, warehouse: W1, quantity: 150, unit: 'H87', price: 10 })));
    const confirmed = await room.press('erp_sales_order', 'erp_confirm_sales_order', sales_order, 'sales');
    expect(confirmed.ok, `${confirmed.code} ${confirmed.message}`).toBe(true);
    const { id: purchase_order } = await room.create('purchasing', 'erp_purchase_order', { supplier: room.idOf('MILL'), currency: 'USD', warehouse: W1 });
    const wanted = await inOrder('erp_sales_order_line', { sales_order });
    await lines('purchasing', 'erp_purchase_order_line', wanted.map(({ id, item }) => ({ purchase_order, item, warehouse: W1, quantity: 50, unit: 'H87', price: 5, sales_order_line: id })));
    const bought = await room.press('erp_purchase_order', 'erp_confirm_purchase_order', purchase_order, 'purchasing');
    expect(bought.ok, `${bought.code} ${bought.message}`).toBe(true);
    const { id: purchase_receipt } = await room.create('clerk', 'erp_purchase_receipt', { supplier: room.idOf('MILL'), warehouse: W1 });
    const ordered = await inOrder('erp_purchase_order_line', { purchase_order });
    await lines('clerk', 'erp_purchase_receipt_line', ordered.map(({ id }) => ({ purchase_receipt, order_line: id, quantity: 50, unit: 'H87' })));
    return purchase_receipt as string;
  };

  it.each([[20, 5, 1_000], [500, 1, 18_000]])('receipts of %i inspected lines for orders, %i of them, within %i ms each, and their reversals', async (count, rounds, target) => {
    const receipts: string[] = [];
    for (let round = 0; round < rounds; round++) receipts.push(await receiptOf(count));
    await timed(`post a receipt, ${count} lines, each inspected and for a sales order`, target, rounds, (round) => room.press('erp_purchase_receipt', 'erp_post_receipt', receipts[round], 'clerk'));
    expect(await room.rows('erp_inspection', { source_record: receipts[0] })).toHaveLength(count);
    await timed(`reverse it, ${count} lines`, target, rounds, (round) => room.press('erp_purchase_receipt', 'erp_reverse_receipt', receipts[round], 'manager'));
    expect((await room.rows('erp_inspection', { source_record: receipts[0] })).filter(({ status }) => status !== 'cancelled')).toEqual([]);
  }, 300_000);

  it('the same receipt of 20 lines, when nothing is inspected', async () => {
    const receipts: string[] = [];
    for (let round = 0; round < 5; round++) receipts.push(await receiptOf(20, false));
    await timed('post a receipt, 20 lines, each for a sales order and none inspected', 1_000, 5, (round) => room.press('erp_purchase_receipt', 'erp_post_receipt', receipts[round], 'clerk'));
    await timed('reverse it', 1_000, 5, (round) => room.press('erp_purchase_receipt', 'erp_reverse_receipt', receipts[round], 'manager'));
  }, 300_000);

  it('Accept of 100, each reserved for its sales order', async () => {
    const receipt = await receiptOf(100);
    expect(await room.press('erp_purchase_receipt', 'erp_post_receipt', receipt, 'clerk')).toMatchObject({ ok: true });
    const ids = (await room.rows('erp_inspection', { source_record: receipt })).map(({ id }) => id);
    const { data } = await timed('Accept, 100 inspections, each for a sales order', 60_000, 1, () => room.accept(ids, room.users.inspector));
    expect(data).toMatchObject({ accepted: 100, left: 0, left_alone: '' });
  }, 300_000);

  it('Start and Finish', async () => {
    await timed('Start, 3 rows', 1_000, 5, (round) => room.press('erp_inspection', 'erp_start_inspection', `volume-q${99_001 + round}`, 'inspector'));
    await room.app.database.query(`update erp_inspection_check set result = 'ok' where inspection between 'volume-q99001' and 'volume-q99005'`);
    await timed('Finish, 2 rejected', 1_000, 5, (round) => room.finish(`volume-q${99_001 + round}`, room.users.inspector, 2));
    await timed('decide 1 of a hold', 1_000, 5, (round) => room.press('erp_hold', 'erp_held_goods_use_as_is', `volume-h${9_800 - round}`, 'qualityManager', { quantity: 1, note: 'Only a scratch' }));
  });

  it.each([['inspected', true], ['with nothing inspected', false]])('a report of the last operation with 20 materials, %s, and what follows', async (what, inspected) => {
    const product = await room.item({ plan: null });
    const [work_orders, reports]: string[][] = [[], []];
    for (let round = 0; round < 5; round++) {
      const { id: work_order } = await room.create('production', 'erp_work_order', { product: room.idOf(product), quantity: 10, material_warehouse: W1, product_warehouse: W1 });
      const plan = inspected ? { plan: room.idOf('LOOK') } : {};
      await room.create('production', 'erp_work_order_operation', { work_order, operation_number: 10, name: 'Make', reported: true, ...plan });
      for (let i = 0; i < 20; i++) await room.create('production', 'erp_work_order_material', { work_order, item: volume.item(`V${next++}`), base_quantity: 1, warehouse: W1 });
      const released = await room.press('erp_work_order', 'erp_release_work_order', work_order, 'production');
      expect(released.ok, `${released.code} ${released.message}`).toBe(true);
      work_orders.push(work_order);
    }
    const steps = await Promise.all(work_orders.map(async (work_order) => (await room.rows('erp_work_order_operation', { work_order }))[0].id as string));
    await timed(`report 10, ${what}`, 1_000, 5, async (round) => {
      const answer = await room.press('erp_work_order_operation', 'erp_report_operation', steps[round], 'shopFloor', { good_quantity: 10, minutes: 5 });
      reports.push(answer.data?.id);
      return answer;
    });
    if (inspected) {
      const ids = await Promise.all(reports.map(async (source_record) => (await room.rows('erp_inspection', { source_record }))[0].id as string));
      const holds: string[] = [];
      await timed('Finish of these pieces, 2 rejected, 8 into stock', 1_000, 5, async (round) => {
        const answer = await room.finish(ids[round], room.users.inspector, 2);
        holds.push(answer.data?.hold);
        return answer;
      });
      await timed('use 1 of them as it is', 1_000, 5, (round) => room.press('erp_hold', 'erp_held_goods_use_as_is', holds[round], 'qualityManager', { quantity: 1, note: 'Only a scratch' }));
    }
    await timed(`reverse the report, ${what}`, 1_000, 5, (round) => room.press('erp_production_report', 'erp_reverse_production_report', reports[round], 'production'));
  }, 300_000);

  it('the lists, the overview and the reports', async () => {
    const list = (object: string, filter: object, sort: string) => () =>
      room.call('qualityManager', 'GET', `/data/${object}?limit=50&count=true&sort=${encodeURIComponent(sort)}&filter=${encodeURIComponent(JSON.stringify(filter))}`);
    const open = { status: { $in: ['open', 'in_progress'] } };
    await timed('list: to inspect', 2_000, 5, list('erp_inspection', open, 'inspection_number'));
    await timed('list: to inspect in a warehouse, from a supplier', 2_000, 5, list('erp_inspection', { ...open, warehouse: 'volume-w4', supplier: 'volume-qs7' }, 'inspection_number'));
    await timed('list: all inspections', 2_000, 5, list('erp_inspection', {}, '-inspection_number'));
    await timed('list: inspections of an item', 2_000, 5, list('erp_inspection', { item: 'volume-i77' }, '-inspection_number'));
    await timed('list: held goods not decided', 2_000, 5, list('erp_hold', { status: 'open' }, 'hold_number'));
    await timed('list: all held goods', 2_000, 5, list('erp_hold', {}, '-hold_number'));
    await timed('list: on hand', 2_000, 5, list('erp_stock_balance', { on_hand: { $ne: 0 } }, 'item_code'));
    await timed('list: on hand by usable here', 2_000, 5, list('erp_stock_balance', { on_hand: { $ne: 0 } }, 'usable_here'));
    await timed('list: usable here less than on hand', 2_000, 5, list('erp_stock_balance', { on_hand: { $ne: 0 }, usable_here: { $lt: 100 } }, '-usable_here'));
    const report = (datasetName: string, dimensions: string[], measures: string[]) => () => room.call('qualityManager', 'POST', '/analytics/dataset/query', { datasetName, selection: { dimensions, measures } });
    await timed('report: not OK in percent by supplier and item', 2_000, 3, report('erp_inspection', ['supplier', 'item', 'unit'], ['inspections', 'inspected', 'not_ok', 'not_ok_share']));
    await timed('report: reasons by month', 2_000, 3, report('erp_hold', ['reason', 'month', 'unit'], ['holds', 'held']));
  }, 300_000);
});
