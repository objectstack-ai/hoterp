import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../objectstack.config';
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
    expect(inspected('inspect_when_received').filter(([code]) => /^(BRD|GLU)-/.test(code!))).toEqual([['BRD-OAK-18', 'Panels, Surface and Thickness'], ['GLU-CONT', 'Glue, Before It Is Used']]);
    expect(inspected('inspect_when_returned').filter(([code]) => /^DSK/.test(code!))).toEqual([['DSK-120', 'Returned Furniture']]);
    const hers = plans.filter(({ name }) => /Panels|Glue|Returned/.test(name));
    expect(hers.map(({ active, responsible }) => [Boolean(active), responsible != null])).toEqual([[true, true], [true, true], [true, true]]);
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
