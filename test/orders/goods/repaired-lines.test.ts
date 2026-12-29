import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { repairLines } from '../../../src/logic/orders/repair-lines';
import { day, UNITS } from '../../fixtures/stock-company';
import { returning } from '../returns/acts';
import { openGoods, type Goodsroom, type Saved } from './acts';

type Row = Record<string, any>;
/** After an update from 0.3.0 the job puts right what a mistake of that version wrote over: #768. Each test does what the job of 0.3.0 did, and then lets the repair run. */
describe('Lines that 0.3.0 has written over', () => {
  let room: Goodsroom & Pick<ReturnType<typeof returning>, 'cameBack' | 'draftReturn'>;
  beforeAll(async () => {
    process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it
    const goods = await openGoods();
    room = { ...goods, ...returning(goods) };
    await room.create('masterData', 'erp_item_unit', { item: room.idOf('SCREW'), unit: UNITS.pail, base_units_per_unit: 12 });
  });
  afterAll(() => room?.close());
  const engine = () => room.stack.kernel.getService<any>('objectql');
  const system = { isSystem: true };
  beforeEach(async () => {
    await room.start();
    for (const [object, where] of [['sys_job_run', { job_name: 'erp_repair_lines' }], ['erp_repair', {}]] as const)
      for (const { id } of await room.rows(object, where)) await engine().delete(object, { where: { id }, context: system });
  });

  const SIDES = { purchase: ['erp_purchase_receipt_line', 'purchase_order'], sales: ['erp_delivery_line', 'sales_order'] } as const;
  type Side = keyof typeof SIDES;
  const linesOf = async (side: Side) => Object.fromEntries((await room.rows(SIDES[side][0])).map(({ id, item, unit, base_unit, quantity, base_quantity }) => [id, { item: room.codeOf(item), unit, base_unit, quantity: Number(quantity), base_quantity }]));
  /** What an update and the job of 0.3.0 left: order and status were empty, and with the order all lines of the order got the item of the last and the unit of the first. The status came after it. The items here are all counted in pieces, so a line that gets another item gets kilograms as well. */
  const writeOver = async (side: Side) => {
    const [object, order] = SIDES[side];
    const lines = (await room.rows(object)).sort((a, b) => (a.id < b.id ? -1 : 1));
    for (const id of new Set(lines.map((line) => line[order]))) {
      const its = lines.filter((line) => line[order] === id);
      const last = its.at(-1)!;
      for (const line of its) {
        const where = { id: line.id };
        await engine().update(object, { [order]: null, document_status: null }, { multi: true, where, context: system });
        await engine().update(object, { [order]: id, item: last.item, base_unit: line.item === last.item ? last.base_unit : UNITS.kilogram, unit: its[0]!.unit }, { multi: true, where, context: system });
        await engine().update(object, { document_status: line.document_status }, { multi: true, where, context: system });
      }
    }
  };
  /** Runs the job, and answers what its run says. */
  const repair = async () => {
    await room.stack.kernel.getService<any>('job').trigger('erp_repair_lines');
    const runs = (await room.rows('sys_job_run', { job_name: 'erp_repair_lines' })).sort((a, b) => (a.started_at < b.started_at ? -1 : 1)) as Row[];
    return [runs.length, runs.at(-1)!.status, runs.at(-1)!.error ?? null];
  };
  /** The reason of a run that could not tell what these lines said. */
  const named = (...lines: string[]) => `Compare the item, the unit and the quantity of these lines with the paper: ${lines.sort().join(', ')}.`;
  const forgetLog = async (object: string) => { for (const { id } of await room.rows('sys_audit_log', { object_name: object })) await engine().delete('sys_audit_log', { where: { id }, context: system }); };

  const LINES = [{ item: 'DESK', quantity: 20 }, { item: 'SCREW', unit: UNITS.box, quantity: 9 }, { item: 'TOP', quantity: 20 }];
  const both = async () => {
    const orders = { purchase: await room.confirmed('purchase', { with: 'MILL', lines: LINES }), sales: await room.confirmed('sales', { with: 'NORTH', lines: LINES }) };
    const some = (side: Side) => [{ for: orders[side].lines[0]!, quantity: 4 }, { for: orders[side].lines[1]!, quantity: 3, unit: UNITS.box }, { for: orders[side].lines[2]!, quantity: 2 }];
    return { orders, some, receive: () => room.received({ with: 'MILL', lines: some('purchase') }), deliver: () => room.delivered({ with: 'NORTH', lines: some('sales') }) };
  };

  it('posted lines, reversals and drafts get item and unit back, and a second run does nothing', async () => {
    const { some, receive, deliver } = await both();
    await receive();
    const delivery = await deliver();
    await room.reversed('sales', delivery);
    await room.draftGoods('purchase', { with: 'MILL', lines: some('purchase') });
    await room.draftGoods('sales', { with: 'NORTH', lines: some('sales') });
    const now = async () => [await linesOf('purchase'), await linesOf('sales')];
    const before = await now();
    for (const side of ['purchase', 'sales'] as const) await writeOver(side);
    for (const [i, lines] of (await now()).entries()) expect(lines).not.toEqual(before[i]);
    expect(await repair()).toEqual([1, 'success', null]);
    expect(await now()).toEqual(before);
    await writeOver('purchase');
    const wrong = await linesOf('purchase');
    expect(await repair()).toEqual([2, 'success', null]);
    expect(await linesOf('purchase')).toEqual(wrong);
  });

  it('a draft that somebody changed since, and one that was posted in the wrong unit, are named and keep their unit', async () => {
    const { orders } = await both();
    const screws = async (quantity: number) => room.draftGoods('purchase', { with: 'MILL', lines: [{ for: orders.purchase.lines[1]!, quantity, unit: UNITS.box }, { for: orders.purchase.lines[1]!, quantity }] });
    const [changed, posted, chosen] = [await screws(1), await screws(2), await screws(3)] as [Saved, Saved, Saved];
    await writeOver('purchase');
    const units = async ({ id }: Saved) => (await room.goodsLines('purchase', { id })).map(({ unit }) => unit);
    const wrong = (await units(changed))[0]!;
    const hurt = wrong === UNITS.box ? 1 : 0; // which of the two lines has got the unit of the other
    const right = wrong === UNITS.box ? UNITS.piece : UNITS.box;
    expect(await room.editGoods('purchase', changed.lines[hurt]!, { quantity: 5 })).toMatchObject({ ok: true });
    expect(await room.postGoods('purchase', posted)).toMatchObject({ ok: true });
    expect(await room.editGoods('purchase', chosen.lines[hurt]!, { unit: right })).toMatchObject({ ok: true });
    const [runs, status, says] = await repair();
    expect([runs, status]).toEqual([1, 'degraded']);
    expect(says).toBe(named(...[changed, posted].map(({ number }) => `${number} line ${hurt + 1}`)));
    expect([await units(changed), await units(posted), (await units(chosen))[hurt]]).toEqual([[wrong, wrong], [wrong, wrong], right]);
    await room.addsUp();
  });

  it('without the audit log a posted line gets the unit that holds what was posted, and a draft is named', async () => {
    const { some, receive } = await both();
    await receive();
    const before = await linesOf('purchase');
    const draft = await room.draftGoods('purchase', { with: 'MILL', lines: some('purchase') });
    await writeOver('purchase');
    await forgetLog('erp_purchase_receipt_line');
    const [, status, says] = await repair();
    expect(status).toBe('degraded');
    expect(says).toContain(draft.number);
    const after = await linesOf('purchase');
    for (const id of Object.keys(before)) expect(after[id]).toEqual(before[id]);
    // The item is certain all the same.
    expect(draft.lines.map((id) => after[id]!.item)).toEqual(['DESK', 'SCREW', 'TOP']);
  });

  it('a posted line that has a log without such a write keeps its unit, also when the item has lost that unit since', async () => {
    const { id } = await room.create('masterData', 'erp_item_unit', { item: room.idOf('DESK'), unit: UNITS.pail, base_units_per_unit: 1 });
    const { lines: [desks] } = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 9 }] });
    await room.received({ with: 'MILL', lines: [{ for: desks!, quantity: 4, unit: UNITS.pail }] });
    await engine().delete('erp_item_unit', { where: { id }, context: system });
    const before = await linesOf('purchase');
    expect(await repair()).toEqual([1, 'success', null]);
    expect(await linesOf('purchase')).toEqual(before);
  });

  it('without the log every line of a draft is named, also one whose item is right', async () => {
    const { orders } = await both();
    const draft = await room.draftGoods('purchase', { with: 'MILL', lines: [{ for: orders.purchase.lines[0]!, quantity: 4 }, { for: orders.purchase.lines[1]!, quantity: 3, unit: UNITS.box }] });
    await writeOver('purchase');
    await forgetLog('erp_purchase_receipt_line');
    expect(await repair()).toEqual([1, 'degraded', named(`${draft.number} line 1`, `${draft.number} line 2`)]);
  });

  it('without the audit log a posted line that says another unit of its own item gets back the one that holds what was posted', async () => {
    const { lines: [screws] } = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 900 }] });
    await room.received({ with: 'MILL', lines: [{ for: screws!, quantity: 3, unit: UNITS.box }, { for: screws!, quantity: 5, unit: UNITS.pail }] });
    const before = await linesOf('purchase');
    await writeOver('purchase');
    expect(await linesOf('purchase')).not.toEqual(before);
    await forgetLog('erp_purchase_receipt_line');
    expect(await repair()).toEqual([1, 'success', null]);
    expect(await linesOf('purchase')).toEqual(before);
  });

  it('without the audit log a posted line is named and left when somebody has changed since what its unit holds', async () => {
    const { id } = await room.create('masterData', 'erp_item_unit', { item: room.idOf('DESK'), unit: UNITS.pail, base_units_per_unit: 1 });
    const { lines: [desks] } = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 9 }] });
    const { number } = await room.received({ with: 'MILL', lines: [{ for: desks!, quantity: 4, unit: UNITS.pail }] });
    await engine().update('erp_item_unit', { base_units_per_unit: 2 }, { multi: true, where: { id }, context: system });
    await forgetLog('erp_purchase_receipt_line');
    const before = await linesOf('purchase');
    expect(await repair()).toEqual([1, 'degraded', named(`${number} line 1`)]);
    expect(await linesOf('purchase')).toEqual(before);
    await engine().delete('erp_item_unit', { where: { id }, context: system });
  });

  it('without the audit log a posted line is named and keeps its unit when two units hold what was posted', async () => {
    const { id } = await room.create('masterData', 'erp_item_unit', { item: room.idOf('DESK'), unit: UNITS.pail, base_units_per_unit: 1 });
    const { lines: [desks] } = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 9 }] });
    const { number } = await room.received({ with: 'MILL', lines: [{ for: desks!, quantity: 4, unit: UNITS.pail }] });
    await engine().update('erp_purchase_receipt_line', { unit: UNITS.box }, { multi: true, where: { id: { $ne: null } }, context: system });
    await forgetLog('erp_purchase_receipt_line');
    const before = await linesOf('purchase');
    expect(await repair()).toEqual([1, 'degraded', named(`${number} line 1`)]);
    expect(await linesOf('purchase')).toEqual(before);
    await engine().delete('erp_item_unit', { where: { id }, context: system });
  });

  it('without the audit log a posted line is named when the unit that fits got its content after the posting', async () => {
    const { lines: [screws] } = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 900 }] });
    const { number } = await room.received({ with: 'MILL', lines: [{ for: screws!, quantity: 2, unit: UNITS.pail }] });
    await engine().update('erp_purchase_receipt_line', { base_units_per_unit: 50 }, { multi: true, where: { id: { $ne: null } }, context: system });
    const [box] = await room.rows('erp_item_unit', { item: room.idOf('SCREW'), unit: UNITS.box });
    const holds = (base_units_per_unit: number) => engine().update('erp_item_unit', { base_units_per_unit }, { multi: true, where: { id: box!.id }, context: system });
    await holds(50);
    try {
      await forgetLog('erp_purchase_receipt_line');
      expect(await repair()).toEqual([1, 'degraded', named(`${number} line 1`)]);
    } finally {
      await holds(200);
    }
  });

  it('a log that begins after the mistake does not make a line right', async () => {
    const { receive } = await both();
    const receipt = await receive();
    const before = await linesOf('purchase');
    await writeOver('purchase');
    await forgetLog('erp_purchase_receipt_line');
    for (const id of receipt.lines) {
      await engine().update('erp_purchase_receipt_line', { document_status: null }, { multi: true, where: { id }, context: system });
      await engine().update('erp_purchase_receipt_line', { document_status: 'posted' }, { multi: true, where: { id }, context: system });
    }
    expect((await room.rows('sys_audit_log', { object_name: 'erp_purchase_receipt_line' })).length).toBeGreaterThan(0);
    expect(await repair()).toEqual([1, 'success', null]);
    expect(await linesOf('purchase')).toEqual(before);
  });

  it('every later run names the lines again, for thirty days', async () => {
    const { orders } = await both();
    const draft = await room.draftGoods('purchase', { with: 'MILL', lines: [{ for: orders.purchase.lines[0]!, quantity: 4 }] });
    await forgetLog('erp_purchase_receipt_line');
    const says = named(`${draft.number} line 1`);
    expect(await repair()).toEqual([1, 'degraded', says]);
    expect(await repair()).toEqual([2, 'degraded', says]);
    const doneBefore = (days: number) => engine().update('erp_repair', { done_at: new Date(Date.now() - days * 86_400_000).toISOString() }, { multi: true, where: {}, context: system });
    await doneBefore(29);
    expect(await repair()).toEqual([3, 'degraded', says]);
    await doneBefore(31);
    expect(await repair()).toEqual([4, 'success', null]);
  });

  /** The clock of a job cannot be set, so this calls its function here. The time is over as soon as it has asked for `last`. */
  const timed = () => {
    const api = engine().createContext(system);
    const asked: string[] = [];
    const run = async (last?: string) => {
      asked.length = 0;
      let late = 0;
      const { now } = Date;
      const clock = vi.spyOn(Date, 'now').mockImplementation(() => now() + late);
      const object = (name: string) => {
        asked.push(name);
        if (name === last) late = 480_001;
        return api.object(name);
      };
      try {
        return await repairLines({ api: { object }, timezone: 'UTC' } as never);
      } finally {
        clock.mockRestore();
      }
    };
    return { run, asked };
  };
  it('a run that has no time left says so, and the next one goes on from there with what was found', async () => {
    const { orders, receive, deliver } = await both();
    await receive();
    await deliver();
    const before = await linesOf('sales');
    const draft = await room.draftGoods('purchase', { with: 'MILL', lines: [{ for: orders.purchase.lines[0]!, quantity: 4 }] });
    await writeOver('sales');
    await forgetLog('erp_purchase_receipt_line');
    const { run, asked } = timed();
    expect(await run('erp_purchase_receipt_line')).toEqual({ outcome: 'degraded', reason: 'Not finished yet. The next run goes on from here.' });
    expect(asked).toContain('erp_purchase_receipt_line');
    expect(asked).not.toContain('erp_delivery_line');
    expect(await run()).toEqual({ outcome: 'degraded', reason: named(`${draft.number} line 1`) });
    expect(asked).toContain('erp_delivery_line');
    expect(asked).not.toContain('erp_purchase_receipt_line');
    expect(await linesOf('sales')).toEqual(before);
  });

  it('more lines than one page are all repaired, and of many that nobody can tell the documents are named', async () => {
    const { orders } = await both();
    const lines = [orders.purchase.lines[0]!, orders.purchase.lines[2]!].map((id) => ({ for: id, quantity: 1 }));
    const draft = await room.draftGoods('purchase', { with: 'MILL', lines });
    const [one] = await room.rows('erp_purchase_receipt_line', { id: draft.lines[0]! });
    const { id: _, created_at: __, updated_at: ___, ...copy } = one as Row;
    const many = Array.from({ length: 1100 }, (_, i) => ({ ...copy, line_number: i + 3 }));
    await engine().insert('erp_purchase_receipt_line', many, { context: system });
    const before = await linesOf('purchase');
    expect(Object.keys(before)).toHaveLength(1102);
    const damage = async (where: object) => {
      await engine().update('erp_purchase_receipt_line', { purchase_order: null }, { multi: true, where, context: system });
      await engine().update('erp_purchase_receipt_line', { purchase_order: orders.purchase.id, item: room.idOf('TOP'), unit: UNITS.box }, { multi: true, where, context: system });
    };
    const wrong = async () => {
      const now = await linesOf('purchase');
      return Object.keys(now).filter((id) => now[id]!.unit !== before[id]!.unit).sort();
    };
    await damage({ id: { $ne: null } });
    expect(await wrong()).toHaveLength(1102);
    expect(await timed().run('erp_purchase_receipt_line')).toMatchObject({ reason: 'Not finished yet. The next run goes on from here.' });
    expect(await wrong()).toEqual(Object.keys(before).sort().slice(1000));
    // The next run does not look at the first page again.
    const [first] = Object.keys(before).sort();
    await damage({ id: first });
    expect(await repair()).toEqual([1, 'success', null]);
    expect(await wrong()).toEqual([first]);

    await engine().delete('sys_audit_log', { multi: true, where: { object_name: 'erp_purchase_receipt_line' }, context: system });
    await engine().delete('erp_repair', { multi: true, where: { key: { $ne: null } }, context: system });
    expect(await repair()).toEqual([2, 'degraded', `Compare the item, the unit and the quantity of the lines of these documents with the paper: ${draft.number}.`]);
  }, 120_000);

  /** Lets somebody do something between what the job reads and what it writes. */
  const meanwhile = async <Answer = Awaited<ReturnType<typeof repair>>>(act: () => Promise<unknown>, run = repair as () => Promise<Answer>) => {
    const { update } = engine();
    let first = true;
    engine().update = async function (this: unknown, object: string, ...rest: unknown[]) {
      if (first && object === 'erp_purchase_receipt_line') {
        first = false;
        await act();
      }
      return update.call(this, object, ...rest);
    };
    try {
      const answer = await run();
      expect(first, 'the job wrote nothing').toBe(false);
      return answer;
    } finally {
      engine().update = update;
    }
  };
  it.each([
    ['posts', (draft: Saved) => room.postGoods('purchase', draft)],
    ['saves', (_: Saved, line: string) => room.editGoods('purchase', line, { quantity: 5 })],
    ['saves without a change of the quantity', (_: Saved, line: string) => room.editGoods('purchase', line, { unit: UNITS.pail })],
  ] as const)('a line of a document that somebody %s at that moment is left as it is and named', async (_, act) => {
    const { orders } = await both();
    const draft = await room.draftGoods('purchase', { with: 'MILL', lines: [{ for: orders.purchase.lines[1]!, quantity: 1, unit: UNITS.box }, { for: orders.purchase.lines[1]!, quantity: 3 }] });
    await writeOver('purchase');
    const units = async () => (await room.goodsLines('purchase', draft)).map(({ unit }) => unit);
    const wrong = await units();
    const hurt = wrong[0] === UNITS.box ? 1 : 0;
    let left: unknown;
    const [, status, says] = await meanwhile(async () => {
      expect(await act(draft, draft.lines[hurt]!)).toMatchObject({ ok: true });
      left = await units();
    });
    expect([status, says]).toEqual(['degraded', named(`${draft.number} line ${hurt + 1}`)]);
    expect(await units()).toEqual(left);
    await room.addsUp();
  });

  it('a server that is slower does not set the place back when another one has finished', async () => {
    const { receive } = await both();
    await receive();
    const before = await linesOf('purchase');
    await writeOver('purchase');
    expect(await meanwhile(repair, () => timed().run('erp_purchase_receipt_line'))).toMatchObject({ reason: 'Not finished yet. The next run goes on from here.' });
    const [row] = await room.rows('erp_repair') as Row[];
    expect([Number(row!.part), row!.done_at]).toEqual([3, expect.anything()]);
    expect(await linesOf('purchase')).toEqual(before);
  });

  it.each([
    ['that has no status yet', async () => {}],
    ['also when the other job writes its status at that moment', () => room.stack.kernel.getService<any>('job').trigger('erp_fill_in_orders')],
  ] as const)('a line gets its item and unit back %s', async (_, act) => {
    const { receive } = await both();
    await receive();
    const before = await linesOf('purchase');
    await writeOver('purchase');
    for (const id of Object.keys(before)) await engine().update('erp_purchase_receipt_line', { document_status: null }, { multi: true, where: { id }, context: system });
    expect(await meanwhile(act)).toEqual([1, 'success', null]);
    expect(await linesOf('purchase')).toEqual(before);
  });

  it('what another server has put right at that moment is not named', async () => {
    const { some, receive } = await both();
    await receive();
    await room.draftGoods('purchase', { with: 'MILL', lines: some('purchase') });
    const before = await linesOf('purchase');
    await writeOver('purchase');
    // The job of the other server begins and ends between what this one reads and what it writes.
    await meanwhile(async () => {
      await repair();
      expect(await linesOf('purchase')).toEqual(before);
    });
    const runs = await room.rows('sys_job_run', { job_name: 'erp_repair_lines' });
    expect(runs.map(({ status, error }) => [status, error ?? null])).toEqual([['success', null], ['success', null]]);
    expect(await linesOf('purchase')).toEqual(before);
  });

  it('what a person changed is not taken for the work of the job', async () => {
    const { orders } = await both();
    const draft = await room.draftGoods('purchase', { with: 'MILL', lines: [{ for: orders.purchase.lines[1]!, quantity: 3 }] });
    const [log] = await room.rows('sys_audit_log', { object_name: 'erp_purchase_receipt_line', record_id: draft.lines[0]! });
    const { id: _, ...entry } = log as Row;
    const values = { old_value: JSON.stringify({ purchase_order: null, unit: UNITS.box }), new_value: JSON.stringify({ purchase_order: orders.purchase.id, unit: UNITS.piece }) };
    expect(entry.user_id).toBeTruthy();
    await engine().insert('sys_audit_log', { ...entry, action: 'update', ...values }, { context: system });
    const before = await linesOf('purchase');
    expect(await repair()).toEqual([1, 'success', null]);
    expect(await linesOf('purchase')).toEqual(before);
  });

  it.each(['draft', 'posted'] as const)('a line whose wrong unit was turned into another quantity by Fill in Batches is named: %s', async (state) => {
    await room.batch('GLUE', 'L1', day(30));
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 20 }]);
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'GLUE', quantity: 9 }] });
    const draft = await room.draftGoods('sales', { with: 'NORTH', lines: [{ for: order.lines[0]!, quantity: 2, unit: UNITS.pail }, { for: order.lines[0]!, quantity: 1 }] });
    const where = { id: draft.lines[1]! };
    await engine().update('erp_delivery_line', { sales_order: null }, { multi: true, where, context: system });
    await engine().update('erp_delivery_line', { sales_order: order.id, item: room.idOf('GLUE'), unit: UNITS.pail }, { multi: true, where, context: system });
    expect(await room.fillIn(draft, 'sales')).toMatchObject({ ok: true });
    expect((await linesOf('sales'))[where.id]).toMatchObject({ unit: UNITS.kilogram, quantity: 2.5 });
    if (state === 'posted') expect(await room.postGoods('sales', draft)).toMatchObject({ ok: true });
    // A delivery that is made later for the same order line has nothing to do with it.
    await room.draftGoods('sales', { with: 'NORTH', lines: [{ for: order.lines[0]!, quantity: 1 }] });
    expect(await repair()).toEqual([1, 'degraded', named(`${draft.number} line 2`)]);
    expect((await linesOf('sales'))[where.id]).toMatchObject({ unit: UNITS.kilogram, quantity: 2.5 });
  });

  it.each([
    ['a pail where the paper says kilograms', { quantity: 3 }, UNITS.pail, 6, [[5, UNITS.kilogram], [1, UNITS.kilogram], [6.5, UNITS.kilogram]]],
    ['kilograms where the paper says pails', { quantity: 3, unit: UNITS.pail }, UNITS.kilogram, 7, [[5, UNITS.kilogram], [2, UNITS.kilogram], [1, UNITS.kilogram]]],
  ] as const)('what Fill in Batches split off a line whose unit was wrong is named with it: %s', async (_, paper, wrong, inFirstBatch, filled) => {
    await room.batch('GLUE', 'L1', day(30));
    await room.batch('GLUE', 'L2', day(60));
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: inFirstBatch }, { item: 'GLUE', batch: 'L2', quantity: 50 }]);
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'GLUE', quantity: 90 }] });
    const draft = await room.draftGoods('sales', { with: 'NORTH', lines: [{ for: order.lines[0]!, quantity: 2, unit: UNITS.pail }, { for: order.lines[0]!, ...paper }] });
    const where = { id: draft.lines[1]! };
    await engine().update('erp_delivery_line', { sales_order: null }, { multi: true, where, context: system });
    await engine().update('erp_delivery_line', { sales_order: order.id, item: room.idOf('GLUE'), unit: wrong }, { multi: true, where, context: system });
    expect(await room.fillIn(draft, 'sales')).toMatchObject({ ok: true });
    // The first batch does not hold all of it: the rest is on a new line.
    expect((await room.goodsLines('sales', draft)).map(({ quantity, unit }) => [Number(quantity), unit])).toEqual(filled);
    expect(await repair()).toEqual([1, 'degraded', named(`${draft.number} line 2`, `${draft.number} line 3`)]);
  });

  it('what a run found stays named when the run is stopped before it has written its place', async () => {
    const { receive } = await both();
    const receipt = await receive();
    const before = await linesOf('purchase');
    await writeOver('purchase');
    // Return made this draft in 0.3.0 from the lines as they were then. Its log has no write of that job: only the item says that a line is wrong.
    const back = await room.draftReturn('purchase', receipt);
    const wrong = (await room.rows('erp_purchase_receipt_line', { purchase_receipt: back.id })).filter(({ item, returned_line }) => room.codeOf(item) !== before[returned_line]!.item).map(({ line_number }) => `${back.number} line ${line_number}`);
    expect(wrong).toHaveLength(2);
    const { update } = engine();
    engine().update = async function (this: unknown, object: string, values: Row, ...rest: unknown[]) {
      if (object === 'erp_repair' && values.part !== undefined) throw new Error('stopped');
      return update.call(this, object, values, ...rest);
    };
    try {
      expect((await repair()).slice(0, 2)).toEqual([1, 'failed']);
    } finally {
      engine().update = update;
    }
    expect(await repair()).toEqual([2, 'degraded', named(...wrong)]);
  });

  it.each([
    ['has found and written everything before this one reads', 'find', false],
    ['has found and written everything before this one writes', 'update', false],
    ['has written the lines before this one reads, and is stopped then', 'find', true],
  ] as const)('what another server found stays named when it %s', async (_, method, stopped) => {
    const { receive } = await both();
    const receipt = await receive();
    const before = await linesOf('purchase');
    await writeOver('purchase');
    const back = await room.draftReturn('purchase', receipt);
    const wrong = (await room.rows('erp_purchase_receipt_line', { purchase_receipt: back.id })).filter(({ item, returned_line }) => room.codeOf(item) !== before[returned_line]!.item).map(({ line_number }) => `${back.number} line ${line_number}`);
    expect(wrong).toHaveLength(2);
    const api = engine().createContext(system);
    /** The function of the job, with something that happens before each call of one method of one object. */
    const run = (on: string, call: string, act: (...values: any[]) => unknown) => {
      const object = (name: string) => {
        const real = api.object(name);
        return name === on ? Object.assign(Object.create(real), { [call]: async (...values: unknown[]) => { await act(...values); return real[call](...values); } }) : real;
      };
      return repairLines({ api: { object }, timezone: 'UTC' } as never);
    };
    const says = { outcome: 'degraded', reason: named(...wrong) };
    let begun = false;
    const other = async () => {
      if (begun) return;
      begun = true;
      const answer = run('erp_repair', 'update', ({ part }: Row) => { if (stopped && part !== undefined) throw new Error('stopped'); });
      await (stopped ? expect(answer).rejects.toThrow('stopped') : expect(answer).resolves.toEqual(says));
    };
    expect(await run('erp_purchase_receipt_line', method, other)).toEqual(says);
    expect(begun).toBe(true);
    expect(await repair()).toEqual([1, 'degraded', named(...wrong)]);
  });

  it('it works in an installation with two organizations', async () => {
    const { receive } = await both();
    await receive();
    const before = await linesOf('purchase');
    await writeOver('purchase');
    const [other] = await room.stack.seed('sys_organization', [{ name: 'Elsewhere', slug: 'elsewhere' }]);
    try {
      expect(await repair()).toEqual([1, 'success', null]);
      expect(await repair()).toEqual([2, 'success', null]);
    } finally {
      await engine().delete('sys_organization', { where: { id: other!.id }, context: system });
    }
    expect(await linesOf('purchase')).toEqual(before);
  });

  it('a posted line whose ledger names another item than its order is named and left', async () => {
    const { some } = await both();
    const receipt = await room.received({ with: 'MILL', lines: some('purchase') });
    const before = await linesOf('purchase');
    await writeOver('purchase');
    const after = await linesOf('purchase');
    const hurt = receipt.lines.findIndex((id) => after[id]!.item !== before[id]!.item);
    const line = receipt.lines[hurt]!;
    const [row] = await room.rows('erp_stock_ledger', { source_line: line });
    await engine().update('erp_stock_ledger', { item: room.idOf('GLUE') }, { multi: true, where: { id: row!.id }, context: system });
    expect(await repair()).toEqual([1, 'degraded', named(`${receipt.number} line ${hurt + 1}`)]);
    expect((await linesOf('purchase'))[line]).toEqual(after[line]);
  });
});
