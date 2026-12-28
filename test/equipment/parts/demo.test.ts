import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../../objectstack.config';
import { maintenanceOfTheCompany } from '../../../src/data/maintenance/company';
import { positions } from '../../../src/security/index';
import { day } from '../../fixtures/stock-company';
import { beforeTheClosing } from '../../mixed/saved-rows';
import { openStockroom } from '../../movements/stockroom';

/** Who maintains the machines of the demo company, and the parts that past jobs took, are data. Here it is seen that the parts are what Post writes. */
describe('The parts that the jobs of the demo company took', () => {
  const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
  let room: Awaited<ReturnType<typeof openStockroom>>;
  beforeAll(async () => {
    // They are of the month that is closed, so they are posted anew on the company before that.
    room = await openStockroom({ ...config, data: [staff, ...beforeTheClosing(config.data!)] } as typeof config);
    for (const [object, code] of [['erp_item', 'code'], ['erp_warehouse', 'code'], ['erp_supplier', 'code'], ['erp_equipment', 'code'], ['erp_batch', 'batch_number']])
      for (const row of await room.rows(object)) room.know(row[code], row.id);
  });
  afterAll(() => room?.close());
  const recordsOf = (object: string) => maintenanceOfTheCompany.filter((seed) => seed.object === object).flatMap(({ records }) => records) as Record<string, any>[];
  const MOVED = recordsOf('erp_stock_movement').map(({ id }) => id as string);

  /** What is stored of such movements, without what differs between two of them: ids, numbers, and who did it when. */
  const stored = async (movements: string[]) => {
    const rows: Record<string, any>[] = [];
    const mine = new Map<string, string>();
    for (const [i, id] of movements.entries()) {
      mine.set(id, `movement ${i}`);
      const lines = (await room.rows('erp_stock_movement_line', { stock_movement: id })).sort((a, b) => a.line_number - b.line_number);
      for (const line of lines) mine.set(line.id, `line ${line.line_number} of ${i}`);
      const ledger = (await room.rows('erp_stock_ledger', { source_record: id })).sort((a, b) => a.source_line_number - b.source_line_number);
      rows.push((await room.rows('erp_stock_movement', { id }))[0], ...lines, ...ledger);
    }
    const differs = /^(id|name|.*_number|(created|updated|posted)_(at|by)|owner_id|.*search.*|__.*)$/;
    return rows.map((row) => Object.fromEntries(Object.entries(row)
      .filter(([field, value]) => value != null && (['line_number', 'source_line_number', 'last_line_number', 'party_document_number'].includes(field) || !differs.test(field)))
      .map(([field, value]) => [field, mine.get(value) ?? (/_date$/.test(field) ? String(value).slice(0, 10) : value)])));
  };

  it('add up, and the ledger names each movement by its number', async () => {
    await room.addsUp();
    for (const { source_record, source_document_number } of (await room.ledger()).filter(({ source_record }) => MOVED.includes(source_record)))
      expect((await room.rows('erp_stock_movement', { id: source_record }))[0].movement_number).toBe(source_document_number);
    const onHand = await room.onHand();
    for (const { item, on_hand } of recordsOf('erp_stock_balance')) expect([item, onHand[`${item} WORKSHOP`]]).toEqual([item, on_hand]);
  });

  it('were entered before they were posted, and the parts of a job on the day it was done, before the machine ran again', async () => {
    const time = (at: unknown) => new Date(at as string).getTime();
    const date = (at: unknown) => new Date(at as string).toISOString().slice(0, 10);
    for (const id of MOVED) {
      const [movement] = await room.rows('erp_stock_movement', { id });
      const about = movement.movement_number;
      for (const { posted_at, ledger_date } of await room.rows('erp_stock_ledger', { source_record: id })) {
        expect(time(posted_at), about).toBeGreaterThan(time(movement.created_at));
        expect([date(movement.created_at), date(posted_at), date(ledger_date)], about).toEqual(Array(3).fill(date(movement.movement_date)));
        if (!movement.maintenance_job) continue;
        const [job] = await room.rows('erp_maintenance_job', { id: movement.maintenance_job });
        expect(date(movement.movement_date), about).toBe(date(job.done_on));
        if (movement.movement_type === 'issue')
          for (const { started_at, ended_at } of await room.rows('erp_equipment_standstill', { maintenance_job: job.id }))
            expect([time(movement.created_at) > time(started_at), time(posted_at) < time(ended_at)], about).toEqual([true, true]);
      }
    }
  });

  it('are what Post writes', async () => {
    const again: string[] = [];
    for (const id of MOVED) {
      const { movement_type: type, reason, note, party_document_number, supplier, equipment, maintenance_job, movement_date } = (await room.rows('erp_stock_movement', { id }))[0];
      const lines = (await room.rows('erp_stock_movement_line', { stock_movement: id })).sort((a, b) => a.line_number - b.line_number);
      const others = Object.fromEntries(Object.entries({ note, party_document_number, supplier, equipment, maintenance_job }).filter(([, value]) => value != null));
      const draft = await room.draft({
        type, reason, ...(type === 'issue' ? { from: 'WORKSHOP' } : { to: 'WORKSHOP' }), date: String(movement_date).slice(0, 10), ...others,
        lines: lines.map(({ item, quantity, unit_cost }) => ({ item: room.codeOf(item)!, quantity: Number(quantity), ...(unit_cost == null ? {} : { unit_cost: Number(unit_cost) }) })),
      }, 'manager'); // who may enter a cost
      expect(await room.post(draft.id, 'manager'), draft.number).toMatchObject({ ok: true });
      again.push(draft.id);
    }
    expect(await stored(MOVED)).toEqual(await stored(again));
    for (const id of again.reverse()) expect(await room.call('manager', 'POST', `/actions/erp_stock_movement/erp_reverse_movement/${id}`, { params: {} })).toMatchObject({ ok: true });
  });

  it.each([
    ['erp_parts_taken', ['equipment', 'item']], ['erp_parts_brought_back', ['equipment', 'item']],
    ['erp_parts_taken', ['maintenance_job', 'item']], ['erp_parts_brought_back', ['maintenance_job', 'item']],
  ])('fill the report on %s by %s', async (datasetName, dimensions) => {
    const taken = datasetName === 'erp_parts_taken';
    const measure = config.datasets!.find(({ name }) => name === datasetName)!.measures.find(({ aggregate }) => aggregate === 'sum')!.name;
    const query = async (dateRange: [string, string]) =>
      room.call('manager', 'POST', '/analytics/dataset/query', { datasetName, selection: { dimensions, measures: [measure], timeDimensions: [{ dimension: 'movement_date', dateRange }] } });
    const answer = await query([day(-60), day()]);
    expect(answer).toMatchObject({ ok: true });
    expect(answer.data.rows.map((row: Record<string, unknown>) => Number(row[measure])).sort()).toEqual(taken ? [1, 1, 2] : [2]);
    expect((await query([day(-20), day()])).data.rows).toEqual([]);
  });

  it('two people of the company hold the positions of maintenance', async () => {
    const people = new Map((await room.rows('sys_user')).map(({ id, name }) => [id, name]));
    const held = (await room.rows('sys_user_position')).map(({ user_id, position }) => [people.get(user_id), position]);
    expect(held).toEqual(expect.arrayContaining([['Dana Whitfield', 'erp_maintenance_manager'], ['Marcus Reyes', 'erp_technician']]));
    for (const { position } of recordsOf('sys_user_position')) expect(Object.values(positions).map(({ name }) => name)).toContain(position);
  });
});
