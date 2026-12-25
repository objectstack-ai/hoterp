import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer, User } from '../../kit/app';
import { outcomes } from '../../kit/concurrency';
import { runShop } from '../../outside/shop';

const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
const jitter = (most: number) => later(Math.random() * most);
const said = (answers: Answer[]) => answers.map(({ code, message }) => `${code} ${message}`).join();
type Row = Record<string, any>;

// What docs/stages/05/design.md has *To try in the skeleton PRs* about part 5B, with the probes beside this file. What came out is in docs/stages/05/trials.md.
describe('outside work with several people at once', () => {
  let room: Awaited<ReturnType<typeof runShop>>;
  let makers: User[];
  let buyers: User[];
  let clerks: User[];
  beforeAll(async () => {
    room = await runShop('test/trials/outside/objectstack.config.ts');
    await room.ready();
    await room.receive('MAIN', [{ item: 'TUBE', quantity: 100_000 }, { item: 'HANGER', quantity: 100_000 }]);
    makers = await room.app.users(5, 'erp_shop_floor');
    buyers = await room.app.users(5, 'erp_purchasing');
    clerks = await room.app.users(8, 'erp_stock_clerk');
  });
  afterAll(() => room?.close());

  const rounds = async (count: number, play: (round: number) => Promise<string>) => {
    const seen: Record<string, number> = {};
    for (let round = 0; round < count; round++) {
      const what = await play(round);
      seen[what] = (seen[what] ?? 0) + 1;
    }
    console.log(`${expect.getState().currentTestName!.split(' > ').at(-1)}: ${JSON.stringify(seen)}`);
    await room.addsUp();
    await room.workAddsUp();
  };
  const purchase = (action: string, id: string, by: User | 'purchasing' = 'purchasing') => room.press('erp_purchase_order', `erp_${action}_purchase_order`, id, by);
  /** A purchase order for outside operations, 20 of each unless it says otherwise. */
  const ordered = async (operations: string[], { quantity = 20, confirm = true, supplier = 'Bright Coating' } = {}) => {
    const { id } = await room.create('purchasing', 'erp_purchase_order', { supplier: room.idOf(supplier), currency: 'USD' });
    const lines: string[] = [];
    for (const work_order_operation of operations)
      lines.push((await room.create('purchasing', 'erp_purchase_order_line', { purchase_order: id, item: room.idOf('COATING'), quantity, price: 6, warehouse: room.idOf('MAIN'), work_order_operation })).id);
    if (confirm) await room.good(purchase('confirm', id));
    return { id: id as string, lines };
  };
  const receiptOf = async (lines: [order_line: string, quantity: number, others?: Row][]) => {
    const { id } = await room.create('clerk', 'erp_purchase_receipt', { supplier: room.idOf('Bright Coating'), warehouse: room.idOf('MAIN') });
    for (const [order_line, quantity, others] of lines) await room.create('clerk', 'erp_purchase_receipt_line', { purchase_receipt: id, order_line, quantity, ...others });
    return id as string;
  };
  const postReceipt = (id: string, by: User | 'clerk' = 'clerk') => room.press('erp_purchase_receipt', 'erp_post_receipt', id, by);
  const numbers = async (order: string, number: number) => {
    const step = await room.operation(order, number);
    return Object.fromEntries(['on_order', 'sent', 'good', 'ready', 'left_to_do'].map((name) => [name, Number(step[`${name}_quantity`] ?? 0)]));
  };

  it('Order Outside Work beside reports of an order that is made for the other one, which hold both work orders (rule 126)', () =>
    rounds(20, async (round) => {
      // The other one takes FRAME, and coats them again.
      const wants = async () => {
        const other = await room.draftWorkOrder({ product: 'FRAME', quantity: 20, bill: null });
        const steps = { work_order: other.id, operation_number: 20, name: 'Coat', service: room.idOf('COATING'), supplier: room.idOf('Bright Coating') };
        await room.create('production', 'erp_work_order_operation', steps);
        const { id: material } = await room.create('production', 'erp_work_order_material', { work_order: other.id, item: room.idOf('FRAME'), base_quantity: 1, how_taken: 'by_hand' });
        return { ...other, material: material as string };
      };
      // Its id is the lower one in half of the rounds, or about that: ids are not given in order.
      const early = round % 2 ? await wants() : undefined;
      const mine = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
      const other = early ?? (await wants());
      await room.good(room.call('production', 'PATCH', `/data/erp_work_order/${mine.id}`, { work_order_material: other.material }));
      for (const { id } of [mine, other]) await room.good(room.release(id));
      const coats = [(await room.operation(mine.id, 20)).id, (await room.operation(other.id, 20)).id];
      const answers = await Promise.all([
        jitter(40).then(() => room.pressTicked('erp_work_order_operation', 'erp_order_outside_work', coats, buyers[0])),
        jitter(40).then(() => room.pressTicked('erp_work_order_operation', 'erp_order_outside_work', [...coats].reverse(), buyers[1])),
        ...makers.slice(0, 3).map((maker) => jitter(40).then(() => room.report(mine.id, 10, 2, {}, maker))),
      ]);
      // One of the two who order gets all of it, and the other finds nothing left.
      expect(outcomes(answers), said(answers)).toEqual({ ok: 4, NO_OUTSIDE_WORK_TO_ORDER: 1 });
      for (const coat of coats) expect((await room.rows('erp_purchase_order_line', { work_order_operation: coat })).map(({ quantity }) => Number(quantity))).toEqual([20]);
      expect((await numbers(mine.id, 10)).good).toBe(6);
      return 'one draft for both, and three reports';
    }), 600_000);

  it('Close of a purchase order beside a receipt of it', () =>
    rounds(20, async () => {
      const { id } = await room.usualOrder();
      const order = await ordered([(await room.operation(id, 20)).id]);
      expect((await numbers(id, 20)).on_order).toBe(20);
      const receipt = await receiptOf([[order.lines[0], 5]]);
      const [closed, received] = await Promise.all([jitter(400).then(() => purchase('close', order.id, buyers[0])), jitter(60).then(() => postReceipt(receipt, clerks[0]))]);
      expect(closed.ok, said([closed])).toBe(true);
      if (!received.ok) expect(received.code).toBe('ORDER_NOT_READY');
      const good = received.ok ? 5 : 0;
      expect(await numbers(id, 20)).toEqual({ on_order: 0, sent: good, good, ready: 12 - good, left_to_do: 20 - good });
      return received.ok ? 'received, then closed' : 'closed, and the receipt refused';
    }), 600_000);

  for (const [action, on_order] of [['close', 0], ['confirm', 20]] as const)
    it(`${action === 'close' ? 'Close' : 'Confirm'} of a purchase order beside Release of the work order that it names`, () =>
      rounds(20, async () => {
        const { id } = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
        const order = await ordered([(await room.operation(id, 20)).id], { confirm: action === 'close' });
        const answers = await Promise.all([jitter(60).then(() => purchase(action, order.id, buyers[0])), jitter(60).then(() => room.release(id))]);
        expect(outcomes(answers), said(answers)).toEqual({ ok: 2 });
        expect(await numbers(id, 20)).toMatchObject({ on_order, left_to_do: 20 });
        return 'both, and the numbers of both are there';
      }), 600_000);

  it('another supplier for the operation, while somebody adds a line for it and confirms', () =>
    rounds(20, async () => {
      const { id } = await room.usualOrder();
      await room.good(room.reopen(id));
      const { id: coat } = await room.operation(id, 20);
      const order = await room.create('purchasing', 'erp_purchase_order', { supplier: room.idOf('Bright Coating'), currency: 'USD' });
      const confirm = async () => {
        await room.create('purchasing', 'erp_purchase_order_line', { purchase_order: order.id, item: room.idOf('COATING'), quantity: 20, price: 6, warehouse: room.idOf('MAIN'), work_order_operation: coat });
        return purchase('confirm', order.id, buyers[0]);
      };
      const [confirmed, changed] = await Promise.all([confirm(), jitter(150).then(() => room.change(id, 20, { supplier: room.idOf('Oak Works') }))]);
      // Never both: a confirmed line is for the supplier of its operation.
      expect([confirmed.ok, changed.ok].filter(Boolean), said([confirmed, changed])).toHaveLength(1);
      if (!confirmed.ok) expect(confirmed.code).toBe('LINE_NOT_FOR_OPERATION');
      return confirmed.ok ? 'confirmed, and the change refused' : 'changed, and Confirm refused';
    }), 600_000);

  it('the reversal of a report while its pieces are sent', () =>
    rounds(20, async () => {
      const { id } = await room.usualOrder();
      const [report] = await room.rows('erp_production_report', { work_order: id });
      const issue = await room.create('clerk', 'erp_material_issue', { work_order: id, warehouse: room.idOf('MAIN'), work_order_operation: (await room.operation(id, 20)).id, pieces_quantity: 12 });
      const [sent, reversed] = await Promise.all([
        jitter(60).then(() => room.press('erp_material_issue', 'erp_post_material_issue', issue.id, clerks[0])),
        jitter(60).then(() => room.press('erp_production_report', 'erp_reverse_production_report', report.id, 'production')),
      ]);
      expect([sent.ok, reversed.ok].filter(Boolean), said([sent, reversed])).toHaveLength(1);
      expect((sent.ok ? reversed : sent).code).toBe('MORE_SENT_THAN_GIVEN');
      expect(await numbers(id, 20)).toMatchObject({ sent: sent.ok ? 12 : 0, ready: sent.ok ? 12 : 0 });
      return sent.ok ? 'sent, and the reversal refused' : 'reversed, and the issue refused';
    }), 600_000);

  /** An order whose last two operations are both done outside: 10 Weld, 20 Coat, 30 Harden, which takes 1 HANGER when it is reported. */
  const twice = async () => {
    const { id } = await room.draftWorkOrder({ product: 'FRAME', quantity: 40, bill: null });
    const steps: string[] = [];
    for (const [i, others] of [{ name: 'Weld', reported: true }, { name: 'Coat', service: room.idOf('COATING'), supplier: room.idOf('Bright Coating') }, { name: 'Harden', service: room.idOf('COATING'), supplier: room.idOf('Bright Coating') }].entries())
      steps.push((await room.create('production', 'erp_work_order_operation', { work_order: id, operation_number: (i + 1) * 10, ...others })).id);
    await room.create('production', 'erp_work_order_material', { work_order: id, item: room.idOf('HANGER'), base_quantity: 1, how_taken: 'when_reported', operation: steps[2] });
    await room.good(room.release(id));
    await room.good(room.report(id, 10, 40));
    return { id, order: await ordered(steps.slice(1), { quantity: 40 }) };
  };
  it('a receipt that reports two operations of one work order', async () => {
    const { id, order: { lines: [coat, harden] } } = await twice();
    const made = async () => (await room.rows('erp_stock_balance', { item: room.idOf('FRAME') })).reduce((sum, { on_hand }) => sum + Number(on_hand), 0);
    const before = await made();
    expect(await postReceipt(await receiptOf([[harden, 11], [coat, 10]]))).toMatchObject({ ok: false, code: 'MORE_THAN_GIVEN' });
    // The later operation is the first line: they are posted by operation number all the same.
    await room.good(postReceipt(await receiptOf([[harden, 10], [coat, 10, { scrapped_quantity: 1, scrap_reason: 'work' }]])));
    expect(await numbers(id, 20)).toEqual({ on_order: 30, sent: 11, good: 10, ready: 29, left_to_do: 30 });
    expect(await numbers(id, 30)).toEqual({ on_order: 30, sent: 10, good: 10, ready: 0, left_to_do: 30 });
    expect(await made()).toBe(before + 10);
    const [material] = await room.rows('erp_work_order_material', { work_order: id });
    expect(Number(material.taken_quantity)).toBe(10);
    await room.addsUp();
    await room.workAddsUp();
  }, 120_000);
  it('eight such receipts of 2 at the same moment, for 2 rounds', () =>
    rounds(2, async () => {
      const { id, order: { lines: [coat, harden] } } = await twice();
      const receipts: string[] = [];
      for (let i = 0; i < 8; i++) receipts.push(await receiptOf([[coat, 2], [harden, 2]]));
      const start = performance.now();
      const answers = await Promise.all(receipts.map((receipt, i) => postReceipt(receipt, clerks[i])));
      const took = ((performance.now() - start) / 1000).toFixed(1);
      expect(outcomes(answers), said(answers)).toEqual({ ok: 8 });
      expect(await numbers(id, 30)).toEqual({ on_order: 24, sent: 16, good: 16, ready: 0, left_to_do: 24 });
      return `8 posted in ${took} s`;
    }), 300_000);
});
