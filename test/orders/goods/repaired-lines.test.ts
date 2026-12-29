import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../../fixtures/stock-company';
import { returning } from '../returns/acts';
import { openGoods, type Goodsroom, type Saved } from './acts';

type Row = Record<string, any>;
/** After an update from 0.3.0 the job puts right what a mistake of that version wrote over: #768. Each test does what the job of 0.3.0 did, and then lets the repair run. */
describe('Lines that 0.3.0 has written over', () => {
  let room: Goodsroom & Pick<ReturnType<typeof returning>, 'cameBack'>;
  beforeAll(async () => {
    process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it
    const goods = await openGoods();
    room = { ...goods, ...returning(goods) };
  });
  afterAll(() => room?.close());
  const engine = () => room.stack.kernel.getService<any>('objectql');
  const system = { isSystem: true };
  beforeEach(async () => {
    await room.start();
    for (const { id } of await room.rows('sys_job_run', { job_name: 'erp_repair_lines' })) await engine().delete('sys_job_run', { where: { id }, context: system });
  });

  const SIDES = { purchase: ['erp_purchase_receipt_line', 'purchase_order'], sales: ['erp_delivery_line', 'sales_order'] } as const;
  type Side = keyof typeof SIDES;
  const linesOf = async (side: Side) => Object.fromEntries((await room.rows(SIDES[side][0])).map(({ id, item, unit, base_unit, quantity, base_quantity }) => [id, { item: room.codeOf(item), unit, base_unit, quantity: Number(quantity), base_quantity }]));
  /** What an update and the job of 0.3.0 left: the order was empty, and with it all lines of the order got the item of the last and the unit of the first. The items here are all counted in pieces, so a line that gets another item gets kilograms as well. */
  const writeOver = async (side: Side) => {
    const [object, order] = SIDES[side];
    const lines = (await room.rows(object)).sort((a, b) => (a.id < b.id ? -1 : 1));
    for (const id of new Set(lines.map((line) => line[order]))) {
      const its = lines.filter((line) => line[order] === id);
      const last = its.at(-1)!;
      for (const line of its) {
        const where = { id: line.id };
        await engine().update(object, { [order]: null }, { multi: true, where, context: system });
        await engine().update(object, { [order]: id, item: last.item, base_unit: line.item === last.item ? last.base_unit : UNITS.kilogram, unit: its[0]!.unit }, { multi: true, where, context: system });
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
  const named = (...lines: string[]) => `Compare the item and the unit of these lines with the paper: ${lines.sort().join(', ')}.`;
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

  /** Lets somebody do something between what the job reads and what it writes. */
  const meanwhile = async (act: () => Promise<unknown>) => {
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
      const answer = await repair();
      expect(first, 'the job wrote nothing').toBe(false);
      return answer;
    } finally {
      engine().update = update;
    }
  };
  it.each([
    ['posts', (draft: Saved) => room.postGoods('purchase', draft)],
    ['saves', (_: Saved, line: string) => room.editGoods('purchase', line, { quantity: 5 })],
  ] as const)('a line of a document that somebody %s at that moment is left as it is and named', async (_, act) => {
    const { orders } = await both();
    const draft = await room.draftGoods('purchase', { with: 'MILL', lines: [{ for: orders.purchase.lines[1]!, quantity: 1, unit: UNITS.box }, { for: orders.purchase.lines[1]!, quantity: 3 }] });
    await writeOver('purchase');
    const units = async () => (await room.goodsLines('purchase', draft)).map(({ unit }) => unit);
    const wrong = await units();
    const hurt = wrong[0] === UNITS.box ? 1 : 0;
    const [, status, says] = await meanwhile(async () => expect(await act(draft, draft.lines[hurt]!)).toMatchObject({ ok: true }));
    expect([status, says]).toEqual(['degraded', named(`${draft.number} line ${hurt + 1}`)]);
    expect(await units()).toEqual(wrong);
    await room.addsUp();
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
