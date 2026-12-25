import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { goods } from '../orders/goods/acts';
import { returning } from '../orders/returns/acts';
import { UNITS } from '../fixtures/stock-company';
import { openAccountsOffice, type AccountsOffice } from './accounts-office';

/** What is to bill of goods, in the lists that Accounts bills from: rules 51 and 72 of docs/stages/03/design.md. */
describe('To bill', () => {
  let office: AccountsOffice;
  let acts: ReturnType<typeof goods> & ReturnType<typeof returning>;
  beforeAll(async () => {
    process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it
    office = await openAccountsOffice();
    const moving = goods(office);
    acts = { ...moving, ...returning({ ...office, ...moving }) };
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());

  /** The job service keeps a failure to its log, so the test looks there. */
  const job = async () => {
    await office.stack.kernel.getService<any>('job').trigger('erp_fill_in_to_bill');
    expect((await office.rows('sys_job_run', { job_name: 'erp_fill_in_to_bill' })).filter(({ status }) => status !== 'success')).toEqual([]);
  };
  const engine = () => office.stack.kernel.getService<any>('objectql');
  /** What Accounts reads of the lines of one movement or order, in the order of their numbers. */
  const linesOf = async (object: string, document: string) => {
    const lines = await office.rows(object, { [object.slice(4, -5)]: document });
    return lines.sort((a, b) => a.line_number - b.line_number);
  };
  const toBill = async (object: string, document: string) => (await linesOf(object, document)).map((line) => (line.to_bill_quantity == null ? null : Number(line.to_bill_quantity)));

  describe('goods that moved without an order', () => {
    it('are to bill once they are posted, in the base unit and with whose they are, until the movement is reversed', async () => {
      const bought = await office.draft({ type: 'receipt', to: 'MAIN', supplier: office.idOf('MILL'), lines: [{ item: 'SCREW', quantity: 2, unit: UNITS.box }, { item: 'DESK', quantity: 20 }] });
      expect((await toBill('erp_stock_movement_line', bought.id)).map((one) => one ?? 0)).toEqual([0, 0]);
      expect(await office.post(bought.id)).toMatchObject({ ok: true });
      const screws = Number((await linesOf('erp_stock_movement_line', bought.id))[0].base_quantity);
      expect(await toBill('erp_stock_movement_line', bought.id)).toEqual([screws, 20]);
      expect((await linesOf('erp_stock_movement_line', bought.id)).map(({ supplier, customer }) => [supplier, customer ?? null])).toEqual(Array(2).fill([office.idOf('MILL'), null]));

      const sold = await office.issue('MAIN', [{ item: 'DESK', quantity: 3 }, { item: 'DESK', quantity: 3 }, { item: 'DESK', quantity: 1 }], { customer: office.idOf('NORTH') });
      expect(await toBill('erp_stock_movement_line', sold.id)).toEqual([3, 3, 1]);
      expect((await linesOf('erp_stock_movement_line', sold.id)).map(({ customer }) => customer)).toEqual(Array(3).fill(office.idOf('NORTH')));

      const reversed = await office.press('erp_stock_movement', 'erp_reverse_movement', sold.id, 'manager');
      expect(reversed).toMatchObject({ ok: true });
      expect(await toBill('erp_stock_movement_line', sold.id)).toEqual([0, 0, 0]);
      const [reversal] = await office.rows('erp_stock_movement', { reverses: sold.id });
      expect((await toBill('erp_stock_movement_line', reversal.id)).map((one) => one ?? 0)).toEqual([0, 0, 0]);
    });

    it('are not to bill when they name nobody, or are for something else', async () => {
      const others = [
        await office.receive('MAIN', [{ item: 'DESK', quantity: 20 }]),
        await office.receive('MAIN', [{ item: 'DESK', quantity: 1 }], { reason: 'found', supplier: office.idOf('MILL') }),
        await office.issue('MAIN', [{ item: 'DESK', quantity: 1 }]),
        await office.issue('MAIN', [{ item: 'DESK', quantity: 1 }], { reason: 'sample', customer: office.idOf('NORTH') }),
        await office.moved({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [{ item: 'DESK', quantity: 1 }] }),
      ];
      for (const { id } of others) expect(((await toBill('erp_stock_movement_line', id)).map((one) => one ?? 0))).toEqual([0]);
    });
  });

  describe('goods that are billed and come back', () => {
    const credit = async (object: string, order: string) => (await linesOf(object, order)).map((line) => [Number(line.to_bill_quantity), Number(line.to_credit_quantity)]);

    // Rule 58: billed − net delivered − the smaller of to be replaced and open.
    it('of a customer are to credit, but not while others are to take their place', async () => {
      await acts.desks(50);
      const { id, line } = await acts.sold(10);
      const delivery = await acts.delivered({ with: 'NORTH', lines: [{ for: line, quantity: 10 }] });
      expect(await credit('erp_sales_order_line', id)).toEqual([[10, 0]]);
      await office.write('erp_sales_order_line', { id: line, billed_quantity: 10, to_bill_quantity: 0 }); // as Post of a bill leaves it
      await acts.cameBack('sales', delivery, acts.some(delivery, 3, true));
      expect(await credit('erp_sales_order_line', id)).toEqual([[0, 0]]); // 10 billed, 7 there, 3 on their way
      await acts.cameBack('sales', delivery, acts.some(delivery, 2));
      expect(await credit('erp_sales_order_line', id)).toEqual([[0, 2]]); // 10 billed, 5 there, 3 on their way
      await acts.delivered({ with: 'NORTH', lines: [{ for: line, quantity: 1 }] });
      expect(await credit('erp_sales_order_line', id)).toEqual([[0, 2]]); // 10 billed, 6 there, 2 on their way
      expect(await office.press('erp_sales_order', 'erp_close_sales_order', id, 'sales')).toMatchObject({ ok: true });
      expect(await credit('erp_sales_order_line', id)).toEqual([[0, 4]]); // nothing comes any more
    });

    // Rule 72: billed − net received − open.
    it('to a supplier are to credit, but not while others are to come', async () => {
      const { id, lines: [line] } = await office.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 8 }] });
      expect(await office.press('erp_purchase_order', 'erp_confirm_purchase_order', id, 'purchasing')).toMatchObject({ ok: true });
      const receipt = await acts.received({ with: 'MILL', lines: [{ for: line, quantity: 8 }] });
      await office.write('erp_purchase_order_line', { id: line, billed_quantity: 8, to_bill_quantity: 0 });
      await acts.cameBack('purchase', receipt, acts.some(receipt, 3, true));
      expect(await credit('erp_purchase_order_line', id)).toEqual([[0, 0]]);
      await acts.cameBack('purchase', receipt, acts.some(receipt, 1));
      expect(await credit('erp_purchase_order_line', id)).toEqual([[0, 1]]);
      expect(await office.press('erp_purchase_order', 'erp_close_purchase_order', id, 'purchasing')).toMatchObject({ ok: true });
      expect(await credit('erp_purchase_order_line', id)).toEqual([[0, 4]]);
    });
  });

  describe('goods that moved before there were bills', () => {
    /** As the upgrade leaves a line: the new columns are empty. */
    const asBefore = (object: string, ids: string[]) =>
      engine().update(object, { billed_quantity: null, to_bill_quantity: null, ...(object === 'erp_stock_movement_line' ? { customer: null, supplier: null } : { to_credit_quantity: null }) }, {
        where: { id: { $in: ids } }, multi: true, context: { isSystem: true },
      });

    it('are to bill after the next run of the job, on orders and without one', async () => {
      const bought = await office.receive('MAIN', [{ item: 'DESK', quantity: 50 }], { supplier: office.idOf('MILL') });
      const sold = await office.issue('MAIN', [{ item: 'DESK', quantity: 4 }], { customer: office.idOf('NORTH') });
      const forNobody = await office.issue('MAIN', [{ item: 'DESK', quantity: 1 }]);
      const order = await office.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 10 }, { item: 'DESK', quantity: 5 }] });
      expect(await office.press('erp_sales_order', 'erp_confirm_sales_order', order.id, 'sales')).toMatchObject({ ok: true });
      await acts.delivered({ with: 'NORTH', lines: [{ for: order.lines[0], quantity: 6 }] });
      const purchase = await office.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 8 }] });
      expect(await office.press('erp_purchase_order', 'erp_confirm_purchase_order', purchase.id, 'purchasing')).toMatchObject({ ok: true });
      await acts.received({ with: 'MILL', lines: [{ for: purchase.lines[0], quantity: 8 }] });
      await asBefore('erp_sales_order_line', order.lines);
      await asBefore('erp_purchase_order_line', purchase.lines);
      await asBefore('erp_stock_movement_line', [...bought.lines, ...sold.lines, ...forNobody.lines]);
      expect(await toBill('erp_sales_order_line', order.id)).toEqual([null, null]);
      expect(await toBill('erp_stock_movement_line', sold.id)).toEqual([null]);

      await job();
      expect(await toBill('erp_sales_order_line', order.id)).toEqual([6, null]);
      expect((await linesOf('erp_sales_order_line', order.id)).map((line) => [Number(line.billed_quantity ?? 0), Number(line.to_credit_quantity ?? 0), Number(line.open_quantity)])).toEqual([[0, 0, 4], [0, 0, 5]]);
      expect(await toBill('erp_purchase_order_line', purchase.id)).toEqual([8]);
      expect(await linesOf('erp_stock_movement_line', bought.id)).toMatchObject([{ supplier: office.idOf('MILL'), to_bill_quantity: 50 }]);
      expect(await linesOf('erp_stock_movement_line', sold.id)).toMatchObject([{ customer: office.idOf('NORTH'), to_bill_quantity: 4 }]);
      expect(await toBill('erp_stock_movement_line', forNobody.id)).toEqual([null]);
      // What is not moved yet is written by whoever moves it.
      await acts.delivered({ with: 'NORTH', lines: [{ for: order.lines[1], quantity: 5 }] });
      expect(await toBill('erp_sales_order_line', order.id)).toEqual([6, 5]);
    });

    it('are to bill less what came back, whether others took its place or not', async () => {
      await acts.desks(50);
      const orders = [await acts.sold(10), await acts.sold(10), await acts.sold(10)];
      const deliveries = [];
      for (const { line } of orders) deliveries.push(await acts.delivered({ with: 'NORTH', lines: [{ for: line, quantity: 10 }] }));
      await acts.cameBack('sales', deliveries[0], acts.some(deliveries[0], 3));
      await acts.cameBack('sales', deliveries[1], acts.some(deliveries[1], 4, true));
      await acts.cameBack('sales', deliveries[2]);
      const purchase = await office.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 8 }] });
      expect(await office.press('erp_purchase_order', 'erp_confirm_purchase_order', purchase.id, 'purchasing')).toMatchObject({ ok: true });
      const receipt = await acts.received({ with: 'MILL', lines: [{ for: purchase.lines[0], quantity: 8 }] });
      await acts.cameBack('purchase', receipt, acts.some(receipt, 3));
      await asBefore('erp_sales_order_line', orders.map(({ line }) => line));
      await asBefore('erp_purchase_order_line', purchase.lines);

      await job();
      const after = async (object: string, id: string) => (await linesOf(object, id)).map((line) => [line.to_bill_quantity, line.to_credit_quantity, line.billed_quantity].map(Number));
      expect(await Promise.all(orders.map(({ id }) => after('erp_sales_order_line', id)))).toEqual([[[7, 0, 0]], [[6, 0, 0]], [[0, 0, 0]]]);
      expect(await after('erp_purchase_order_line', purchase.id)).toEqual([[5, 0, 0]]);
    });

    it('keep what stands there already, and what somebody writes while the job is at work', async () => {
      const receive = async () => (await office.receive('MAIN', [{ item: 'DESK', quantity: 9 }], { supplier: office.idOf('MILL') })).lines[0];
      const [filled, empty] = [await receive(), await receive()];
      // No bill leaves these two numbers. They are others than the job would work out, so that a line it writes again is seen.
      const written = { billed_quantity: 2, to_bill_quantity: 4 };
      await office.write('erp_stock_movement_line', { id: filled, ...written });
      await asBefore('erp_stock_movement_line', [empty]);
      // The job has read the empty line by the time it writes the first one.
      const data = engine();
      const write = data.update.bind(data);
      let raced = 0;
      const update = vi.spyOn(data, 'update').mockImplementation(async (...change: any[]) => {
        if (change[0] === 'erp_stock_movement_line' && !raced++) await write('erp_stock_movement_line', { id: empty, ...written }, { context: { isSystem: true } });
        return write(...change);
      });
      await job().finally(() => update.mockRestore());
      expect(raced).toBe(1);
      for (const id of [filled, empty]) {
        const [line] = await office.rows('erp_stock_movement_line', { id });
        expect([line.billed_quantity, line.to_bill_quantity].map(Number)).toEqual([2, 4]);
      }
    });
  });
});
