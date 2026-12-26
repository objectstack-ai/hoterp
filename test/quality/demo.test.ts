import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../objectstack.config';
import { HoldViews } from '../../src/views/hold.view';
import { InspectionPlanViews } from '../../src/views/inspection-plan.view';
import { InspectionViews } from '../../src/views/inspection.view';
import { BatchViews } from '../../src/views/batch.view';
import { day } from '../fixtures/stock-company';
import { openInspecting } from './acts';

/** The inspection plans of the demo company, as docs/stages/06-quality/design.md, *Demo data*, asks for them. */
describe('Maple Lane Furniture inspects', () => {
  const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
  let room: Awaited<ReturnType<typeof openInspecting>>;
  type Row = Record<string, any>;
  let [plans, items]: Row[][] = [[], []];
  beforeAll(async () => {
    room = await openInspecting({ ...config, data: [staff, ...config.data!] } as typeof config);
    for (const [object, code] of [['erp_item', 'code'], ['erp_warehouse', 'code'], ['erp_supplier', 'code'], ['erp_batch', 'batch_number'], ['erp_inspection_plan', 'name']])
      for (const row of await room.rows(object)) room.know(row[code], row.id);
    [plans, items] = [await room.rows('erp_inspection_plan'), await room.rows('erp_item')];
  });
  afterAll(() => room?.close());
  const received = async (item: string, supplier: string) => {
    const { id } = await room.receive('WORKSHOP', [{ item, quantity: 40 }], { supplier: room.idOf(supplier) });
    return room.inspections({ source_record: id });
  };

  it('panels, glue and what customers bring back, each by a plan somebody is responsible for', () => {
    const inspected = (field: string) => items.filter((item) => item[field] != null).map((item) => [item.code, room.codeOf(item[field])]).sort();
    expect(inspected('inspect_when_received').filter(([code]) => /^(BRD|GLU)-/.test(code!))).toEqual([['BRD-OAK-18', 'Panels, Surface and Thickness'], ['BRD-WAL-18', 'Panels, Surface and Thickness'], ['GLU-CONT', 'Glue, Before It Is Used']]);
    expect(inspected('inspect_when_returned').filter(([code]) => /^DSK/.test(code!))).toEqual([['DSK-120', 'Returned Furniture'], ['DSK-140', 'Returned Furniture']]);
    const hers = plans.filter(({ name }) => /Panels|Glue|Returned/.test(name));
    expect(hers.map(({ active, responsible }) => [Boolean(active), responsible != null])).toEqual([[true, true], [true, true], [true, true]]);
  });

  // What stands from here on was counted by hand in the story of test/mixed/maple-lane-quality.ts.
  const inspectionsAs = (field: string, rows: Row[]) => rows.reduce<Record<string, number>>((all, row) => ({ ...all, [row[field]]: (all[row[field]] ?? 0) + 1 }), {});
  it('has about thirty inspections in every state and of every kind, and holds with every decision', async () => {
    const inspections = await room.rows('erp_inspection');
    // Handles, a desk that came back, the rest of the panels that were split, glue, two desks before they are delivered, three that were assembled, and a top.
    expect(inspectionsAs('status', inspections)).toEqual({ open: 7, in_progress: 1, cancelled: 1, done: 22 });
    expect(Object.keys(inspectionsAs('kind', inspections)).sort()).toEqual(['in_stock', 'made', 'received', 'returned_by_customer']);
    const holds = await room.rows('erp_hold');
    // Bent handles, a stained panel, and a top.
    expect(inspectionsAs('status', holds)).toEqual({ open: 3, decided: 9 });
    expect(inspectionsAs('decision', await room.rows('erp_hold_decision'))).toEqual({ scrap: 3, return_to_supplier: 3, use_as_is: 1, inspect_again: 1, rework: 1, good_after_all: 1 });
    await room.waitsAddUp();
  });

  it('knows how good its suppliers are, by what the report of rule 219 counts', async () => {
    const found: Record<string, number[]> = {};
    for (const row of await room.rows('erp_inspection', { kind: 'received', status: 'done' })) {
      if (row.hold || row.source_reversed) continue;
      const key = `${room.codeOf(row.supplier)} ${room.codeOf(row.item)}`;
      found[key] = [row.quantity, row.not_ok_quantity].map((quantity, i) => Math.round(((found[key]?.[i] ?? 0) + Number(quantity ?? 0)) * 1000) / 1000);
    }
    expect(found).toEqual({
      'S-1001 BRD-WAL-18': [72, 10], // 12, 14, 12, 10, 2, 14 and 8; 2, 3, 4 and 1. The receipt that was reversed does not count.
      'S-1004 HDL-160': [150, 6], // 50, 40 and 60. The three that were good after all do not count.
      'S-1006 GLU-CONT': [29.25, 1.3], // 9.75, 7.8 and 11.7
    });
    const months = new Set((await room.rows('erp_inspection', { kind: 'received', status: 'done' })).map(({ finished_at }) => String(finished_at instanceof Date ? finished_at.toISOString() : finished_at).slice(0, 7)));
    expect(months.size).toBeGreaterThan(1);
  });

  it('has a row on every page of Quality and in every number of its overview', async () => {
    const MEANS: Record<string, (value: unknown) => unknown> = { equals: (value) => value, in: (value) => ({ $in: value }), is_not_null: () => ({ $ne: null }) };
    const lists = [InspectionViews.list, InspectionViews.listViews!.to_inspect, HoldViews.list, HoldViews.listViews!.open, BatchViews.listViews!.blocked, InspectionPlanViews.list] as Row[];
    for (const { data, filter = [], label } of lists) {
      const where = Object.fromEntries(filter.map(({ field, operator, value }: Row) => [field, MEANS[operator]!(value)]));
      expect((await room.rows(data.object, where)).length, label).toBeGreaterThan(0);
    }
    const before = (days: number) => (row: Row) => new Date(row.created_at).getTime() < Date.parse(day(-days));
    expect((await room.rows('erp_inspection', { status: { $in: ['open', 'in_progress'] } })).filter(before(2))).toHaveLength(2);
    expect((await room.rows('erp_hold', { status: 'open' })).filter(before(7))).toHaveLength(1);
    const blocked = new Set((await room.rows('erp_batch', { blocked_since: { $ne: null } })).map(({ id }) => id));
    expect((await room.rows('erp_stock_balance')).filter(({ batch, on_hand }) => blocked.has(batch) && Number(on_hand) > 0)).toHaveLength(1);
  });

  it('has blocked a batch of glue that can be followed into the desks made with it', async () => {
    const used = await room.rows('erp_batch', { batch_number: 'CA-93' });
    expect(used.map(({ blocked_since }) => blocked_since != null)).toEqual([true]);
    const { ok, data } = await room.press('erp_batch', 'erp_where_did_it_go', used[0]!.id, 'qualityManager');
    expect(ok).toBe(true);
    const { orders } = data.result ?? data;
    // Ten desks of the second series, with two more in the place of those that were scrapped: 12 times 0.4 kg.
    expect(orders.map(({ item, used, made }: Row) => [item, used, made])).toEqual([['DSK-140', null, '10'], ['GLU-CONT', '4.8', null]]);
  });

  it('waits for four panels in the place of those that went back', async () => {
    const [back] = await room.rows('erp_purchase_receipt_line', { replacement_wanted: true, hold: { $ne: null } });
    const [line] = await room.rows('erp_purchase_order_line', { id: back!.order_line });
    expect([room.codeOf(line!.item), Number(line!.open_quantity)]).toEqual(['BRD-WAL-18', 4]);
  });

  it('shows whoever inspects what is theirs, and lets them go on with it', async () => {
    const token = await room.stack.signIn('ingrid.solberg@example.com');
    const as = async (method: string, path: string, body?: unknown) => {
      const answer = await room.stack.apiAs(token, method, path, body);
      const { data, ...rest } = await answer.json() as Row;
      return { ok: answer.ok, data: data ?? rest };
    };
    const toInspect = (await as('GET', '/data/erp_inspection?limit=200')).data.records.filter(({ status }: Row) => ['open', 'in_progress'].includes(status));
    expect(toInspect).toHaveLength(8);
    const [begun] = toInspect.filter(({ status }: Row) => status === 'in_progress');
    const [{ id: device }] = await room.rows('erp_equipment', { code: 'CAL-1' });
    const left = (await room.checksOf('erp_inspection', begun.id)).filter(({ result }) => result == null);
    expect(left).toHaveLength(2);
    for (const { id } of left) expect(await as('PATCH', `/data/erp_inspection_check/${id}`, { value: 18, device })).toMatchObject({ ok: true });
    expect(await as('POST', `/actions/erp_inspection/erp_finish_inspection/${begun.id}`, { params: {} })).toMatchObject({ ok: true });
    const [bent] = await room.rows('erp_hold', { status: 'open', inspection: null });
    expect(await as('POST', `/actions/erp_hold/erp_held_goods_scrap/${bent!.id}`, { params: {} })).toMatchObject({ ok: true });
    await room.waitsAddUp();
  });

  it('the panels of one supplier wait, and are measured with a caliper that is calibrated; those of the other are trusted', async () => {
    expect(await received('BRD-OAK-18', 'S-1002')).toEqual([]);
    const [{ id }] = await received('BRD-OAK-18', 'S-1001');
    expect(await room.start(id)).toMatchObject({ ok: true });
    expect(await room.one(id)).toMatchObject({ quantity: 40, look_at_quantity: 5 });
    const checks = await room.checksOf('erp_inspection', id);
    expect(checks.map(({ what, piece, device_needed }) => [what, piece == null ? null : Number(piece), Boolean(device_needed)])).toEqual([['Surface', null, false], ...[1, 2, 3].map((piece) => ['Thickness', piece, true])]);
    const [{ id: device }] = await room.rows('erp_equipment', { code: 'CAL-1' });
    expect(await room.fill(checks[0].id, { result: 'ok' })).toMatchObject({ ok: true });
    for (const { id: check } of checks.slice(1)) expect(await room.fill(check, { value: 18.05, device })).toMatchObject({ ok: true });
    expect(await room.finish(id)).toMatchObject({ ok: true });
    await room.waitsAddUp();
  });
});
