import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../fixtures/stock-company';
import { openStockroom } from '../movements/stockroom';
import { withProbe } from './probe';

// Rule 204 of docs/stages/06-quality/design.md, by the posting routine alone: what the actions of the later cards hand it.
describe('What waits for inspection and what is held (rule 204)', () => {
  let room: Awaited<ReturnType<typeof openStockroom>>;
  beforeAll(async () => {
    room = await openStockroom(withProbe);
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(() => room.addsUp());

  interface RowOf {
    item?: string;
    warehouse?: string;
    batch?: string;
    quantity: number;
    [field: string]: unknown;
  }
  const rowOf = ({ item = 'DESK', warehouse = 'MAIN', batch, ...row }: RowOf) => ({
    item: room.idOf(item), warehouse: room.idOf(warehouse), batch: batch ? room.idOf(batch) : null, unit: item === 'GLUE' ? UNITS.kilogram : UNITS.piece,
    date: day(), reason: row.quantity > 0 ? 'purchase' : 'sale', source: { object: 'erp_stock_movement', record: 'probe', line: 'probe', line_number: 1, document_number: 'PROBE' }, ...row,
  });
  const post = async (...rows: RowOf[]) => {
    const { id } = await room.draft({ type: 'issue', from: 'MAIN', lines: [] });
    return room.call('clerk', 'POST', `/actions/erp_stock_movement/erp_probe_posting/${id}`, {
      params: { posting: JSON.stringify({ today: day(), date: day(), rows: rows.map(rowOf) }) },
    });
  };
  const posted = async (...rows: RowOf[]) => expect(await post(...rows)).toMatchObject({ ok: true });
  /** On hand, waiting, held and usable here. */
  const stock = async (item = 'DESK') =>
    (await room.rows('erp_stock_balance', { item: room.idOf(item) })).map((row) => [row.on_hand, row.waiting, row.held, row.usable_here].map(Number));
  const seed = async (object: string, values: Record<string, unknown>) => (await room.stack.seed(object, [values]))[0];
  const goods = (item = 'DESK') => ({ item: room.idOf(item), warehouse: room.idOf('MAIN'), shelf: room.shelfIn(room.idOf('MAIN')), unit: UNITS.piece });
  const person = async (role: 'inspector' | 'manager' | 'qualityManager') => (await room.rows('sys_user', { email: `${role.toLowerCase()}@example.com` }))[0];
  const waits = async (quantity: number, others: Record<string, unknown> = {}) => {
    const plan = await seed('erp_inspection_plan', { name: `Look ${Math.random()}`, responsible: (await person('qualityManager')).id });
    return seed('erp_inspection', { ...goods(), quantity, kind: 'received', status: 'open', plan: plan.id, ...others });
  };
  const holds = async (quantity: number, others: Record<string, unknown> = {}) =>
    seed('erp_hold', { ...goods(), quantity, left_quantity: quantity, kind: 'goods', reason: 'material', responsible: (await person('inspector')).id, ...others });

  it('changes with the quantity, and is what the database takes off (EX-06-101)', async () => {
    await posted({ quantity: 100, waiting: 100 });
    expect(await stock()).toEqual([[100, 100, 0, 0]]);
    await posted({ quantity: 0, waiting: -100, held: 8 });
    expect(await stock()).toEqual([[100, 0, 8, 92]]);
    expect(await post({ quantity: -93 })).toMatchObject({ ok: false, code: 'NOT_ENOUGH_STOCK' });
    await posted({ quantity: -92 });
    expect(await stock()).toEqual([[8, 0, 8, 0]]);
    expect(await room.quantities()).toEqual([100, -92]);
  });

  it('a line that names a hold takes what is held, and nothing that is usable', async () => {
    await posted({ quantity: 10 }, { quantity: 0, held: 8 });
    await posted({ quantity: -8, held: -8 });
    expect(await stock()).toEqual([[2, 0, 0, 2]]);
  });

  it('puts aside no more than is usable', async () => {
    await posted({ quantity: 10, waiting: 4 });
    await waits(4);
    expect(await post({ quantity: 0, held: 7 })).toMatchObject({ ok: false, code: 'NOT_ENOUGH_STOCK' });
    expect(await post({ item: 'LEG', quantity: 0, held: 1 })).toMatchObject({ ok: false, message: 'Not enough LEG in MAIN: 1 asked, 0 on hand.' });
    await posted({ quantity: 0, held: 6 });
    expect(await stock()).toEqual([[10, 4, 6, 0]]);
  });

  it('never takes more off what waits than waits', async () => {
    await posted({ quantity: 10, waiting: 4 });
    expect(await post({ quantity: 0, waiting: -5 })).toMatchObject({ ok: false, status: 500 });
    expect(await stock()).toEqual([[10, 4, 0, 6]]);
  });

  describe('the refusal names whose goods they are', () => {
    it('what waits: its inspections, and whom to ask', async () => {
      await posted({ quantity: 100, waiting: 80 });
      const { inspection_number } = await waits(80);
      await waits(5, { status: 'done' });
      const { name } = await person('qualityManager');
      expect((await post({ quantity: -21 })).message).toBe(
        `Not enough DESK in MAIN: 21 asked, 100 on hand, and 80 of them wait for inspection (${inspection_number}, ask ${name}).`,
      );
    });

    it('what is held: its holds', async () => {
      await posted({ quantity: 100, held: 0 }, { quantity: 0, held: 8 });
      const { hold_number } = await holds(8);
      await holds(5, { status: 'decided', shelf: null });
      const { name } = await person('inspector');
      expect((await post({ quantity: -93 })).message).toBe(`Not enough DESK in MAIN: 93 asked, 100 on hand, and 8 of them are held (${hold_number}, ask ${name}).`);
    });

    it('both, of one batch, and beside a line that is simply short', async () => {
      await room.batch('GLUE', 'L1');
      await posted({ item: 'GLUE', batch: 'L1', quantity: 10, waiting: 2.5 }, { item: 'GLUE', batch: 'L1', quantity: 0, held: 1 });
      const batch = room.idOf('L1');
      const { inspection_number } = await waits(2.5, { ...goods('GLUE'), batch });
      const { hold_number } = await holds(1, { ...goods('GLUE'), batch });
      const asked = [await person('qualityManager'), await person('inspector')];
      const { message } = await post({ item: 'GLUE', batch: 'L1', quantity: -7 }, { item: 'LEG', quantity: -1 });
      const [first, ...others] = message!.split('\n');
      expect(first).toMatch(
        `Not enough GLUE of batch L1 in MAIN: 7.000 asked, 10.000 on hand. 2.500 of them wait for inspection (${inspection_number}) and 1.000 are held (${hold_number}). Ask `,
      );
      for (const { name } of asked) expect(first).toContain(name);
      expect(others).toEqual(['Not enough LEG in MAIN: 1 asked, 0 on hand.', 'Nothing was posted.']);
    });

    it('and the keeper of the warehouse where nobody is responsible any more', async () => {
      await posted({ quantity: 5 }, { quantity: 0, held: 5 });
      await holds(5, { responsible: null });
      const { name } = await person('manager');
      expect((await post({ quantity: -1 })).message).toContain(`ask ${name}).`);
    });
  });

  describe('what is reserved (rule 42)', () => {
    const order = async (reserved_quantity: number, item = 'DESK') => {
      const { id: sales_order } = await seed('erp_sales_order', { customer: room.idOf('NORTH'), currency: 'USD', status: 'confirmed' });
      const unit = item === 'GLUE' ? UNITS.kilogram : UNITS.piece;
      await seed('erp_sales_order_line', { sales_order, item: room.idOf(item), warehouse: room.idOf('MAIN'), quantity: reserved_quantity, unit, base_unit: unit, reserved_quantity });
    };

    it('is kept from what is usable: what waits or is held is no help', async () => {
      await posted({ quantity: 10, waiting: 3 }, { quantity: 0, held: 2 });
      await order(4);
      expect(await post({ quantity: -2 })).toMatchObject({ ok: false, code: 'RESERVED_FOR_OTHERS' });
      await posted({ quantity: -1 });
      expect(await stock()).toEqual([[9, 3, 2, 4]]);
    });

    it('does not stop who puts goods aside, nor what goes out of a hold (rules 212 and 214)', async () => {
      await posted({ quantity: 10 });
      await order(10);
      await posted({ quantity: 0, held: 3 });
      await posted({ quantity: -3, held: -3 });
      expect(await stock()).toEqual([[7, 0, 0, 7]]);
    });

    it('is not covered by a blocked batch (rule 215)', async () => {
      await room.batch('GLUE', 'L1');
      await room.batch('GLUE', 'L2');
      await posted({ item: 'GLUE', batch: 'L1', quantity: 5 }, { item: 'GLUE', batch: 'L2', quantity: 5 });
      await order(6, 'GLUE'); // more than L1 has
      await posted({ item: 'GLUE', batch: 'L1', quantity: -1 }, { item: 'GLUE', batch: 'L1', quantity: 1 });
      const engine = room.stack.kernel.getService<any>('objectql');
      await engine.update('erp_batch', { id: room.idOf('L2'), blocked_since: new Date().toISOString(), blocked_because: 'Too thin' }, { context: { isSystem: true } });
      expect(await post({ item: 'GLUE', batch: 'L1', quantity: -1 })).toMatchObject({ ok: false, code: 'RESERVED_FOR_OTHERS' });
      await posted({ item: 'GLUE', batch: 'L2', quantity: -1, reason: 'returned_to_supplier' });
    });
  });

  describe('a row that takes up to its quantity (rule 116)', () => {
    it('leaves what waits and what is held', async () => {
      await posted({ quantity: 10, waiting: 3 }, { quantity: 0, held: 2 });
      expect(await post({ quantity: -9, up_to: true })).toMatchObject({ ok: true, data: { taken: [{ asked: 9, taken: 5, most: 5 }] } });
      expect(await stock()).toEqual([[5, 3, 2, 0]]);
    });
  });
});
